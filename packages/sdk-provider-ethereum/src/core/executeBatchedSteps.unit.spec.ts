import {
  ExecuteStepRetryError,
  type ExtendedChain,
  LiFiErrorCode,
  type LiFiStepExtended,
  type SDKClient,
  StatusManager,
  type StepExecutor,
  type Token,
  TransactionError,
  WaitForTransactionStatusTask,
} from '@lifi/sdk'
import type { Address, Hex } from 'viem'
import { AtomicReadyWalletRejectedUpgradeError, numberToHex } from 'viem'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeBatchedSteps } from './executeBatchedSteps.js'
import { switchChain } from './tasks/helpers/switchChain.js'

const SOURCE_CHAIN = 1
const FROM_ADDRESS = '0xaaaa000000000000000000000000000000000001' as Address
const ROUTER = '0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae' as Address
const BATCH_ID = `0x${'ba'.repeat(32)}` as Hex
const TX_HASH = `0x${'cd'.repeat(32)}` as Hex

const { isBatchingSupported, waitForBatchTransactionReceipt, getUpdatedStep } =
  vi.hoisted(() => ({
    isBatchingSupported: vi.fn(),
    waitForBatchTransactionReceipt: vi.fn(),
    getUpdatedStep: vi.fn(),
  }))

vi.mock('./tasks/helpers/getUpdatedStep.js', () => ({
  getUpdatedStep,
}))

vi.mock('../actions/isBatchingSupported.js', () => ({
  isBatchingSupported,
}))

vi.mock('../actions/waitForBatchTransactionReceipt.js', () => ({
  waitForBatchTransactionReceipt,
}))

vi.mock('./tasks/helpers/switchChain.js', () => ({
  switchChain: vi.fn(async (client: unknown) => client),
}))

vi.mock('../actions/getAccountCode.js', () => ({
  getAccountCode: vi.fn(async () => '0x'),
}))

const buildFromChain = (id: number): ExtendedChain =>
  ({
    id,
    metamask: {
      chainId: numberToHex(id),
      chainName: `Chain ${id}`,
      nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
      rpcUrls: ['https://rpc.example/'],
      blockExplorerUrls: ['https://explorer.example/'],
    },
    nativeToken: {
      address: '0x0000000000000000000000000000000000000000',
      chainId: id,
      symbol: 'ETH',
      decimals: 18,
      name: 'Ether',
      priceUSD: '1',
    },
  }) as unknown as ExtendedChain

const dexStep = (
  id: string,
  data: string,
  name = 'Some DEX'
): LiFiStepExtended =>
  ({
    type: 'lifi',
    id,
    tool: 'some-dex',
    toolDetails: { key: 'some-dex', name, logoURI: '' },
    action: {
      fromChainId: SOURCE_CHAIN,
      toChainId: SOURCE_CHAIN,
      fromToken: {
        address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        chainId: SOURCE_CHAIN,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
        priceUSD: '1',
      },
      toToken: {
        address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
        chainId: SOURCE_CHAIN,
        symbol: 'USDT',
        decimals: 6,
        name: 'Tether',
        priceUSD: '1',
      },
      fromAmount: '1000000',
      fromAddress: FROM_ADDRESS,
      slippage: 0.005,
    },
    estimate: {
      tool: 'some-dex',
      fromAmount: '1000000',
      toAmount: '1000000',
      toAmountMin: '995000',
      executionDuration: 30,
      feeCosts: [],
      gasCosts: [],
    },
    includedSteps: [],
    transactionRequest: {
      chainId: SOURCE_CHAIN,
      to: ROUTER,
      data,
      value: 0n,
    },
  }) as unknown as LiFiStepExtended

/** A step whose SWAP action already follows a sent, unresolved batch. */
const withOpenAction = (
  step: LiFiStepExtended,
  action: Record<string, unknown>
): LiFiStepExtended => {
  step.execution = {
    startedAt: 1,
    signedAt: Date.now(),
    status: 'PENDING',
    actions: [
      { type: 'SWAP', status: 'PENDING', chainId: SOURCE_CHAIN, ...action },
    ],
  } as LiFiStepExtended['execution']
  return step
}

const openBatch = { taskId: BATCH_ID, txType: 'batched', callCount: 2 }

/**
 * The step as `prepareRestart` leaves it after a failed bundle when the SDK
 * fetched its transaction: no `transactionRequest`, and its execution kept with the final action dropped.
 */
const restarted = (step: LiFiStepExtended): LiFiStepExtended => {
  step.transactionRequest = undefined
  step.execution ??= {
    startedAt: 1,
    status: 'FAILED',
    actions: [],
  } as unknown as LiFiStepExtended['execution']
  return step
}

