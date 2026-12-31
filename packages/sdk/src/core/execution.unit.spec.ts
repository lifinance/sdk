import { ChainType, type Token } from '@lifi/types'
import type { Mock } from 'vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExecuteStepRetryError } from '../errors/errors.js'
import type {
  ExecutionAction,
  InteractionSettings,
  LiFiStepExtended,
  RouteExtended,
  SDKClient,
  SDKProvider,
  StepExecutor,
} from '../types/core.js'
import {
  executeRoute,
  getActiveRoute,
  resumeRoute,
  stopRouteExecution,
} from './execution.js'
import {
  attachStatusManager,
  buildRouteObject,
  buildStepObject,
  releaseAttachedRuns,
  SOME_DATE,
} from './execution.unit.mock.js'
import { executionState } from './executionState.js'
import { StatusManager } from './StatusManager.js'
import {
  CLEARED_TRANSACTION_FIELDS,
  hasOpenTransaction,
} from './transactionState.js'

describe('resumeRoute', () => {
  it('prepares the restart on a copy and leaves the caller route unchanged', async () => {
    // Step already DONE, so executeSteps skips it and no provider is needed.
    const route = {
      id: 'route-clone-test',
      steps: [
        {
          id: 'step-1',
          action: { fromAddress: '0xabc' },
          transactionRequest: { data: '0xdata' },
          execution: {
            startedAt: 0,
            status: 'DONE',
            actions: [
              {
                type: 'SWAP',
                status: 'FAILED',
                txHash: '0xswap',
                txFinal: true,
              },
            ],
          },
        },
      ],
    } as unknown as RouteExtended
    const before = JSON.parse(JSON.stringify(route))

    const resumed = await resumeRoute(
      { providers: [] } as unknown as SDKClient,
      route
    )

    expect(JSON.parse(JSON.stringify(route))).toEqual(before)
    expect(resumed.steps[0].execution!.actions).toEqual([])
    expect(resumed.steps[0].transactionRequest).toBeUndefined()
  })
})

describe('a late transaction write after stopRouteExecution', () => {
  afterEach(() => {
    releaseAttachedRuns()
    executionState.delete(buildRouteObject({}).id)
  })

  it.each([
    ['executeRoute', executeRoute],
    ['resumeRoute', resumeRoute],
  ] as const)(
    'merges into a newer execution started with %s',
    async (_, start) => {
      // The old execution, stopped while its task still runs.
      const oldStep = buildStepObject({ includingExecution: true })
      const oldRoute = buildRouteObject({ step: oldStep })
      executionState.create({
        route: oldRoute,
        executionOptions: { updateRouteHook: vi.fn() },
      })
      const oldStatusManager = new StatusManager(oldRoute.id)
      attachStatusManager(oldRoute.id, oldStatusManager)
      stopRouteExecution(oldRoute)

      // The newer execution, held inside its step.
      const entered = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      const executor: StepExecutor = {
        allowUserInteraction: true,
        allowExecution: true,
        setInteraction: (): void => {},
        executeStep: async (
          _client: SDKClient,
          step: LiFiStepExtended
        ): Promise<LiFiStepExtended> => {
          entered.resolve()
          await release.promise
          return step
        },
      }
      const client = {
        providers: [
          {
            isAddress: (): boolean => true,
            getStepExecutor: async () => executor,
          },
        ],
      } as unknown as SDKClient
      const liveHook = vi.fn()
      const running = start(
        client,
        buildRouteObject({
          step: buildStepObject({ includingExecution: true }),
        }),
        { updateRouteHook: liveHook }
      )
      await entered.promise

      oldStatusManager.updateAction(oldStep, 'SWAP', 'PENDING', {
        ...CLEARED_TRANSACTION_FIELDS,
        txHash: '0xlate',
        signedAt: SOME_DATE,
      })

      const liveRoute = getActiveRoute(oldRoute.id)!
      const swap = liveRoute.steps[0].execution?.actions.find(
        (action) => action.type === 'SWAP'
      )
      expect(swap?.txHash).toBe('0xlate')
      expect(liveHook).toHaveBeenCalledTimes(1)
      expect(liveHook.mock.calls[0][0]).toBe(liveRoute)

      release.resolve()
      await running
    }
  )
})

