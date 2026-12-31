import type {
  ExtendedChain,
  LiFiStepExtended,
  SDKClient,
  Token,
} from '@lifi/sdk'
import { encodeFunctionData, type Hex, maxUint256 } from 'viem'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAccountCode } from '../actions/getAccountCode.js'
import type { WalletPaysGas } from '../types.js'
import { approveAbi } from '../utils/abi.js'
import { getBatchRequirements } from './getBatchRequirements.js'

vi.mock('../actions/getAccountCode.js', () => ({ getAccountCode: vi.fn() }))

const CHAIN = 8453
const ROUTER = '0x8e713ca3cc4784b332c51f7db449afff1556b41d'

const token = (symbol: string, address: string, decimals = 18): Token => ({
  chainId: CHAIN,
  address,
  symbol,
  decimals,
  name: symbol,
  priceUSD: '1',
})
const ETH = token('ETH', '0x0000000000000000000000000000000000000000')
const USDC = token('USDC', '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', 6)
const WETH = token('WETH', '0x4200000000000000000000000000000000000006')
const DAI = token('DAI', '0x50c5725949a6f0c72e6c4a641f24049a917db0cb')

type StepParams = {
  from: Token
  to: Token
  amount: bigint
  value?: bigint | string
  gas?: bigint
  fees?: { token: Token; amount: bigint; included?: boolean }[]
  tx?: { to: string; data: string }
}

const step = ({
  from,
  to,
  amount,
  value = 0n,
  gas = 0n,
  fees = [],
  tx = { to: ROUTER, data: '0x00a32e6c' },
}: StepParams): LiFiStepExtended =>
  ({
    action: {
      fromChainId: CHAIN,
      toChainId: CHAIN,
      fromToken: from,
      toToken: to,
      fromAmount: amount.toString(),
      fromAddress: '0xaaaa000000000000000000000000000000000001',
    },
    estimate: {
      gasCosts: [{ type: 'SEND', amount: gas.toString(), token: ETH }],
      feeCosts: fees.map((fee) => ({
        included: false,
        ...fee,
        amount: fee.amount.toString(),
      })),
    },
    transactionRequest: { ...tx, value },
  }) as unknown as LiFiStepExtended

/** As the API builds it: the approved token is both source and output. */
const approve = (
  from: Token,
  amount: bigint,
  { allowance = amount, gas = 0n } = {}
): LiFiStepExtended =>
  step({
    from,
    to: from,
    amount,
    gas,
    tx: {
      to: from.address,
      data: encodeFunctionData({
        abi: approveAbi,
        functionName: 'approve',
        args: [ROUTER as Hex, allowance],
      }),
    },
  })

/** The required total per token symbol, without the zero entries. */
const required = async (
  steps: LiFiStepExtended[],
  options: {
    walletPaysGas?: WalletPaysGas
    nonStandardNativeDecimals?: boolean
    oneByOne?: boolean
  } = {}
): Promise<Record<string, bigint>> => {
  const requirements = await getBatchRequirements({
    client: {} as SDKClient,
    steps,
    fromChain: {
      id: CHAIN,
      nativeToken: ETH,
      nonStandardNativeDecimals: options.nonStandardNativeDecimals,
    } as ExtendedChain,
    walletPaysGas: options.walletPaysGas,
    oneByOne: options.oneByOne,
  })
  return Object.fromEntries(
    requirements
      .map((r) => [r.token.symbol, r.sourcePart + r.feePart + r.gasPart])
      .filter(([, amount]) => amount !== 0n)
  )
}

