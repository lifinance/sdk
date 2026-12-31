import type {
  ExtendedChain,
  LiFiStepExtended,
  SDKClient,
  Token,
  TokenRequirement,
} from '@lifi/sdk'
import { zeroAddress } from 'viem'
import type { WalletPaysGas } from '../types.js'
import { isZeroAddress } from '../utils/isZeroAddress.js'
import { getStepApproval } from './canBatchSteps.js'
import { getCheckBalanceOptions } from './tasks/helpers/getCheckBalanceOptions.js'
import { getExtraNativeAmount } from './tasks/helpers/getExtraNativeAmount.js'

type GetBatchRequirementsParams = {
  client: SDKClient
  steps: LiFiStepExtended[]
  fromChain: ExtendedChain
  walletPaysGas?: WalletPaysGas
  /** The steps run one at a time, not in one bundle. */
  oneByOne?: boolean
}

type TokenTotals = {
  token: Token
  /** Source amounts of the steps that only approve the token. */
  approved: bigint
  /** Source amounts of the steps that spend the token. */
  spent: bigint
  fees: bigint
  gas: bigint
}

const max = (a: bigint, b: bigint): bigint => (a > b ? a : b)

/**
 * What the wallet must hold before `steps` run, in one bundle or one by one.
 * Expects steps on one chain that all have their transaction.
 *
 * A route with several source tokens names each of them in a different place:
 * - An approve step and the step that spends the token can both carry the
 *   amount. It counts once: the larger of the two totals.
 * - A token can appear on its approve step only, because the execute step
 *   names just one source token. The approve step then counts.
 * - The native token can appear only in the `value` of a transaction. The
 *   `value` can also include the source amount and the fees of its step, so
 *   the larger of the two counts.
 *
 * What an earlier step outputs is not needed up front, so later steps that
 * spend that token are left out. This can miss a shortfall, but it never
 * blocks a bundle that would succeed.
 *
 * One by one, only the gas of the last step counts. Estimates are often higher
 * than the real cost, so the sum could block a route that would succeed. Each
 * step still checks its own gas before it runs.
 */
export const getBatchRequirements = async ({
  client,
  steps,
  fromChain,
  walletPaysGas,
  oneByOne = false,
}: GetBatchRequirementsParams): Promise<TokenRequirement[]> => {
  const nativeAddress = fromChain.nativeToken.address.toLowerCase()
  const getKey = (address: string): string => {
    const key = address.toLowerCase()
    return isZeroAddress(key) || key === nativeAddress ? zeroAddress : key
  }

  const totals = new Map<string, TokenTotals>()
  const getTotals = (token: Token): TokenTotals => {
    const key = getKey(token.address)
    let entry = totals.get(key)
    if (!entry) {
      entry = { token, approved: 0n, spent: 0n, fees: 0n, gas: 0n }
      totals.set(key, entry)
    }
    return entry
  }

  const balanceOptions = await Promise.all(
    steps.map((step) =>
      getCheckBalanceOptions({ client, step, fromChain, walletPaysGas })
    )
  )

  // Tokens that the steps before the current one output.
  const produced = new Set<string>()

  for (const [index, step] of steps.entries()) {
    const { fromToken, toToken } = step.action
    const fromAmount = BigInt(step.action.fromAmount)
    const sourceKey = getKey(fromToken.address)

    for (const fee of step.estimate.feeCosts ?? []) {
      // Included fees are already part of fromAmount.
      if (fee.included || fee.token.chainId !== fromChain.id) {
        continue
      }
      if (produced.has(getKey(fee.token.address))) {
        continue
      }
      getTotals(fee.token).fees += BigInt(fee.amount)
    }

    // As in `checkBalance`: on chains with non-standard native decimals the
    // gas costs do not align with wallet balances.
    if (
      (!oneByOne || index === steps.length - 1) &&
      balanceOptions[index]!.walletPaysGas !== false &&
      !fromChain.nonStandardNativeDecimals
    ) {
      for (const gas of step.estimate.gasCosts ?? []) {
        if (gas.token.chainId !== fromChain.id) {
          continue
        }
        // A bundle pays its gas up front, also in a token it outputs.
        if (oneByOne && produced.has(getKey(gas.token.address))) {
          continue
        }
        getTotals(gas.token).gas += BigInt(gas.amount)
      }
    }

    if (getStepApproval(step)) {
      getTotals(fromToken).approved += fromAmount
      continue
    }

    const isNativeSource = sourceKey === zeroAddress
    if (!isNativeSource && !produced.has(sourceKey)) {
      getTotals(fromToken).spent += fromAmount
    }
    if (!produced.has(zeroAddress)) {
      const spent =
        (isNativeSource ? fromAmount : 0n) +
        getExtraNativeAmount(step, fromChain)
      if (spent > 0n) {
        getTotals(fromChain.nativeToken).spent += spent
      }
    }

    // No later step spends the output of the last step.
    if (index < steps.length - 1) {
      produced.add(getKey(toToken.address))
    }
  }

  return Array.from(
    totals,
    ([key, { token, approved, spent, fees, gas }]): TokenRequirement => ({
      token,
      // The approve of an intermediate token can come before the step that
      // outputs it, so it says nothing about what the wallet must hold.
      sourcePart: produced.has(key) ? spent : max(approved, spent),
      feePart: fees,
      gasPart: gas,
    })
  )
}