// An old run never stops or deletes a newer execution of its route.
describe('a stopped run whose step ends after a newer execution started', () => {
  const routeId = buildRouteObject({}).id

  /** A step executor held inside `executeStep` until `release`. */
  const heldExecutor = (
    end: (step: LiFiStepExtended) => Promise<LiFiStepExtended>,
    options: { stoppable: boolean }
  ): {
    executor: StepExecutor
    entered: Promise<void>
    release: () => void
  } => {
    const entered = Promise.withResolvers<void>()
    const released = Promise.withResolvers<void>()
    const executor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (settings?: InteractionSettings): void => {
        if (options.stoppable) {
          executor.allowExecution = settings?.allowExecution ?? true
        }
      },
      executeStep: async (
        _client: SDKClient,
        step: LiFiStepExtended
      ): Promise<LiFiStepExtended> => {
        entered.resolve()
        await released.promise
        return end(step)
      },
    }
    return {
      executor,
      entered: entered.promise,
      release: () => released.resolve(),
    }
  }

  afterEach(() => {
    executionState.delete(routeId)
  })

  it.each([
    {
      name: 'ends without DONE',
      stoppable: true,
      end: async (step: LiFiStepExtended): Promise<LiFiStepExtended> => step,
    },
    {
      name: 'throws',
      stoppable: true,
      end: async (): Promise<LiFiStepExtended> => {
        throw new Error('HTTP request failed. Status: 503')
      },
    },
    {
      // An executor the stop did not reach finishes the route and cleans up.
      name: 'ends DONE on an executor the stop did not reach',
      stoppable: false,
      end: async (step: LiFiStepExtended): Promise<LiFiStepExtended> => {
        step.execution!.status = 'DONE'
        return step
      },
    },
  ])(
    'does not stop or delete the newer execution when the old step $name',
    async ({ stoppable, end }) => {
      const old = heldExecutor(end, { stoppable })
      const newer = heldExecutor(async (step) => step, { stoppable: true })
      const executors = [old.executor, newer.executor]
      const client = {
        providers: [
          {
            isAddress: (): boolean => true,
            getStepExecutor: async (): Promise<StepExecutor> =>
              executors.shift()!,
          },
        ],
      } as unknown as SDKClient
      const route = buildRouteObject({
        step: buildStepObject({ includingExecution: true }),
      })

      const oldRun = executeRoute(client, route).catch(
        (error: unknown) => error
      )
      await old.entered
      stopRouteExecution(route)
      const newerRun = resumeRoute(client, route)
      await newer.entered
      const newerRoute = getActiveRoute(routeId)

      old.release()
      await oldRun

      expect(getActiveRoute(routeId)).toBe(newerRoute)
      expect(newer.executor.allowExecution).toBe(true)

      newer.release()
      await newerRun
    }
  )

  // A stop during `getStepExecutor` does not reach the executor that the old
  // run gets after it, so the run does not start the step.
  it('neither registers nor runs the old executor when the stop came during getStepExecutor', async () => {
    const oldExecutor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (): void => {},
      executeStep: vi.fn(
        async (
          _client: SDKClient,
          step: LiFiStepExtended
        ): Promise<LiFiStepExtended> => step
      ),
    }
    const newer = heldExecutor(async (step) => step, { stoppable: true })
    const asked = Promise.withResolvers<void>()
    const handOut = Promise.withResolvers<void>()
    const getStepExecutor = vi
      .fn<() => Promise<StepExecutor>>()
      .mockImplementationOnce(async () => {
        asked.resolve()
        await handOut.promise
        return oldExecutor
      })
      .mockImplementationOnce(async () => newer.executor)
    const client = {
      providers: [{ isAddress: (): boolean => true, getStepExecutor }],
    } as unknown as SDKClient
    const route = buildRouteObject({
      step: buildStepObject({ includingExecution: true }),
    })
    const newerHook = vi.fn()

    const oldRun = executeRoute(client, route, {
      updateRouteHook: vi.fn(),
      executeInBackground: true,
    })
    await asked.promise
    const oldExecutors = executionState.get(routeId)!.executors
    stopRouteExecution(route)
    const newerRun = resumeRoute(client, route, { updateRouteHook: newerHook })
    await newer.entered
    const newerSetInteraction = vi.spyOn(newer.executor, 'setInteraction')

    handOut.resolve()
    await oldRun

    expect(oldExecutors).toEqual([])
    expect(oldExecutor.executeStep).not.toHaveBeenCalled()
    expect(executionState.get(routeId)?.executors).toEqual([newer.executor])
    expect(executionState.get(routeId)?.executionOptions).toEqual({
      updateRouteHook: newerHook,
    })
    expect(newerSetInteraction).not.toHaveBeenCalled()

    newer.release()
    await newerRun
  })

  // The run checks its ownership again before the next step, also for an
  // executor that does not stop when it is told to.
  it('does not continue into the next step when the old executor ignores the stop', async () => {
    const old = heldExecutor(async (step) => step, { stoppable: false })
    const newer = heldExecutor(async (step) => step, { stoppable: true })
    const nextStep: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (): void => {},
      executeStep: vi.fn(
        async (
          _client: SDKClient,
          step: LiFiStepExtended
        ): Promise<LiFiStepExtended> => step
      ),
    }
    const getStepExecutor = vi
      .fn<() => Promise<StepExecutor>>()
      .mockImplementationOnce(async () => old.executor)
      .mockImplementationOnce(async () => newer.executor)
      .mockImplementation(async () => nextStep)
    const client = {
      providers: [{ isAddress: (): boolean => true, getStepExecutor }],
    } as unknown as SDKClient
    const firstStep = buildStepObject({ includingExecution: true })
    const route = {
      ...buildRouteObject({ step: firstStep }),
      steps: [
        firstStep,
        {
          ...buildStepObject({ includingExecution: false }),
          id: 'second-step',
        },
      ],
    }

    const oldRun = executeRoute(client, route)
    await old.entered
    stopRouteExecution(route)
    const newerRun = resumeRoute(client, route)
    await newer.entered
    const newerRoute = getActiveRoute(routeId)

    old.release()
    const oldRoute = await oldRun

    expect(oldRoute.steps[0].execution?.status).toBe('PENDING')
    expect(getStepExecutor).toHaveBeenCalledTimes(2)
    expect(nextStep.executeStep).not.toHaveBeenCalled()
    expect(getActiveRoute(routeId)).toBe(newerRoute)
    expect(executionState.get(routeId)?.executors).toEqual([newer.executor])
    expect(newer.executor.allowExecution).toBe(true)

    newer.release()
    await newerRun
  })
})

