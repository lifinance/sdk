import type { LiFiStepExtended } from '@lifi/sdk'
import { encodeFunctionData, type Hex } from 'viem'
import { describe, expect, it } from 'vitest'
import { approveAbi } from '../utils/abi.js'
import { canBatchSteps, mayBatchSteps } from './canBatchSteps.js'

const TOKEN_A = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const TOKEN_B = '0xdac17f958d2ee523a2206206994597c13d831ec7'
const NATIVE = '0x0000000000000000000000000000000000000000'
const ROUTER = '0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae'
const SPENDER = '0x1111111254eeb25477b68fb85ed929f73a960582'

type StepOverrides = Partial<LiFiStepExtended> & {
  approvalAddress?: string
  skipApproval?: boolean
  fromTokenAddress?: string
}

const step = ({
  approvalAddress,
  skipApproval,
  fromTokenAddress = TOKEN_A,
  ...rest
}: StepOverrides = {}): LiFiStepExtended =>
  ({
    type: 'lifi',
    id: 'step',
    tool: 'some-dex',
    toolDetails: { key: 'some-dex', name: 'Some DEX', logoURI: '' },
    action: {
      fromChainId: 1,
      toChainId: 1,
      fromToken: {
        address: fromTokenAddress,
        chainId: 1,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
        priceUSD: '1',
      },
      toToken: {
        address: TOKEN_B,
        chainId: 1,
        symbol: 'USDT',
        decimals: 6,
        name: 'Tether',
        priceUSD: '1',
      },
      fromAmount: '1000000',
      fromAddress: '0xaaaa000000000000000000000000000000000001',
      slippage: 0.005,
    },
    estimate: {
      tool: 'some-dex',
      fromAmount: '1000000',
      toAmount: '1000000',
      toAmountMin: '995000',
      approvalAddress,
      skipApproval,
      executionDuration: 30,
      feeCosts: [],
      gasCosts: [],
    },
    includedSteps: [],
    transactionRequest: {
      chainId: 1,
      to: ROUTER,
      data: '0xdeadbeef',
      value: '0',
    },
    ...rest,
  }) as unknown as LiFiStepExtended

const approveStep = (
  id: string,
  token: string,
  spender: string,
  amount: bigint
): LiFiStepExtended =>
  step({
    id,
    fromTokenAddress: token,
    transactionRequest: {
      chainId: 1,
      to: token,
      data: encodeFunctionData({
        abi: approveAbi,
        functionName: 'approve',
        args: [spender as Hex, amount],
      }),
      value: '0',
    },
  })

describe('canBatchSteps', () => {
  it('accepts same-chain steps that carry their own transaction', () => {
    expect(
      canBatchSteps([
        step({ id: 'approve-a' }),
        step({ id: 'approve-b', fromTokenAddress: TOKEN_B }),
        step({ id: 'execute' }),
      ])
    ).toBe(true)
  })

  it('accepts a step whose allowance the route already covers (skipApproval)', () => {
    expect(
      canBatchSteps([
        step({ id: 'approve' }),
        step({ id: 'execute', approvalAddress: SPENDER, skipApproval: true }),
      ])
    ).toBe(true)
  })

  it('accepts a native-token step with an approval address', () => {
    expect(
      canBatchSteps([
        step({ id: 'a', fromTokenAddress: NATIVE, approvalAddress: SPENDER }),
        step({ id: 'b' }),
      ])
    ).toBe(true)
  })

  it('rejects a step whose allowance the SDK would set', () => {
    expect(
      canBatchSteps([
        step({ id: 'a' }),
        step({ id: 'b', approvalAddress: SPENDER }),
      ])
    ).toBe(false)
  })

  it('rejects a single step', () => {
    expect(canBatchSteps([step()])).toBe(false)
  })

  it('rejects when a step is already DONE', () => {
    const done = step({ id: 'a' })
    done.execution = { startedAt: Date.now(), status: 'DONE', actions: [] }
    expect(canBatchSteps([done, step({ id: 'b' })])).toBe(false)
  })

  it('rejects missing transactionRequest data', () => {
    expect(
      canBatchSteps([
        step({ id: 'a', transactionRequest: { chainId: 1, to: ROUTER } }),
        step({ id: 'b' }),
      ])
    ).toBe(false)
  })

  it('rejects a step for the relayer', () => {
    expect(
      canBatchSteps([
        step({ id: 'a', executionType: 'message' } as StepOverrides),
        step({ id: 'b' }),
      ])
    ).toBe(false)
  })

  it('rejects cross-chain steps', () => {
    expect(
      canBatchSteps([
        step({ id: 'a', action: { ...step().action, toChainId: 10 } }),
        step({ id: 'b' }),
      ])
    ).toBe(false)
  })

  describe('mayBatchSteps', () => {
    it('accepts steps whose transactions a restart dropped', () => {
      const restarted = [step({ id: 'a' }), step({ id: 'b' })]
      for (const s of restarted) {
        s.transactionRequest = undefined
      }
      expect(mayBatchSteps(restarted)).toBe(true)
      expect(canBatchSteps(restarted)).toBe(false)
    })

    it('rejects a single step, a DONE step, a relayed step and a cross-chain step', () => {
      const done = step({ id: 'a' })
      done.execution = { startedAt: Date.now(), status: 'DONE', actions: [] }
      expect(mayBatchSteps([step()])).toBe(false)
      expect(mayBatchSteps([done, step({ id: 'b' })])).toBe(false)
      expect(
        mayBatchSteps([
          step({ id: 'a', executionType: 'message' } as StepOverrides),
          step({ id: 'b' }),
        ])
      ).toBe(false)
      expect(
        mayBatchSteps([
          step({ id: 'a', action: { ...step().action, toChainId: 10 } }),
          step({ id: 'b' }),
        ])
      ).toBe(false)
    })
  })

  describe('allowance set by an earlier approve in the batch', () => {
    const execute = (): LiFiStepExtended =>
      step({ id: 'execute', approvalAddress: SPENDER })

    it('accepts an approve of the source token to the approval address', () => {
      expect(
        canBatchSteps([
          approveStep('approve-a', TOKEN_A, SPENDER, 1_000_000n),
          approveStep('approve-b', TOKEN_B, SPENDER, 5n),
          execute(),
        ])
      ).toBe(true)
    })

    it('rejects an approve below fromAmount', () => {
      expect(
        canBatchSteps([
          approveStep('approve', TOKEN_A, SPENDER, 999_999n),
          execute(),
        ])
      ).toBe(false)
    })

    it('rejects an approve to another spender', () => {
      expect(
        canBatchSteps([
          approveStep('approve', TOKEN_A, ROUTER, 1_000_000n),
          execute(),
        ])
      ).toBe(false)
    })

    it('rejects an approve of another token', () => {
      expect(
        canBatchSteps([
          approveStep('approve', TOKEN_B, SPENDER, 1_000_000n),
          execute(),
        ])
      ).toBe(false)
    })

    it('rejects an approve that comes after the step', () => {
      expect(
        canBatchSteps([
          execute(),
          approveStep('approve', TOKEN_A, SPENDER, 1_000_000n),
        ])
      ).toBe(false)
    })
  })
})