/** `/stepTransaction` answers with fresh calldata for the step. */
const refetchedAs = (data: string) => (_client: unknown, s: LiFiStepExtended) =>
  Promise.resolve({
    ...structuredClone({ ...s, execution: undefined }),
    transactionRequest: { chainId: SOURCE_CHAIN, to: ROUTER, data, value: 0n },
  })

/** A balance read that answers `amount` for every token. */
const walletHolds =
  (amount: bigint) =>
  async (_client: unknown, _wallet: string, tokens: Token[]) =>
    tokens.map((token) => ({ ...token, amount }))

describe('executeBatchedSteps', () => {
  let sendCalls: ReturnType<typeof vi.fn>
  let statusManager: StatusManager
  let stepExecutor: StepExecutor
  let client: SDKClient
  let getBalance: ReturnType<typeof vi.fn>
  let walletClient: {
    account: { address: Address }
    sendCalls: ReturnType<typeof vi.fn>
    uid: string
  }

  beforeEach(() => {
    vi.clearAllMocks()
    isBatchingSupported.mockResolvedValue(true)
    waitForBatchTransactionReceipt.mockResolvedValue({
      transactionHash: TX_HASH,
      status: 'success',
    })

    sendCalls = vi.fn().mockResolvedValue({ id: BATCH_ID })
    walletClient = {
      account: { address: FROM_ADDRESS },
      sendCalls,
      uid: 'wallet-1',
    }

    statusManager = new StatusManager('route-1')
    vi.spyOn(statusManager, 'updateStepInRoute').mockImplementation(
      (step) => step
    )

    stepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: vi.fn(),
      executeStep: vi.fn(),
    }

    getBalance = vi.fn(walletHolds(10n ** 24n))
    client = {
      getChainById: vi.fn().mockResolvedValue(buildFromChain(SOURCE_CHAIN)),
      providers: [{ isAddress: () => true, getBalance }],
    } as unknown as SDKClient

    vi.spyOn(WaitForTransactionStatusTask.prototype, 'run').mockImplementation(
      async (context) => {
        context.statusManager.updateAction(context.step, 'SWAP', 'DONE')
        context.statusManager.updateExecution(context.step, { status: 'DONE' })
        return { status: 'COMPLETED' }
      }
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns false when the wallet does not support atomic batch', async () => {
    isBatchingSupported.mockResolvedValue(false)
    const steps = [dexStep('a', '0x095ea7b3'), dexStep('b', '0xdeadbeef')]

    const handled = await executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
    })

    expect(handled).toBe(false)
    expect(sendCalls).not.toHaveBeenCalled()
  })

  it('returns false when steps are not batchable', async () => {
    const steps = [dexStep('a', '0x095ea7b3')]

    const handled = await executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
    })

    expect(handled).toBe(false)
    expect(isBatchingSupported).not.toHaveBeenCalled()
  })

  it('sends one wallet_sendCalls for all steps', async () => {
    const steps = [
      dexStep('approve-a', '0xaaa1'),
      dexStep('approve-b', '0xbbb2'),
      dexStep('execute', '0xccc3'),
    ]

    const handled = await executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
    })

    expect(handled).toBe(true)
    expect(sendCalls).toHaveBeenCalledTimes(1)
    const params = sendCalls.mock.calls[0]?.[0]
    expect(params.calls).toHaveLength(3)
    expect(params.calls.map((c: { data: string }) => c.data)).toEqual([
      '0xaaa1',
      '0xbbb2',
      '0xccc3',
    ])
    expect(waitForBatchTransactionReceipt).toHaveBeenCalledWith(
      walletClient,
      BATCH_ID,
      expect.objectContaining({ callCount: 3 })
    )
    expect(steps.every((s) => s.execution?.status === 'DONE')).toBe(true)
    for (const step of steps) {
      const action = statusManager.findAction(step, 'SWAP')
      expect(action?.txType).toBe('batched')
      expect(action?.taskId).toBe(BATCH_ID)
      expect(action?.callCount).toBe(3)
    }
  })

  it('passes every call through updateTransactionRequestHook', async () => {
    const steps = [dexStep('approve', '0xaaa1'), dexStep('execute', '0xccc3')]
    const updateTransactionRequestHook = vi.fn(async (request) => ({
      data: `${request.data}beef`,
    }))

    const handled = await executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
      executionOptions: { updateTransactionRequestHook },
    })

    expect(handled).toBe(true)
    expect(updateTransactionRequestHook).toHaveBeenCalledTimes(2)
    expect(updateTransactionRequestHook).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        requestType: 'transaction',
        to: ROUTER,
        data: '0xaaa1',
        value: 0n,
      })
    )
    const params = sendCalls.mock.calls[0]?.[0]
    expect(params.calls).toEqual([
      expect.objectContaining({ to: ROUTER, data: '0xaaa1beef', value: 0n }),
      expect.objectContaining({ to: ROUTER, data: '0xccc3beef', value: 0n }),
    ])
  })

  it('marks every pending step FAILED when sendCalls rejects', async () => {
    sendCalls.mockRejectedValue(new Error('user rejected'))
    const steps = [dexStep('approve-a', '0xaaa1'), dexStep('execute', '0xccc3')]

    await expect(
      executeBatchedSteps({
        client,
        steps,
        stepExecutor,
        statusManager,
        walletClient: walletClient as never,
      })
    ).rejects.toBeTruthy()

    expect(steps.every((s) => s.execution?.status === 'FAILED')).toBe(true)
  })

  it('pauses without sending when user interaction is disallowed', async () => {
    stepExecutor.allowUserInteraction = false
    const steps = [dexStep('approve-a', '0xaaa1'), dexStep('execute', '0xccc3')]

    const handled = await executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
    })

    expect(handled).toBe(true)
    expect(sendCalls).not.toHaveBeenCalled()
    expect(steps.every((s) => s.execution?.status === 'ACTION_REQUIRED')).toBe(
      true
    )
  })
  it('waits for the open batch on resume and never signs again', async () => {
    const steps = [
      withOpenAction(dexStep('approve-a', '0xaaa1'), openBatch),
      withOpenAction(dexStep('execute', '0xccc3'), openBatch),
    ]

    const handled = await executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
    })

    expect(handled).toBe(true)
    expect(sendCalls).not.toHaveBeenCalled()
    expect(isBatchingSupported).not.toHaveBeenCalled()
    expect(waitForBatchTransactionReceipt).toHaveBeenCalledWith(
      walletClient,
      BATCH_ID,
      expect.objectContaining({ callCount: 2 })
    )
    expect(steps.every((s) => s.execution?.status === 'DONE')).toBe(true)
    expect(statusManager.findAction(steps[0]!, 'SWAP')?.txHash).toBe(TX_HASH)
  })

  it('still waits for the open batch in a background resume', async () => {
    stepExecutor.allowUserInteraction = false
    const steps = [
      withOpenAction(dexStep('approve-a', '0xaaa1'), openBatch),
      withOpenAction(dexStep('execute', '0xccc3'), openBatch),
    ]

    const handled = await executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
    })

    expect(handled).toBe(true)
    expect(sendCalls).not.toHaveBeenCalled()
    expect(waitForBatchTransactionReceipt).toHaveBeenCalledTimes(1)
    expect(steps.some((s) => s.execution?.status === 'ACTION_REQUIRED')).toBe(
      false
    )
  })

  it('runs a first run without prebuilt calldata per step, without fetching', async () => {
    const steps = [dexStep('a', '0xaaa1'), dexStep('b', '0xccc3')]
    for (const step of steps) {
      step.transactionRequest = undefined
    }

    const handled = await executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
    })

    expect(handled).toBe(false)
    expect(getUpdatedStep).not.toHaveBeenCalled()
    expect(isBatchingSupported).not.toHaveBeenCalled()
    expect(sendCalls).not.toHaveBeenCalled()
    expect(steps.every((s) => s.execution === undefined)).toBe(true)
  })

  describe('balance check', () => {
    const run = (
      steps: LiFiStepExtended[],
      walletPaysGas?: boolean
    ): Promise<boolean> =>
      executeBatchedSteps({
        client,
        steps,
        stepExecutor,
        statusManager,
        walletClient: walletClient as never,
        walletPaysGas,
      })

    const twoSteps = (): LiFiStepExtended[] => [
      dexStep('a', '0xaaa1'),
      dexStep('b', '0xbbb2'),
    ]

    beforeEach(() => {
      vi.useFakeTimers()
      vi.mocked(switchChain).mockClear()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('fails every step with BalanceError before any wallet request', async () => {
      // Enough for each step alone, not for both.
      getBalance.mockImplementation(walletHolds(1_999_999n))
      const steps = twoSteps()

      const result = expect(run(steps)).rejects.toMatchObject({
        code: LiFiErrorCode.BalanceError,
      })
      await vi.runAllTimersAsync()
      await result

      expect(switchChain).not.toHaveBeenCalled()
      expect(sendCalls).not.toHaveBeenCalled()
      for (const step of steps) {
        expect(step.execution?.status).toBe('FAILED')
        expect(step.execution?.error?.code).toBe(LiFiErrorCode.BalanceError)
      }
    })

    it('sends the bundle when the wallet holds exactly what it needs', async () => {
      getBalance.mockImplementation(walletHolds(2_000_000n))

      await expect(run(twoSteps())).resolves.toBe(true)

      expect(getBalance).toHaveBeenCalledTimes(1)
      expect(sendCalls).toHaveBeenCalledTimes(1)
    })

    it('leaves gas out when the integrator says the wallet does not pay it', async () => {
      const steps = twoSteps()
      steps[0]!.estimate.gasCosts = [
        {
          type: 'SEND',
          amount: '5',
          token: buildFromChain(SOURCE_CHAIN).nativeToken,
        },
      ] as never

      await run(steps, false)

      const tokens = getBalance.mock.calls[0]?.[2] as Token[]
      expect(tokens.map((token) => token.symbol)).toEqual(['USDC'])
    })

    it('checks the balance again on a restart', async () => {
      getUpdatedStep
        .mockImplementationOnce(refetchedAs('0xaaa9'))
        .mockImplementationOnce(refetchedAs('0xccc9'))
      getBalance.mockImplementation(walletHolds(0n))

      const result = expect(
        run(twoSteps().map((step) => restarted(step)))
      ).rejects.toMatchObject({ code: LiFiErrorCode.BalanceError })
      await vi.runAllTimersAsync()
      await result

      expect(sendCalls).not.toHaveBeenCalled()
    })

    it('does not check the balance of a bundle that was already sent', async () => {
      getBalance.mockImplementation(walletHolds(0n))

      await expect(
        run(twoSteps().map((step) => withOpenAction(step, openBatch)))
      ).resolves.toBe(true)

      expect(getBalance).not.toHaveBeenCalled()
    })

    it.each(['allowExecution', 'allowUserInteraction'] as const)(
      'does not open the wallet when %s is turned off during the check',
      async (flag) => {
        getBalance.mockImplementation(async (...args) => {
          stepExecutor[flag] = false
          return walletHolds(10n ** 24n)(
            ...(args as [unknown, string, Token[]])
          )
        })

        await expect(run(twoSteps())).resolves.toBe(true)

        expect(switchChain).not.toHaveBeenCalled()
        expect(sendCalls).not.toHaveBeenCalled()
      }
    )

    it('writes no failure when the route is stopped during a failing check', async () => {
      getBalance.mockImplementation(async (...args) => {
        stepExecutor.allowExecution = false
        return walletHolds(0n)(...(args as [unknown, string, Token[]]))
      })
      const steps = twoSteps()

      const result = run(steps)
      await vi.runAllTimersAsync()

      await expect(result).resolves.toBe(true)
      expect(steps.some((s) => s.execution?.status === 'FAILED')).toBe(false)
    })
  })

  describe('restart', () => {
    it('fetches the transactions again and signs a new bundle', async () => {
      getUpdatedStep
        .mockImplementationOnce(refetchedAs('0xaaa9'))
        .mockImplementationOnce(refetchedAs('0xccc9'))
      const steps = [
        restarted(dexStep('approve', '0xaaa1')),
        restarted(dexStep('execute', '0xccc3')),
      ]

      const handled = await executeBatchedSteps({
        client,
        steps,
        stepExecutor,
        statusManager,
        walletClient: walletClient as never,
      })

      expect(handled).toBe(true)
      expect(getUpdatedStep).toHaveBeenCalledTimes(2)
      expect(sendCalls).toHaveBeenCalledTimes(1)
      expect(
        sendCalls.mock.calls[0]?.[0].calls.map((c: { data: string }) => c.data)
      ).toEqual(['0xaaa9', '0xccc9'])
      expect(steps.every((s) => s.execution?.status === 'DONE')).toBe(true)
    })

    it('signs the transactions that came with the route again', async () => {
      const failed = { startedAt: 1, status: 'FAILED', actions: [] }
      const steps = [
        dexStep('approve', '0xaaa1'),
        dexStep('execute', '0xccc3'),
      ].map((step) => ({ ...step, execution: failed }) as LiFiStepExtended)

      const handled = await executeBatchedSteps({
        client,
        steps,
        stepExecutor,
        statusManager,
        walletClient: walletClient as never,
      })

      expect(handled).toBe(true)
      expect(getUpdatedStep).not.toHaveBeenCalled()
      expect(
        sendCalls.mock.calls[0]?.[0].calls.map((c: { data: string }) => c.data)
      ).toEqual(['0xaaa1', '0xccc3'])
    })

    it('resets the steps and falls back when the fetched steps cannot be batched', async () => {
      getUpdatedStep
        .mockImplementationOnce(refetchedAs('0xaaa9'))
        .mockImplementationOnce(async (_client, s: LiFiStepExtended) => ({
          ...s,
          execution: undefined,
          transactionRequest: undefined,
        }))
      const steps = [
        restarted(dexStep('approve', '0xaaa1')),
        restarted(dexStep('execute', '0xccc3')),
      ]

      const handled = await executeBatchedSteps({
        client,
        steps,
        stepExecutor,
        statusManager,
        walletClient: walletClient as never,
      })

      expect(handled).toBe(false)
      expect(sendCalls).not.toHaveBeenCalled()
      expect(steps.every((s) => s.execution === undefined)).toBe(true)
    })

    it('fails every step when the user declines the new exchange rate', async () => {
      getUpdatedStep.mockImplementationOnce(
        async (_client, s: LiFiStepExtended) => ({
          ...(await refetchedAs('0xaaa9')(_client, s)),
          estimate: { ...s.estimate, toAmountMin: '1' },
        })
      )
      const steps = [
        restarted(dexStep('approve', '0xaaa1')),
        restarted(dexStep('execute', '0xccc3')),
      ]

      await expect(
        executeBatchedSteps({
          client,
          steps,
          stepExecutor,
          statusManager,
          walletClient: walletClient as never,
          executionOptions: {
            acceptExchangeRateUpdateHook: vi.fn().mockResolvedValue(false),
          },
        })
      ).rejects.toMatchObject({
        code: LiFiErrorCode.ExchangeRateUpdateCanceled,
      })

      expect(sendCalls).not.toHaveBeenCalled()
      expect(steps.every((s) => s.execution?.status === 'FAILED')).toBe(true)
    })

    it('waits for the open batch without fetching or signing', async () => {
      const steps = [
        restarted(withOpenAction(dexStep('approve', '0xaaa1'), openBatch)),
        restarted(withOpenAction(dexStep('execute', '0xccc3'), openBatch)),
      ]

      const handled = await executeBatchedSteps({
        client,
        steps,
        stepExecutor,
        statusManager,
        walletClient: walletClient as never,
      })

      expect(handled).toBe(true)
      expect(getUpdatedStep).not.toHaveBeenCalled()
      expect(sendCalls).not.toHaveBeenCalled()
      expect(waitForBatchTransactionReceipt).toHaveBeenCalledTimes(1)
      expect(steps.every((s) => s.execution?.status === 'DONE')).toBe(true)
    })
  })

  it('falls back to per-step execution when another transaction is open', async () => {
    const steps = [
      withOpenAction(dexStep('approve-a', '0xaaa1'), {
        txHash: TX_HASH,
        txType: 'standard',
      }),
      dexStep('execute', '0xccc3'),
    ]

    const handled = await executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
    })

    expect(handled).toBe(false)
    expect(sendCalls).not.toHaveBeenCalled()
    expect(statusManager.findAction(steps[0]!, 'SWAP')?.txHash).toBe(TX_HASH)
  })

  it('fails every step with a final verdict when the sent bundle reverts', async () => {
    waitForBatchTransactionReceipt.mockRejectedValue(
      new TransactionError(
        LiFiErrorCode.TransactionFailed,
        'The bundle reverted.',
        undefined,
        { final: true }
      )
    )
    const steps = [dexStep('approve-a', '0xaaa1'), dexStep('execute', '0xccc3')]

    await expect(
      executeBatchedSteps({
        client,
        steps,
        stepExecutor,
        statusManager,
        walletClient: walletClient as never,
      })
    ).rejects.toBeTruthy()

    expect(sendCalls).toHaveBeenCalledTimes(1)
    for (const step of steps) {
      expect(step.execution?.status).toBe('FAILED')
      const action = statusManager.findAction(step, 'SWAP')
      expect(action?.status).toBe('FAILED')
      expect(action?.txFinal).toBe(true)
    }
  })

  it('resets the steps and asks for a replay when the wallet rejects the 7702 upgrade', async () => {
    sendCalls.mockRejectedValue(
      Object.assign(new Error('upgrade rejected'), {
        cause: { code: AtomicReadyWalletRejectedUpgradeError.code },
      })
    )
    const steps = [dexStep('approve-a', '0xaaa1'), dexStep('execute', '0xccc3')]

    const result = executeBatchedSteps({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient: walletClient as never,
    })

    await expect(result).rejects.toBeInstanceOf(ExecuteStepRetryError)
    await expect(result).rejects.toMatchObject({
      retryParams: { atomicityNotReady: true },
    })
    expect(steps.every((s) => s.execution === undefined)).toBe(true)
  })
})
