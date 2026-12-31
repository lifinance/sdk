import type { Route } from '@lifi/types'
import { LiFiErrorCode } from '../errors/constants.js'
import { ExecuteStepRetryError, ProviderError } from '../errors/errors.js'
import type {
  ExecuteStepRetryParams,
  ExecutionOptions,
  LiFiStepExtended,
  RouteExtended,
  SDKClient,
  SDKProvider,
} from '../types/core.js'
import { executionState } from './executionState.js'
import { prepareRestart } from './prepareRestart.js'

/**
 * Execute a route.
 * @param client - The SDK client.
 * @param route - The route that should be executed. Cannot be an active route.
 * @param executionOptions - An object containing settings and callbacks.
 * @returns The executed route.
 * @throws {LiFiError} Throws a LiFiError if the execution fails.
 */
export const executeRoute = async (
  client: SDKClient,
  route: Route,
  executionOptions?: ExecutionOptions
): Promise<RouteExtended> => {
  // Deep clone to prevent side effects
  const clonedRoute = structuredClone<Route>(route)

  let executionPromise = executionState.get(clonedRoute.id)?.promise
  // Check if route is already running
  if (executionPromise) {
    return executionPromise
  }

  executionState.create({ route: clonedRoute, executionOptions })
  executionPromise = executeSteps(client, clonedRoute)
  executionState.update({
    route: clonedRoute,
    promise: executionPromise,
  })

  return executionPromise
}

/**
 * Resume the execution of a route that has been stopped or had an error while executing.
 * @param client - The SDK client.
 * @param route - The route that is to be executed. Cannot be an active route.
 * @param executionOptions - An object containing settings and callbacks.
 * @returns The executed route.
 * @throws {LiFiError} Throws a LiFiError if the execution fails.
 */
export const resumeRoute = async (
  client: SDKClient,
  route: Route,
  executionOptions?: ExecutionOptions
): Promise<RouteExtended> => {
  const execution = executionState.get(route.id)

  if (execution) {
    const executionHalted = execution.executors.some(
      (executor) => !executor.allowExecution
    )
    if (!executionHalted) {
      // Check if we want to resume route execution in the background
      updateRouteExecution(route, {
        executeInBackground: executionOptions?.executeInBackground,
      })
      if (!execution.promise) {
        // We should never reach this point if we do clean-up properly
        throw new Error('Route execution promise not found.')
      }
      return execution.promise
    }
  }

  // Restart from a copy: the caller's route (e.g. an integrator's store) must
  // only change through `updateRouteHook`.
  const restartRoute = structuredClone<RouteExtended>(route)
  prepareRestart(restartRoute, client)

  return executeRoute(client, restartRoute, executionOptions)
}

/**
 * True while `route` is the execution registered for its id. A stopped run
 * keeps going until its step ends; it must not stop or delete a newer
 * execution of the same route.
 */
const ownsExecution = (route: RouteExtended): boolean =>
  executionState.get(route.id)?.route === route

// ERC-20 approve(address,uint256): selector, padded spender, and amount.
const ERC20_APPROVE_CALLDATA = /^0x095ea7b30{24}[0-9a-f]{104}$/i

const isApprovalStep = ({
  action,
  transactionRequest,
}: LiFiStepExtended): boolean => {
  const { to, data, value } = transactionRequest ?? {}
  return (
    action.fromChainId === action.toChainId &&
    data !== undefined &&
    ERC20_APPROVE_CALLDATA.test(data) &&
    to !== undefined &&
    /^0x[0-9a-f]{40}$/i.test(to) &&
    to.toLowerCase() === action.fromToken.address.toLowerCase() &&
    (value === undefined || /^(?:0x)?0+$/i.test(value))
  )
}

/**
 * Adds the steps that have no transaction yet to
 * `route.stepIdsWithFetchedTransaction`. A route that an older SDK version ran
 * has no list, and its transactions can be from either source: it stays
 * without one.
 */
const recordFetchedTransactions = (route: RouteExtended): void => {
  if (
    !route.stepIdsWithFetchedTransaction &&
    route.steps.some((step) => step.execution) &&
    route.steps.some((step) => step.transactionRequest)
  ) {
    return
  }
  const ids = new Set(route.stepIdsWithFetchedTransaction)
  for (const step of route.steps) {
    if (!step.transactionRequest) {
      ids.add(step.id)
    }
  }
  route.stepIdsWithFetchedTransaction = [...ids]
}