describe('a late transaction write after a newer execution ended', () => {
  const routeId = buildRouteObject({}).id

  afterEach(() => {
    releaseAttachedRuns()
    executionState.delete(routeId)
  })

  /** Execution A, stopped while its task waits in the wallet prompt. */
  const stopOldExecution = (): {
    oldStep: LiFiStepExtended
    oldHook: Mock
    oldStatusManager: StatusManager
  } => {
    const oldStep = buildStepObject({ includingExecution: true })
    const oldRoute = buildRouteObject({ step: oldStep })
    const oldHook = vi.fn()
    executionState.create({
      route: oldRoute,
      executionOptions: { updateRouteHook: oldHook },
    })
    const oldStatusManager = new StatusManager(oldRoute.id)
    attachStatusManager(oldRoute.id, oldStatusManager)
    stopRouteExecution(oldRoute)
    return { oldStep, oldHook, oldStatusManager }
  }

  /**
   * Execution B: resumes the route, leaves `swap` as the step's SWAP action
   * and ends with `end`.
   */
  const runNewerExecution = async (
    swap: ExecutionAction,
    end: (step: LiFiStepExtended) => Promise<LiFiStepExtended>
  ): Promise<{ liveStep: LiFiStepExtended; liveHook: Mock }> => {
    let liveStep: LiFiStepExtended | undefined
    const executor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (settings?: InteractionSettings): void => {
        executor.allowExecution = settings?.allowExecution ?? true
      },
      executeStep: async (
        _client: SDKClient,
        step: LiFiStepExtended
      ): Promise<LiFiStepExtended> => {
        liveStep = step
        step.execution!.actions = [{ ...swap }]
        return end(step)
      },
    }
    const client = {
      providers: [
        {
          isAddress: (): boolean => true,
          getStepExecutor: async (): Promise<StepExecutor> => executor,
        },
      ],
    } as unknown as SDKClient
    const liveHook = vi.fn()
    await resumeRoute(
      client,
      buildRouteObject({ step: buildStepObject({ includingExecution: true }) }),
      { updateRouteHook: liveHook }
    ).catch(() => undefined)
    return { liveStep: liveStep!, liveHook }
  }

  const LATE_WRITE = {
    ...CLEARED_TRANSACTION_FIELDS,
    txHash: '0xlate',
    signedAt: SOME_DATE,
  }

  it.each([
    {
      name: 'paused',
      swap: { type: 'SWAP', status: 'ACTION_REQUIRED' },
      end: async (step: LiFiStepExtended): Promise<LiFiStepExtended> => step,
    },
    {
      name: 'failed',
      swap: { type: 'SWAP', status: 'FAILED' },
      end: async (): Promise<LiFiStepExtended> => {
        throw new Error('User rejected the request.')
      },
    },
  ] as {
    name: string
    swap: ExecutionAction
    end: (step: LiFiStepExtended) => Promise<LiFiStepExtended>
  }[])(
    'merges into the route of a newer execution that $name before the write',
    async ({ swap, end }) => {
      const { oldStep, oldHook, oldStatusManager } = stopOldExecution()
      const { liveStep, liveHook } = await runNewerExecution(swap, end)
      expect(getActiveRoute(routeId)).toBeUndefined()

      oldStatusManager.updateAction(oldStep, 'SWAP', 'PENDING', LATE_WRITE)

      expect(liveHook).toHaveBeenCalledTimes(1)
      const delivered = liveHook.mock.calls[0][0] as RouteExtended
      expect(delivered.steps[0]).toBe(liveStep)
      const live = liveStep.execution?.actions.find(
        (action) => action.type === 'SWAP'
      )
      expect(live?.txHash).toBe('0xlate')
      expect(live?.status).toBe(swap.status)
      expect(hasOpenTransaction(live)).toBe(true)
      expect(oldHook).not.toHaveBeenCalled()
    }
  )

  it('leaves the route of a newer execution that ended unchanged when its action is open', async () => {
    const { oldStep, oldHook, oldStatusManager } = stopOldExecution()
    const { liveStep, liveHook } = await runNewerExecution(
      { type: 'SWAP', status: 'PENDING', txHash: '0xlive' },
      async (step) => step
    )

    oldStatusManager.updateAction(oldStep, 'SWAP', 'PENDING', LATE_WRITE)

    expect(liveHook).not.toHaveBeenCalled()
    expect(
      liveStep.execution?.actions.find((action) => action.type === 'SWAP')
        ?.txHash
    ).toBe('0xlive')
    expect(oldHook).not.toHaveBeenCalled()
  })
})