describe('getBatchRequirements', () => {
  beforeEach(() => {
    vi.mocked(getAccountCode).mockResolvedValue('0x')
  })

  it('counts a token once when its approve and the execute step both name it, and a token only its approve names (JUM-2072)', async () => {
    expect(
      await required([
        approve(USDC, 500_000n),
        approve(WETH, 500n),
        step({ from: USDC, to: ETH, amount: 500_000n }),
      ])
    ).toEqual({ USDC: 500_000n, WETH: 500n })
  })

  it('counts a native source that only the transaction value names', async () => {
    expect(
      await required([
        approve(USDC, 500_000n),
        step({ from: USDC, to: WETH, amount: 500_000n, value: '500' }),
      ])
    ).toEqual({ USDC: 500_000n, ETH: 500n })
  })

  it('uses the step amount, not the allowance, of an unlimited approve', async () => {
    expect(
      await required([
        approve(USDC, 500n, { allowance: maxUint256 }),
        step({ from: USDC, to: ETH, amount: 500n }),
      ])
    ).toEqual({ USDC: 500n })
  })

  it('adds up steps that spend the same token', async () => {
    expect(
      await required([
        approve(USDC, 300n),
        step({ from: USDC, to: ETH, amount: 300n }),
        step({ from: USDC, to: DAI, amount: 200n }),
      ])
    ).toEqual({ USDC: 500n })
  })

  it('does not require a token that an earlier step outputs', async () => {
    expect(
      await required([
        approve(USDC, 100n),
        approve(DAI, 90n),
        step({ from: USDC, to: DAI, amount: 100n }),
        step({ from: DAI, to: WETH, amount: 90n }),
      ])
    ).toEqual({ USDC: 100n })
  })

  it('still requires gas when an earlier step outputs the native token', async () => {
    expect(
      await required([
        step({ from: USDC, to: ETH, amount: 100n, gas: 3n }),
        step({ from: ETH, to: DAI, amount: 90n, value: 90n, gas: 4n }),
      ])
    ).toEqual({ USDC: 100n, ETH: 7n })
  })

  it('adds up the gas of every step on top of a native source', async () => {
    expect(
      await required([
        approve(USDC, 100n, { gas: 3n }),
        step({ from: ETH, to: DAI, amount: 50n, value: 50n, gas: 5n }),
      ])
    ).toEqual({ USDC: 100n, ETH: 58n })
  })

  it('does not count a native fee twice when the value includes it', async () => {
    const fees = [
      { token: ETH, amount: 10n },
      { token: ETH, amount: 99n, included: true },
      { token: DAI, amount: 7n },
    ]
    expect(
      await required([
        approve(USDC, 100n),
        step({ from: USDC, to: WETH, amount: 100n, value: 10n, fees }),
      ])
    ).toEqual({ USDC: 100n, ETH: 10n, DAI: 7n })
    expect(
      await required([
        approve(USDC, 100n),
        step({ from: ETH, to: WETH, amount: 50n, value: 60n, fees }),
      ])
    ).toEqual({ USDC: 100n, ETH: 60n, DAI: 7n })
  })

  it('leaves out gas that the wallet does not pay', async () => {
    const steps = [
      approve(USDC, 100n, { gas: 3n }),
      step({ from: USDC, to: DAI, amount: 100n, gas: 5n }),
    ]
    expect(await required(steps, { walletPaysGas: false })).toEqual({
      USDC: 100n,
    })
    expect(
      await required(steps, { walletPaysGas: (s) => s === steps[1] })
    ).toEqual({ USDC: 100n, ETH: 5n })

    vi.mocked(getAccountCode).mockResolvedValue('0x6080604052')
    expect(await required(steps)).toEqual({ USDC: 100n })
  })

  it('ignores gas and value on chains with non-standard native decimals', async () => {
    expect(
      await required(
        [
          approve(USDC, 100n, { gas: 3n }),
          step({ from: USDC, to: DAI, amount: 100n, value: 5n, gas: 5n }),
        ],
        { nonStandardNativeDecimals: true }
      )
    ).toEqual({ USDC: 100n })
  })

  describe('one by one', () => {
    it('counts only the gas of the last step', async () => {
      expect(
        await required(
          [
            approve(USDC, 100n, { gas: 3n }),
            step({ from: USDC, to: DAI, amount: 100n, value: 50n, gas: 5n }),
          ],
          { oneByOne: true }
        )
      ).toEqual({ USDC: 100n, ETH: 55n })
    })

    it('leaves out gas when an earlier step outputs the native token', async () => {
      expect(
        await required(
          [
            step({ from: USDC, to: ETH, amount: 100n, gas: 3n }),
            step({ from: ETH, to: DAI, amount: 90n, value: 90n, gas: 4n }),
          ],
          { oneByOne: true }
        )
      ).toEqual({ USDC: 100n })
    })
  })
})
