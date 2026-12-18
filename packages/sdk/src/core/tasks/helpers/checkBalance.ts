import type { LiFiStep, Token, TokenAmount } from '@lifi/types'
import { BalanceError } from '../../../errors/errors.js'
import type { SDKClient } from '../../../types/core.js'
import { formatUnits } from '../../../utils/formatUnits.js'
import { sleep } from '../../../utils/sleep.js'
import { withTimeout } from '../../../utils/withTimeout.js'

const MAX_ATTEMPTS = 6
// Exponential backoff: 150, 300, 600, 1200, 2400 → ≈4.65s of sleep total.
const BACKOFF_BASE_MS = 150
const OVERALL_TIMEOUT_MS = 10_000
const SLIPPAGE_PRECISION = 1_000_000_000n

type Bucket = 'source' | 'gas' | 'fee'

type Requirement = {
  token: Token
  sourcePart: bigint // step.action.fromAmount
  gasPart: bigint // step.estimate.gasCosts in this token
  feePart: bigint // non-included step.estimate.feeCosts in this token
}

export type CheckBalanceOptions = {
  /**
   * Set to `false` when outer-tx gas is paid by something other than
   * `walletAddress` (SCA executor, 4337 bundler / paymaster, relayer):
   * `gasPart` is excluded from the sufficiency check and slippage rescue.
   * Source amount and non-included fees (e.g. LZ `msg.value`) are still
   * verified. Defaults to `true` (strict, today's behavior).
   */
  walletPaysGas?: boolean
  /**
   * Set to `false` when a sponsor also pays the non-included fees in the
   * source chain's native token (e.g. Solana `svmSponsor`, which pays rent
   * for new accounts). Those fee lines are excluded from the check;
   * non-included fees in any other token are still verified. Defaults to
   * `true`.
   */
  walletPaysNativeFees?: boolean
}

/**
 * Verifies that the wallet holds enough of every token required to execute
 * the step on its source chain — the source-token amount, any gas costs, and
 * any non-included fee costs. Reads all balances in one batched provider
 * call, retries within a bounded budget to absorb transient RPC failures and
 * post-confirmation propagation lag, and applies slippage to the source-token
 * portion only as a last resort (overhead is never trimmed).
 *
 * Throws BalanceError("The balance is too low.") on a genuine shortfall, or
 * BalanceError("Could not read wallet balance.") if the balance can't be read
 * after retries.
 */