describe('a later step', () => {
  const routeId = 'route-later-step'

  afterEach(() => {
    executionState.delete(routeId)
  })

  const token = (address: string): Partial<Token> => ({ address })
  const tokenA = '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa'
  const tokenB = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
  const swapAction = {
    fromChainId: 1,
    toChainId: 1,
    fromToken: token(tokenA),
    toToken: token(tokenB),
  }
  const approvalAction = { ...swapAction, toToken: token(tokenA.toLowerCase()) }
  const spenderWord = 'c'.repeat(40).padStart(64, '0')
  const amountWord = '3e8'.padStart(64, '0')
  const approvalTransaction = {
    data: `0x095ea7b3${spenderWord}${amountWord}`,
    to: tokenA.toLowerCase(),
    value: '0x0',
  }
  const swapTransaction = { data: '0xswap' }

  /** Runs a route whose first step is done and received `receivedAmount`. */
  const runSecondStep = async (
    receivedAmount: string | undefined,
    firstAction: object = swapAction,
    firstTransaction?: LiFiStepExtended['transactionRequest']
  ): Promise<Partial<LiFiStepExtended>> => {
    let seen: Partial<LiFiStepExtended> = {}
    const executor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (): void => {},
      executeStep: async (
        _client: SDKClient,
        step: LiFiStepExtended
      ): Promise<LiFiStepExtended> => {
        seen = structuredClone({
          action: step.action,
          includedSteps: step.includedSteps,
          transactionRequest: step.transactionRequest,
        })
        step.execution = { startedAt: 0, status: 'DONE', actions: [] }
        return step
      },
    }
    const client = {
      providers: [
        {
          isAddress: (): boolean => true,
          getStepExecutor: async (): Promise<StepExecutor> => executor,
        },
      ],
    } as unknown as SDKClient
    const route = {
      id: routeId,
      steps: [
        {
          id: 'step-1',
          action: { ...firstAction, fromAddress: '0xabc', fromAmount: '500' },
          transactionRequest: firstTransaction,
          execution: {
            startedAt: 0,
            status: 'DONE',
            actions: [],
            toAmount: receivedAmount,
          },
        },
        {
          id: 'step-2',
          action: { ...swapAction, fromAddress: '0xabc', fromAmount: '1000' },
          includedSteps: [{ action: { fromAmount: '1000' } }],
          transactionRequest: { data: '0xquoted' },
        },
      ],
    } as unknown as RouteExtended

    await executeRoute(client, route)
    return seen
  }

  it('gets the amount that arrived and no transaction request built for another amount', async () => {
    const seen = await runSecondStep('999')

    expect(seen.action?.fromAmount).toBe('999')
    expect(seen.includedSteps?.[0].action.fromAmount).toBe('999')
    expect(seen.transactionRequest).toBeUndefined()
  })

  // A stored route can carry the request of an earlier run, which a run
  // through executeRoute (without prepareRestart) would otherwise reuse.
  // A status can be DONE without `receiving.amount`, so the previous step has
  // no `toAmount`. The step keeps its planned amount but still gets a fresh
  // transaction.
  it('gets no transaction request also when the previous step reports no received amount', async () => {
    const seen = await runSecondStep(undefined)

    expect(seen.action?.fromAmount).toBe('1000')
    expect(seen.transactionRequest).toBeUndefined()
  })

  it('gets no transaction request also when the amount that arrived is the same', async () => {
    const seen = await runSecondStep('1000')

    expect(seen.action?.fromAmount).toBe('1000')
    expect(seen.transactionRequest).toBeUndefined()
  })

  // The API cannot build the transaction of a multi-swap step again. The
  // approval can be for another token, so its amount says nothing.
  it.each(['1000', '999', undefined])(
    'keeps the quote after an approval whose token addresses differ in case (received: %s)',
    async (receivedAmount) => {
      const seen = await runSecondStep(
        receivedAmount,
        approvalAction,
        approvalTransaction
      )

      expect(seen.action?.fromAmount).toBe('1000')
      expect(seen.includedSteps?.[0].action.fromAmount).toBe('1000')
      expect(seen.transactionRequest).toEqual({ data: '0xquoted' })
    }
  )

  it.each([
    [
      'a same-token transfer',
      { ...approvalTransaction, data: `0xa9059cbb${spenderWord}${amountWord}` },
    ],
    [
      'an approve selector without arguments',
      { ...approvalTransaction, data: '0x095ea7b3' },
    ],
    [
      'an approve call to a different contract',
      { ...approvalTransaction, to: tokenB },
    ],
    [
      'an approve call that sends native value',
      { ...approvalTransaction, value: '0x1' },
    ],
  ])('does not preserve the quote after %s', async (_name, transaction) => {
    const seen = await runSecondStep(
      '999',
      { ...approvalAction, toToken: approvalAction.fromToken },
      transaction
    )

    expect(seen.action?.fromAmount).toBe('999')
    expect(seen.includedSteps?.[0].action.fromAmount).toBe('999')
    expect(seen.transactionRequest).toBeUndefined()
  })

  /**
   * Runs approval + swap (or the swap alone) until the swap fails, then runs
   * the stored route again. Returns the swap's transaction request at the start
   * of each run.
   */
  const failAndRunAgain = async (
    quoted: { data: string } | undefined,
    runAgain: typeof executeRoute = executeRoute,
    swapOnly = false
  ): Promise<unknown[]> => {
    const seen: unknown[] = []
    let stored: RouteExtended | undefined
    const executor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (): void => {},
      executeStep: async (
        _client: SDKClient,
        step: LiFiStepExtended
      ): Promise<LiFiStepExtended> => {
        const isSwap = step.id === 'swap'
        if (isSwap) {
          seen.push(step.transactionRequest)
          step.transactionRequest ??= { data: '0xfetched' }
        }
        const failed = isSwap && seen.length === 1
        step.execution = {
          startedAt: 0,
          status: failed ? 'FAILED' : 'DONE',
          actions: [],
          toAmount: '500',
        }
        if (failed) {
          stored = JSON.parse(
            JSON.stringify(executionState.get(routeId)?.route)
          )
          throw new Error('rejected')
        }
        return step
      },
    }
    const client = {
      providers: [
        {
          type: ChainType.EVM,
          isAddress: (): boolean => true,
          getStepExecutor: async (): Promise<StepExecutor> => executor,
        },
      ],
    } as unknown as SDKClient
    const route = {
      id: routeId,
      steps: [
        {
          id: 'approve',
          action: { ...approvalAction, fromAddress: '0xabc' },
          transactionRequest: quoted && approvalTransaction,
        },
        {
          id: 'swap',
          action: { ...swapAction, fromAddress: '0xabc' },
          transactionRequest: quoted,
        },
      ].slice(swapOnly ? 1 : 0),
    } as unknown as RouteExtended

    await expect(executeRoute(client, route)).rejects.toThrow('rejected')
    executionState.delete(routeId)
    executor.allowExecution = true
    await runAgain(client, stored!)
    return seen
  }

  it('keeps the transaction request of the route when a failed route runs again', async () => {
    expect(await failAndRunAgain({ data: '0xquoted' })).toEqual([
      { data: '0xquoted' },
      { data: '0xquoted' },
    ])
  })

  it('drops the transaction request it fetched when a failed route runs again', async () => {
    expect(await failAndRunAgain(undefined)).toEqual([undefined, undefined])
  })

  describe.each([
    ['approval + swap', false],
    ['single step', true],
  ])('"Try again" (resumeRoute), %s', (_name, swapOnly) => {
    it('keeps the transaction request of the route', async () => {
      expect(
        await failAndRunAgain({ data: '0xquoted' }, resumeRoute, swapOnly)
      ).toEqual([{ data: '0xquoted' }, { data: '0xquoted' }])
    })

    it('drops the transaction request it fetched', async () => {
      expect(await failAndRunAgain(undefined, resumeRoute, swapOnly)).toEqual([
        undefined,
        undefined,
      ])
    })
  })

  type StartedStep = {
    id: string
    fromAmount: string
    data: unknown
  }

  /**
   * Runs `route` and returns every step as it started. A step without a
   * transaction gets one, as the prepare task does. Every step receives '500'.
   */
  const runRoute = async (
    route: RouteExtended,
    tryExecuteBatchedSteps?: SDKProvider['tryExecuteBatchedSteps']
  ): Promise<StartedStep[]> => {
    const started: StartedStep[] = []
    const executor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (): void => {},
      executeStep: async (
        _client: SDKClient,
        step: LiFiStepExtended
      ): Promise<LiFiStepExtended> => {
        started.push({
          id: step.id,
          fromAmount: step.action.fromAmount,
          data: step.transactionRequest?.data,
        })
        step.transactionRequest ??= { data: '0xfetched' }
        step.execution = {
          startedAt: 0,
          status: 'DONE',
          actions: [],
          toAmount: '500',
        }
        return step
      },
    }
    const client = {
      providers: [
        {
          isAddress: (): boolean => true,
          getStepExecutor: async (): Promise<StepExecutor> => executor,
          tryExecuteBatchedSteps,
        },
      ],
    } as unknown as SDKClient
    await executeRoute(client, route)
    return started
  }

  const stepOf = (
    id: string,
    action: object,
    fromAmount: string,
    transactionRequest?: LiFiStepExtended['transactionRequest']
  ): object => ({
    id,
    action: { ...action, fromAddress: '0xabc', fromAmount },
    transactionRequest,
  })

  const routeOf = (
    steps: object[],
    extra: Partial<RouteExtended> = {}
  ): RouteExtended =>
    ({ id: routeId, steps, ...extra }) as unknown as RouteExtended

  const multiSwap = (): object[] => [
    stepOf('approve-a', approvalAction, '1000', approvalTransaction),
    stepOf(
      'approve-b',
      { ...approvalAction, fromToken: token(tokenB), toToken: token(tokenB) },
      '2000',
      { ...approvalTransaction, to: tokenB }
    ),
    stepOf('swap', swapAction, '1000', swapTransaction),
  ]
  const multiSwapAsQuoted: StartedStep[] = [
    { id: 'approve-a', fromAmount: '1000', data: approvalTransaction.data },
    { id: 'approve-b', fromAmount: '2000', data: approvalTransaction.data },
    { id: 'swap', fromAmount: '1000', data: swapTransaction.data },
  ]

  it('runs every step of a multi-swap with two approvals as quoted', async () => {
    expect(await runRoute(routeOf(multiSwap()))).toEqual(multiSwapAsQuoted)
  })

  it('runs a multi-swap as quoted when the provider does not batch it', async () => {
    const tryExecuteBatchedSteps = vi.fn(async () => false)

    expect(
      await runRoute(routeOf(multiSwap()), tryExecuteBatchedSteps)
    ).toEqual(multiSwapAsQuoted)
    expect(tryExecuteBatchedSteps).toHaveBeenCalledOnce()
  })

  it('runs a multi-swap as quoted after the wallet rejects the 7702 upgrade', async () => {
    const tryExecuteBatchedSteps = vi.fn(async () => {
      throw new ExecuteStepRetryError('rejected', { atomicityNotReady: true })
    })

    expect(
      await runRoute(routeOf(multiSwap()), tryExecuteBatchedSteps)
    ).toEqual(multiSwapAsQuoted)
  })

  it('refreshes the quote after a cross-chain step even with approval calldata', async () => {
    const bridge = { ...approvalAction, toChainId: 10 }

    expect(
      await runRoute(
        routeOf([
          stepOf('bridge', bridge, '1000', approvalTransaction),
          stepOf('swap', swapAction, '1000', swapTransaction),
        ])
      )
    ).toEqual([
      { id: 'bridge', fromAmount: '1000', data: approvalTransaction.data },
      { id: 'swap', fromAmount: '500', data: undefined },
    ])
  })

  it('updates the amount after an approval when the route came without a transaction', async () => {
    expect(
      await runRoute(
        routeOf([
          stepOf('approve', approvalAction, '1000', approvalTransaction),
          stepOf('deposit', swapAction, '1000'),
        ])
      )
    ).toEqual([
      { id: 'approve', fromAmount: '1000', data: approvalTransaction.data },
      { id: 'deposit', fromAmount: '500', data: undefined },
    ])
  })

  it('saves an empty list when every transaction came with the route', async () => {
    const route = routeOf(multiSwap())
    let saved: RouteExtended | undefined
    await runRoute(route, async () => {
      saved = structuredClone(executionState.get(routeId)?.route)
      return false
    })

    expect(saved?.stepIdsWithFetchedTransaction).toEqual([])
  })

  it('saves no list for a route that an older SDK version ran', async () => {
    const failed = { startedAt: 0, status: 'FAILED', actions: [] }
    const route = routeOf(
      multiSwap().map((step) => ({ ...step, execution: failed }))
    )
    let saved: RouteExtended | undefined
    const started = await runRoute(route, async () => {
      saved = structuredClone(executionState.get(routeId)?.route)
      return false
    })

    expect(saved).toBeDefined()
    expect(saved?.stepIdsWithFetchedTransaction).toBeUndefined()
    expect(started).toEqual(multiSwapAsQuoted)
  })

  // `resumeRoute` dropped them all, so the SDK fetches every one.
  it('saves a list for such a route when it has no transactions left', async () => {
    const execution = { startedAt: 0, status: 'FAILED', actions: [] }
    const route = routeOf([
      { ...stepOf('approve', approvalAction, '1000'), execution },
      { ...stepOf('deposit', swapAction, '1000'), execution },
    ])
    let saved: RouteExtended | undefined
    await runRoute(route, async () => {
      saved = structuredClone(executionState.get(routeId)?.route)
      return false
    })

    expect(saved?.stepIdsWithFetchedTransaction).toEqual(['approve', 'deposit'])
  })

  it('remembers the fetched transactions of earlier runs', async () => {
    const route = routeOf(
      [
        stepOf('approve', approvalAction, '1000', approvalTransaction),
        stepOf('deposit', swapAction, '1000', { data: '0xold' }),
        stepOf('last', swapAction, '1000'),
      ],
      { stepIdsWithFetchedTransaction: ['approve', 'deposit'] }
    )

    const started = await runRoute(route)

    expect(started[1]).toEqual({
      id: 'deposit',
      fromAmount: '500',
      data: undefined,
    })
  })
})

