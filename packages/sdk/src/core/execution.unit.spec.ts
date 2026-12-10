import type { Mock } from 'vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  ExecutionAction,
  InteractionSettings,
  LiFiStepExtended,
  RouteExtended,
  SDKClient,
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
import { getExecutionState } from './executionState.js'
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
  })

  it.each([
    ['executeRoute', executeRoute],
    ['resumeRoute', resumeRoute],
  ] as const)(
    'merges into a newer execution started with %s',
    async (_, start) => {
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

      // The old execution, stopped while its task still runs.
      const oldStep = buildStepObject({ includingExecution: true })
      const oldRoute = buildRouteObject({ step: oldStep })
      getExecutionState(client).create({
        route: oldRoute,
        executionOptions: { updateRouteHook: vi.fn() },
      })
      const oldStatusManager = new StatusManager(oldRoute.id, client)
      attachStatusManager(oldRoute.id, oldStatusManager, client)
      stopRouteExecution(client, oldRoute)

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

      const liveRoute = getActiveRoute(client, oldRoute.id)!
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
    releaseAttachedRuns()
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
      stopRouteExecution(client, route)
      const newerRun = resumeRoute(client, route)
      await newer.entered
      const newerRoute = getActiveRoute(client, routeId)

      old.release()
      await oldRun

      expect(getActiveRoute(client, routeId)).toBe(newerRoute)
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
    const state = getExecutionState(client)
    const oldExecutors = state.get(routeId)!.executors
    stopRouteExecution(client, route)
    const newerRun = resumeRoute(client, route, { updateRouteHook: newerHook })
    await newer.entered
    const newerSetInteraction = vi.spyOn(newer.executor, 'setInteraction')

    handOut.resolve()
    await oldRun

    expect(oldExecutors).toEqual([])
    expect(oldExecutor.executeStep).not.toHaveBeenCalled()
    expect(state.get(routeId)?.executors).toEqual([newer.executor])
    expect(state.get(routeId)?.executionOptions).toEqual({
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
    stopRouteExecution(client, route)
    const newerRun = resumeRoute(client, route)
    await newer.entered
    const newerRoute = getActiveRoute(client, routeId)

    old.release()
    const oldRoute = await oldRun

    expect(oldRoute.steps[0].execution?.status).toBe('PENDING')
    expect(getStepExecutor).toHaveBeenCalledTimes(2)
    expect(nextStep.executeStep).not.toHaveBeenCalled()
    expect(getActiveRoute(client, routeId)).toBe(newerRoute)
    expect(getExecutionState(client).get(routeId)?.executors).toEqual([
      newer.executor,
    ])
    expect(newer.executor.allowExecution).toBe(true)

    newer.release()
    await newerRun
  })
})

describe('a late transaction write after a newer execution ended', () => {
  const routeId = buildRouteObject({}).id

  afterEach(() => {
    releaseAttachedRuns()
  })

  /** Execution A, stopped while its task waits in the wallet prompt. */
  const stopOldExecution = (
    client: SDKClient
  ): {
    oldStep: LiFiStepExtended
    oldHook: Mock
    oldStatusManager: StatusManager
  } => {
    const oldStep = buildStepObject({ includingExecution: true })
    const oldRoute = buildRouteObject({ step: oldStep })
    const oldHook = vi.fn()
    getExecutionState(client).create({
      route: oldRoute,
      executionOptions: { updateRouteHook: oldHook },
    })
    const oldStatusManager = new StatusManager(oldRoute.id, client)
    attachStatusManager(oldRoute.id, oldStatusManager, client)
    stopRouteExecution(client, oldRoute)
    return { oldStep, oldHook, oldStatusManager }
  }

  /**
   * Execution B: resumes the route, leaves `swap` as the step's SWAP action
   * and ends with `end`.
   */
  const runNewerExecution = async (
    client: SDKClient,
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
    client.providers = [
      {
        isAddress: (): boolean => true,
        getStepExecutor: async (): Promise<StepExecutor> => executor,
      } as unknown as SDKClient['providers'][number],
    ]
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
      const client = { providers: [] } as unknown as SDKClient
      const { oldStep, oldHook, oldStatusManager } = stopOldExecution(client)
      const { liveStep, liveHook } = await runNewerExecution(client, swap, end)
      expect(getActiveRoute(client, routeId)).toBeUndefined()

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
    const client = { providers: [] } as unknown as SDKClient
    const { oldStep, oldHook, oldStatusManager } = stopOldExecution(client)
    const { liveStep, liveHook } = await runNewerExecution(
      client,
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

describe('per-client executionState isolation', () => {
  it('isolates active routes and stopRouteExecution between distinct SDKClient instances even with a shared config', async () => {
    const sharedConfig = { integrator: 'shared-config' }
    const makeHeldClient = () => {
      const entered = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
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
          entered.resolve()
          await release.promise
          return step
        },
      }
      const client = {
        config: sharedConfig,
        providers: [
          {
            isAddress: (): boolean => true,
            getStepExecutor: async (): Promise<StepExecutor> => executor,
          },
        ],
      } as unknown as SDKClient
      return {
        client,
        executor,
        entered: entered.promise,
        release: () => release.resolve(),
      }
    }

    const first = makeHeldClient()
    const second = makeHeldClient()
    const route = buildRouteObject({
      step: buildStepObject({ includingExecution: true }),
    })

    const firstRun = executeRoute(first.client, route)
    const secondRun = executeRoute(second.client, route)
    await Promise.all([first.entered, second.entered])

    expect(getActiveRoute(first.client, route.id)).toBeDefined()
    expect(getActiveRoute(second.client, route.id)).toBeDefined()
    expect(getActiveRoute(first.client, route.id)).not.toBe(
      getActiveRoute(second.client, route.id)
    )

    stopRouteExecution(first.client, route)
    expect(getActiveRoute(first.client, route.id)).toBeUndefined()
    expect(getActiveRoute(second.client, route.id)).toBeDefined()
    expect(first.executor.allowExecution).toBe(false)
    expect(second.executor.allowExecution).toBe(true)

    first.release()
    second.release()
    await Promise.all([firstRun, secondRun])
  })
})