const executeSteps = async (
  client: SDKClient,
  route: RouteExtended
): Promise<RouteExtended> => {
  recordFetchedTransactions(route)

  // A provider's multi-step batch is tried once per run, before any step of
  // the route is DONE. After a fallback the rest of the route runs per step.
  let tryBatch = !route.steps.some((step) => step.execution?.status === 'DONE')
  // Set when the batch asked for a replay (the wallet rejected the 7702
  // upgrade). Every step of this run then starts with it, so the wallet does
  // not ask for the upgrade again on each step.
  let batchRetryParams: ExecuteStepRetryParams | undefined

  // Loop over steps and execute them
  for (let index = 0; index < route.steps.length; index++) {
    const execution = executionState.get(route.id)
    // Check if execution has stopped in the meantime. A newer execution of the
    // same route id is not ours, also when our executor ignored the stop.
    if (!execution || execution.route !== route) {
      break
    }

    const step = route.steps[index]
    const previousStep = route.steps[index - 1]
    // Check if the step is already done
    if (step.execution?.status === 'DONE') {
      continue
    }

    // An approval does not change what the next step needs, so a transaction
    // that came with the route is still valid, and the API may not be able to
    // build it again (multi-swap). The amount stays too: the approval can be
    // for another token.
    const keepAsQuoted =
      Boolean(step.transactionRequest?.data) &&
      previousStep !== undefined &&
      isApprovalStep(previousStep) &&
      !route.stepIdsWithFetchedTransaction?.includes(step.id)

    if (previousStep && !keepAsQuoted) {
      // Without a transaction request, the prepare task quotes a later step
      // again. Drop it in all other cases: a stored route can carry the
      // request of an earlier run, and a new run through `executeRoute` (no
      // `prepareRestart`) would reuse it, also when the amount did not change
      // or the previous step reported no received amount.
      // `estimate` and `typedData` stay: `stepComparison` compares the fresh
      // quote with the quoted estimate, and the EVM strategy reads typed data
      // before prepare.
      step.transactionRequest = undefined
    }

    // Update step fromAmount using output of the previous step execution. In the future this should be handled by calling `updateRoute`
    const receivedAmount = previousStep?.execution?.toAmount
    if (receivedAmount && !keepAsQuoted) {
      step.action.fromAmount = receivedAmount
      if (step.includedSteps?.length) {
        step.includedSteps[0].action.fromAmount = receivedAmount
      }
    }

    try {
      const fromAddress = step.action.fromAddress
      if (!fromAddress) {
        throw new Error('Action fromAddress is not specified.')
      }

      const provider = client.providers.find((provider: SDKProvider) =>
        provider.isAddress(fromAddress)
      )

      if (!provider) {
        throw new ProviderError(
          LiFiErrorCode.ProviderUnavailable,
          'SDK Execution Provider not found.'
        )
      }

      const stepExecutor = await provider.getStepExecutor({
        routeId: route.id,
        executionOptions: execution.executionOptions,
      })
      // A stop during the await did not reach this executor, and a newer
      // execution of the route may run now: do not start the step.
      if (!ownsExecution(route)) {
        return route
      }
      // In flight until the step settles, the retry included: a stop keeps
      // the records a late write of this run needs (`executionState`).
      executionState.retain(route.id)
      // Taken from this execution, not looked up again for the retry: a
      // newer execution of the route id has its own.
      const { signal } = execution.abortController
      let executedStep: LiFiStepExtended | undefined
      try {
        execution.executors.push(stepExecutor)

        // Check if we want to execute this step in the background
        if (execution.executionOptions) {
          updateRouteExecution(route, execution.executionOptions)
        }

        // Multi-step EIP-5792 batch: the provider sends the remaining steps
        // in one wallet call, or returns false to keep the per-step loop.
        const remainingSteps = route.steps.slice(index)
        let batched = false
        if (
          tryBatch &&
          remainingSteps.length >= 2 &&
          provider.tryExecuteBatchedSteps
        ) {
          tryBatch = false
          try {
            batched = await provider.tryExecuteBatchedSteps({
              client,
              routeId: route.id,
              steps: remainingSteps,
              stepExecutor,
              executionOptions: execution.executionOptions,
              signal,
            })
          } catch (e) {
            // Nothing was sent: run the steps one by one with the replay
            // parameters instead.
            if (!(e instanceof ExecuteStepRetryError)) {
              throw e
            }
            batchRetryParams = e.retryParams
          }
        }

        if (batched) {
          // Stop when the batch paused (no interaction) or failed mid-flight.
          if (
            remainingSteps.some((s) => s.execution?.status !== 'DONE') &&
            ownsExecution(route)
          ) {
            stopRouteExecution(route)
          }
          if (!stepExecutor.allowExecution) {
            return route
          }
          // Remaining steps are DONE (or we stopped). The for-loop continues
          // and skips DONE steps.
          continue
        }

        try {
          executedStep = await stepExecutor.executeStep(
            client,
            step,
            batchRetryParams,
            signal
          )
        } catch (e) {
          if (e instanceof ExecuteStepRetryError) {
            // A stop ended this run while its first attempt ran: the replay
            // would be new work on a stopped executor.
            if (!stepExecutor.allowExecution) {
              return route
            }
            step.execution = undefined
            executedStep = await stepExecutor.executeStep(
              client,
              step,
              batchRetryParams
                ? { ...batchRetryParams, ...e.retryParams }
                : e.retryParams,
              signal
            )
          } else {
            throw e
          }
        }
      } finally {
        executionState.release(route.id)
      }

      // We may reach this point if user interaction isn't allowed. We want to stop execution until we resume it
      if (
        executedStep &&
        executedStep.execution?.status !== 'DONE' &&
        ownsExecution(route)
      ) {
        stopRouteExecution(route)
      }

      // Execution stopped during the current step, we don't want to continue to the next step so we return already
      if (!stepExecutor.allowExecution) {
        return route
      }
    } catch (e) {
      if (ownsExecution(route)) {
        stopRouteExecution(route)
      }
      throw e
    }
  }

  // Clean up after the execution
  if (ownsExecution(route)) {
    executionState.delete(route.id)
  }
  return route
}