describe('executeRoute route-level batching', () => {
  const batchAction = {
    fromAddress: '0xabc',
    fromChainId: 1,
    toChainId: 1,
    fromToken: { address: '0xaaa' },
    toToken: { address: '0xbbb' },
  }

  afterEach(() => {
    executionState.delete('route-batch-test')
  })

  it('uses tryExecuteBatchedSteps once and skips per-step executeStep', async () => {
    const executeStep = vi.fn()
    const tryExecuteBatchedSteps = vi.fn(
      async ({ steps }: { steps: LiFiStepExtended[] }) => {
        for (const step of steps) {
          step.execution = {
            startedAt: Date.now(),
            status: 'DONE',
            actions: [
              {
                type: 'SWAP',
                status: 'DONE',
                chainId: 1,
                txType: 'batched',
                taskId: '0xbatch',
              },
            ],
          }
        }
        return true
      }
    )
    const executor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (): void => {},
      executeStep,
    }
    const client = {
      providers: [
        {
          isAddress: (): boolean => true,
          getStepExecutor: async (): Promise<StepExecutor> => executor,
          tryExecuteBatchedSteps,
        },
      ],
    } as unknown as SDKClient

    const route = {
      id: 'route-batch-test',
      steps: [
        {
          id: 'approve',
          tool: 'some-dex',
          action: batchAction,
          transactionRequest: { data: '0xapprove', to: '0xtoken' },
        },
        {
          id: 'execute',
          tool: 'some-dex',
          action: batchAction,
          transactionRequest: { data: '0xexecute', to: '0xrouter' },
        },
      ],
    } as unknown as RouteExtended

    const result = await executeRoute(client, route)

    expect(tryExecuteBatchedSteps).toHaveBeenCalledTimes(1)
    expect(executeStep).not.toHaveBeenCalled()
    expect(result.steps.every((s) => s.execution?.status === 'DONE')).toBe(true)
  })

  it('falls back to per-step executeStep when tryExecuteBatchedSteps returns false', async () => {
    const executeStep = vi.fn(
      async (_client: SDKClient, step: LiFiStepExtended) => {
        step.execution = {
          startedAt: Date.now(),
          status: 'DONE',
          actions: [],
        }
        return step
      }
    )
    const tryExecuteBatchedSteps = vi.fn(async () => false)
    const executor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (): void => {},
      executeStep,
    }
    const client = {
      providers: [
        {
          isAddress: (): boolean => true,
          getStepExecutor: async (): Promise<StepExecutor> => executor,
          tryExecuteBatchedSteps,
        },
      ],
    } as unknown as SDKClient

    const route = {
      id: 'route-batch-test',
      steps: [
        {
          id: 'approve',
          tool: 'some-dex',
          action: batchAction,
          transactionRequest: { data: '0xapprove', to: '0xtoken' },
        },
        {
          id: 'execute',
          tool: 'some-dex',
          action: batchAction,
          transactionRequest: { data: '0xexecute', to: '0xrouter' },
        },
      ],
    } as unknown as RouteExtended

    await executeRoute(client, route)

    expect(tryExecuteBatchedSteps).toHaveBeenCalledTimes(1)
    expect(executeStep).toHaveBeenCalledTimes(2)
  })
  const buildBatchRoute = (
    steps: Array<Partial<LiFiStepExtended>> = [{}, {}]
  ): RouteExtended =>
    ({
      id: 'route-batch-test',
      steps: steps.map((overrides, index) => ({
        id: index === steps.length - 1 ? 'execute' : `approve-${index}`,
        tool: 'some-dex',
        action: batchAction,
        transactionRequest: { data: `0x0${index}`, to: '0xrouter' },
        ...overrides,
      })),
    }) as unknown as RouteExtended

  const buildBatchClient = (
    executor: StepExecutor,
    tryExecuteBatchedSteps: Mock
  ): SDKClient =>
    ({
      providers: [
        {
          isAddress: (): boolean => true,
          getStepExecutor: async (): Promise<StepExecutor> => executor,
          tryExecuteBatchedSteps,
        },
      ],
    }) as unknown as SDKClient

  const doneExecuteStep = (): Mock =>
    vi.fn(async (_client: SDKClient, step: LiFiStepExtended) => {
      step.execution = { startedAt: Date.now(), status: 'DONE', actions: [] }
      return step
    })

  it('runs every step with the replay parameters after the wallet rejects the 7702 upgrade', async () => {
    const executeStep = doneExecuteStep()
    const tryExecuteBatchedSteps = vi.fn(async () => {
      throw new ExecuteStepRetryError('upgrade rejected', {
        atomicityNotReady: true,
      })
    })
    const executor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (): void => {},
      executeStep,
    }

    await executeRoute(
      buildBatchClient(executor, tryExecuteBatchedSteps),
      buildBatchRoute()
    )

    expect(tryExecuteBatchedSteps).toHaveBeenCalledTimes(1)
    expect(executeStep).toHaveBeenCalledTimes(2)
    for (const call of executeStep.mock.calls) {
      expect(call[2]).toEqual({ atomicityNotReady: true })
    }
  })

  it('stops the route when the batch paused before the wallet prompt', async () => {
    const executeStep = vi.fn()
    const tryExecuteBatchedSteps = vi.fn(
      async ({ steps }: { steps: LiFiStepExtended[] }) => {
        for (const step of steps) {
          step.execution = {
            startedAt: Date.now(),
            status: 'ACTION_REQUIRED',
            actions: [],
          }
        }
        return true
      }
    )
    const executor: StepExecutor = {
      allowUserInteraction: false,
      allowExecution: true,
      setInteraction: (settings?: InteractionSettings): void => {
        executor.allowExecution = settings?.allowExecution ?? true
      },
      executeStep,
    }

    const result = await executeRoute(
      buildBatchClient(executor, tryExecuteBatchedSteps),
      buildBatchRoute()
    )

    expect(executeStep).not.toHaveBeenCalled()
    expect(executor.allowExecution).toBe(false)
    expect(executionState.get('route-batch-test')).toBeUndefined()
    expect(
      result.steps.every((s) => s.execution?.status === 'ACTION_REQUIRED')
    ).toBe(true)
  })

  it('does not try the batch when a step of the route is already DONE', async () => {
    const executeStep = doneExecuteStep()
    const tryExecuteBatchedSteps = vi.fn(async () => true)
    const executor: StepExecutor = {
      allowUserInteraction: true,
      allowExecution: true,
      setInteraction: (): void => {},
      executeStep,
    }

    await executeRoute(
      buildBatchClient(executor, tryExecuteBatchedSteps),
      buildBatchRoute([
        { execution: { startedAt: 1, status: 'DONE', actions: [] } },
        {},
        {},
      ])
    )

    expect(tryExecuteBatchedSteps).not.toHaveBeenCalled()
    expect(executeStep).toHaveBeenCalledTimes(2)
  })
})
