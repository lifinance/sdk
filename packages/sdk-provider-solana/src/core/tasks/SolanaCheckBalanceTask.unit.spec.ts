import {
  LiFiErrorCode,
  type LiFiStep,
  type SDKClient,
  type StepExecutorContext,
  type Token,
} from '@lifi/sdk'
import { describe, expect, it, vi } from 'vitest'
import { SolanaCheckBalanceTask } from './SolanaCheckBalanceTask.js'

const SOL_CHAIN = 1151111081099710
const WALLET = 'GbaFG4UjvSWd9LFXbyXv6dUqY9Nj98RyaniCJqSRE1ND'
const SPONSOR = 'EMKHyVW4wBsXiXDXouGeXBHERepcJrpzXUFTod3mESyw'

const SOL: Token = {
  chainId: SOL_CHAIN,
  address: '11111111111111111111111111111111',
  symbol: 'SOL',
  decimals: 9,
  name: 'Solana',
  priceUSD: '0',
}

const USDC: Token = {
  chainId: SOL_CHAIN,
  address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  symbol: 'USDC',
  decimals: 6,
  name: 'USD Coin',
  priceUSD: '0',
}

// Exposes the protected hook without changing production visibility.
class TestableSolanaCheckBalanceTask extends SolanaCheckBalanceTask {
  public exposed(context: StepExecutorContext): Promise<unknown> {
    return this.getCheckBalanceOptions(context)
  }
}

// Same-chain USDC → PENGU from TECHSUP-298: 1.069 USDC, 135,000 lamports of
// gas and a 754,475-lamport rent deposit for the new token account.
const buildStep = (): LiFiStep =>
  ({
    type: 'lifi',
    id: 'step-1',
    tool: 'okx',
    action: {
      fromChainId: SOL_CHAIN,
      toChainId: SOL_CHAIN,
      fromAddress: WALLET,
      fromAmount: '1069000',
      fromToken: USDC,
      slippage: 0.005,
    },
    estimate: {
      gasCosts: [{ amount: '135000', amountUSD: '0', token: SOL }],
      feeCosts: [
        {
          name: 'Rent Exemption Deposit',
          amount: '754475',
          amountUSD: '0',
          token: SOL,
          included: false,
        },
      ],
    },
    includedSteps: [],
  }) as unknown as LiFiStep

const buildContext = (svmSponsor?: string): StepExecutorContext => {
  const client = {
    config: { routeOptions: svmSponsor ? { svmSponsor } : {} },
    getChainById: vi.fn(async (id: number) => ({ id, nativeToken: SOL })),
    providers: [
      {
        isAddress: (address: string) => address === WALLET,
        // 2.138 USDC and no SOL.
        getBalance: vi.fn(
          async (_client: unknown, _wallet: string, tokens: Token[]) =>
            tokens.map((token) => ({
              ...token,
              amount: token.address === USDC.address ? 2_138_000n : 0n,
            }))
        ),
      },
    ],
  } as unknown as SDKClient
  return {
    client,
    step: buildStep(),
    statusManager: { initializeAction: vi.fn() },
    isBridgeExecution: false,
  } as unknown as StepExecutorContext
}

describe('SolanaCheckBalanceTask.getCheckBalanceOptions', () => {
  it('skips SOL gas and SOL fees when svmSponsor is set', async () => {
    const task = new TestableSolanaCheckBalanceTask()
    expect(await task.exposed(buildContext(SPONSOR))).toEqual({
      walletPaysGas: false,
      walletPaysNativeFees: false,
    })
  })

  it('keeps the strict check without svmSponsor', async () => {
    const task = new TestableSolanaCheckBalanceTask()
    expect(await task.exposed(buildContext())).toEqual({})
  })
})

describe('SolanaCheckBalanceTask.run', () => {
  it('passes a sponsored swap from a wallet with no SOL', async () => {
    await expect(
      new SolanaCheckBalanceTask().run(buildContext(SPONSOR))
    ).resolves.toEqual({ status: 'COMPLETED' })
  })

  it('fails the same swap without a sponsor', async () => {
    await expect(
      new SolanaCheckBalanceTask().run(buildContext())
    ).rejects.toMatchObject({ code: LiFiErrorCode.BalanceError })
  })
})