/**
 * Updates route execution to background or foreground state.
 * @param route - A route that is currently in execution.
 * @param options - An object with execution settings.
 */
export const updateRouteExecution = (
  route: Route,
  options: ExecutionOptions
): void => {
  const execution = executionState.get(route.id)
  if (!execution) {
    return
  }

  if ('executeInBackground' in options) {
    for (const executor of execution.executors) {
      executor.setInteraction({
        allowInteraction: !options?.executeInBackground,
        allowUpdates: true,
      })
    }
  }
  // Update active route settings so we know what the current state of execution is
  execution.executionOptions = {
    ...execution.executionOptions,
    ...options,
  }
}

/**
 * Stops the execution of an active route.
 * @param route - A route that is currently in execution.
 * @returns The stopped route.
 */
export const stopRouteExecution = (route: Route): Route => {
  const execution = executionState.get(route.id)
  if (!execution) {
    return route
  }

  for (const executor of execution.executors) {
    executor.setInteraction({
      allowInteraction: false,
      allowUpdates: false,
      allowExecution: false,
    })
  }
  executionState.delete(route.id)
  // The abort can run before or after the two steps above: its listeners
  // only clear timers, drop the shared poll and reject promises, and the
  // tasks handle the rejections after this function returns. The
  // `setInteraction` loop must run before `executionState.delete`, because
  // `StatusManager.allowUpdates(false)` keeps the route and hook from the
  // execution state.
  execution.abortController.abort()
  return execution.route
}

/**
 * Get the list of active routes.
 * @returns A list of routes.
 */
export const getActiveRoutes = (): RouteExtended[] => {
  return Object.values(executionState.state)
    .map((dict) => dict?.route)
    .filter(Boolean) as RouteExtended[]
}

/**
 * Return the current route information for given route. The route has to be active.
 * @param routeId - A route id.
 * @returns The updated route.
 */
export const getActiveRoute = (routeId: string): RouteExtended | undefined => {
  return executionState.get(routeId)?.route
}