export const checkBalance = async (
  client: SDKClient,
  walletAddress: string,
  step: LiFiStep,
  options: CheckBalanceOptions = {}
): Promise<void> => {
  const fromChainId = step.action.fromChainId
  // Chains with non-standard native decimals (e.g. Tempo, Stable) report
  // gas costs in units that don't align with wallet balances — drop the
  // gas portion of the check on those chains.
  const fromChain = await client.getChainById(fromChainId)
  const walletPaysGas =
    (options.walletPaysGas ?? true) && !fromChain.nonStandardNativeDecimals
  const walletPaysNativeFees = options.walletPaysNativeFees ?? true
  const requirements = new Map<string, Requirement>()
  const add = (token: Token, amount: bigint, bucket: Bucket): void => {
    if (token.chainId !== fromChainId || amount === 0n) {
      return
    }
    const key = token.address.toLowerCase()
    const req = requirements.get(key) ?? {
      token,
      sourcePart: 0n,
      gasPart: 0n,
      feePart: 0n,
    }
    if (bucket === 'source') {
      req.sourcePart += amount
    } else if (bucket === 'gas') {
      req.gasPart += amount
    } else {
      req.feePart += amount
    }
    requirements.set(key, req)
  }
  add(step.action.fromToken, BigInt(step.action.fromAmount), 'source')
  for (const gas of step.estimate?.gasCosts ?? []) {
    add(gas.token, BigInt(gas.amount), 'gas')
  }
  for (const fee of step.estimate?.feeCosts ?? []) {
    // Included fees are already part of fromAmount — don't count twice.
    if (fee.included) {
      continue
    }
    // A sponsor pays the native fees (e.g. rent); other tokens stay counted.
    if (
      !walletPaysNativeFees &&
      fee.token.address.toLowerCase() ===
        fromChain.nativeToken.address.toLowerCase()
    ) {
      continue
    }
    add(fee.token, BigInt(fee.amount), 'fee')
  }

  const reservedOverhead = (r: Requirement): bigint =>
    r.feePart + (walletPaysGas ? r.gasPart : 0n)
  const need = (r: Requirement): bigint => r.sourcePart + reservedOverhead(r)

  // Drop pure-gas entries when `walletPaysGas` is false (e.g. native ETH
  // on Safe Apps with only `gasPart`) — saves one balance read each.
  for (const [key, req] of requirements) {
    if (need(req) === 0n) {
      requirements.delete(key)
    }
  }

  if (requirements.size === 0) {
    return
  }

  // Provider is dispatched by wallet address; all requirements share the
  // source chain, which matches this provider by virtue of the address.
  const provider = client.providers.find((p) => p.isAddress(walletAddress))
  if (!provider) {
    throw new Error(`SDK Token Provider for ${walletAddress} is not found.`)
  }

  const reqs = Array.from(requirements.values())
  const tokens = reqs.map((r) => r.token)
  const slippage = step.action.slippage ?? 0
  const slippageScaled = BigInt(
    Math.floor((1 - slippage) * Number(SLIPPAGE_PRECISION))
  )

  // Aborted once `withTimeout` settles. A timeout rejects at once, but the
  // loop keeps running; the signal stops it before it can change `step`.
  const controller = new AbortController()
  const { signal } = controller

  await withTimeout(
    async () => {
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const isFinal = attempt === MAX_ATTEMPTS - 1

        let balances: TokenAmount[]
        try {
          balances = await provider.getBalance(client, walletAddress, tokens)
        } catch (error) {
          if (isFinal) {
            throw new BalanceError(
              'Could not read wallet balance.',
              error as Error
            )
          }
          await sleep(BACKOFF_BASE_MS * 2 ** attempt, { signal })
          continue
        }
        if (signal.aborted) {
          return
        }

        const balanceByAddress = new Map(
          balances.map((b) => [b.address.toLowerCase(), b.amount] as const)
        )

        const unknown: Token[] = []
        const insufficient: { req: Requirement; have: bigint }[] = []
        for (const req of reqs) {
          const have = balanceByAddress.get(req.token.address.toLowerCase())
          if (have === undefined) {
            unknown.push(req.token)
          } else if (have < need(req)) {
            insufficient.push({ req, have })
          }
        }

        if (unknown.length === 0 && insufficient.length === 0) {
          return
        }

        // Final-attempt slippage rescue: only when the sole shortfall is
        // the source-token portion. Trim source to (balance − reserved
        // overhead) so the overhead reserve is preserved.
        if (
          isFinal &&
          unknown.length === 0 &&
          insufficient.length === 1 &&
          insufficient[0].req.sourcePart > 0n
        ) {
          const { req, have } = insufficient[0]
          const reserved = reservedOverhead(req)
          const minAcceptable =
            (req.sourcePart * slippageScaled) / SLIPPAGE_PRECISION + reserved
          if (have >= minAcceptable) {
            const newFromAmount = (have - reserved).toString()
            step.action.fromAmount = newFromAmount
            if (step.includedSteps?.length) {
              step.includedSteps[0].action.fromAmount = newFromAmount
            }
            return
          }
        }

        if (isFinal) {
          if (unknown.length > 0) {
            throw new BalanceError(
              'Could not read wallet balance.',
              new Error(
                `Could not read balance for: ${unknown
                  .map((t) => t.symbol || t.address)
                  .join(', ')}.`
              )
            )
          }
          const lines = insufficient.map(({ req, have }) => {
            const needed = formatUnits(need(req), req.token.decimals)
            const current = formatUnits(have, req.token.decimals)
            const symbol = req.token.symbol
            // The "fees" branch covers pure-overhead tokens; with
            // walletPaysGas=false, gas is excluded from `need(req)` so it
            // only fires for genuine fee shortfalls.
            return req.sourcePart > 0n
              ? `Your ${symbol} balance is too low, you try to transfer ${needed} ${symbol}, but your wallet only holds ${current} ${symbol}.`
              : `Insufficient ${symbol} for fees: need ${needed} ${symbol}, have ${current} ${symbol}.`
          })
          throw new BalanceError(
            'The balance is too low.',
            new Error(`${lines.join(' ')} No funds have been sent.`)
          )
        }

        await sleep(BACKOFF_BASE_MS * 2 ** attempt, { signal })
      }
    },
    {
      timeout: OVERALL_TIMEOUT_MS,
      errorInstance: new BalanceError('Could not read wallet balance.'),
    }
  ).finally(() => controller.abort())
}
