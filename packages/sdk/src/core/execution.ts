import type { Route } from '@lifi/types'
import { LiFiErrorCode } from '../errors/constants.js'
import { ExecuteStepRetryError, ProviderError } from '../errors/errors.js'
import type {
  ExecutionOptions,
  LiFiStepExtended,
  RouteExtended,
  SDKClient,
  SDKProvider,
} from '../types/core.js'
import { getExecutionState } from './executionState.js'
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
  const state = getExecutionState(client)
  // Deep clone to prevent side effects
  const clonedRoute = structuredClone<Route>(route)

  let executionPromise = state.get(clonedRoute.id)?.promise
  // Check if route is already running
  if (executionPromise) {
    return executionPromise
  }

  state.create({ route: clonedRoute, executionOptions })
  executionPromise = executeSteps(client, clonedRoute)
  state.update({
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
  const state = getExecutionState(client)
  const execution = state.get(route.id)

  if (execution) {
    const executionHalted = execution.executors.some(
      (executor) => !executor.allowExecution
    )
    if (!executionHalted) {
      // Check if we want to resume route execution in the background
      updateRouteExecution(client, route, {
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
  prepareRestart(restartRoute)

  return executeRoute(client, restartRoute, executionOptions)
}

/**
 * True while `route` is the execution registered for its id. A stopped run
 * keeps going until its step ends; it must not stop or delete a newer
 * execution of the same route.
 */
const ownsExecution = (client: SDKClient, route: RouteExtended): boolean =>
  getExecutionState(client).get(route.id)?.route === route

const executeSteps = async (
  client: SDKClient,
  route: RouteExtended
): Promise<RouteExtended> => {
  const state = getExecutionState(client)
  // Loop over steps and execute them
  for (let index = 0; index < route.steps.length; index++) {
    const execution = state.get(route.id)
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

    // Update step fromAmount using output of the previous step execution. In the future this should be handled by calling `updateRoute`
    if (previousStep?.execution?.toAmount) {
      step.action.fromAmount = previousStep.execution.toAmount
      if (step.includedSteps?.length) {
        step.includedSteps[0].action.fromAmount =
          previousStep.execution.toAmount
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
        sdkClient: client,
      })
      // A stop during the await did not reach this executor, and a newer
      // execution of the route may run now: do not start the step.
      if (!ownsExecution(client, route)) {
        return route
      }
      // In flight until the step settles, the retry included: a stop keeps
      // the records a late write of this run needs (`executionState`).
      state.retain(route.id)
      // Taken from this execution, not looked up again for the retry: a
      // newer execution of the route id has its own.
      const { signal } = execution.abortController
      let executedStep: LiFiStepExtended
      try {
        execution.executors.push(stepExecutor)

        // Check if we want to execute this step in the background
        if (execution.executionOptions) {
          updateRouteExecution(client, route, execution.executionOptions)
        }

        try {
          executedStep = await stepExecutor.executeStep(
            client,
            step,
            undefined,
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
              e.retryParams,
              signal
            )
          } else {
            throw e
          }
        }
      } finally {
        state.release(route.id)
      }

      // We may reach this point if user interaction isn't allowed. We want to stop execution until we resume it
      if (
        executedStep.execution?.status !== 'DONE' &&
        ownsExecution(client, route)
      ) {
        stopRouteExecution(client, route)
      }

      // Execution stopped during the current step, we don't want to continue to the next step so we return already
      if (!stepExecutor.allowExecution) {
        return route
      }
    } catch (e) {
      if (ownsExecution(client, route)) {
        stopRouteExecution(client, route)
      }
      throw e
    }
  }

  // Clean up after the execution
  if (ownsExecution(client, route)) {
    state.delete(route.id)
  }
  return route
}

/**
 * Updates route execution to background or foreground state.
 * @param client - The SDK client.
 * @param route - A route that is currently in execution.
 * @param options - An object with execution settings.
 */
export const updateRouteExecution = (
  client: SDKClient,
  route: Route,
  options: ExecutionOptions
): void => {
  const execution = getExecutionState(client).get(route.id)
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
 * @param client - The SDK client.
 * @param route - A route that is currently in execution.
 * @returns The stopped route.
 */
export const stopRouteExecution = (client: SDKClient, route: Route): Route => {
  const state = getExecutionState(client)
  const execution = state.get(route.id)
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
  state.delete(route.id)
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
 * @param client - The SDK client.
 * @returns A list of routes.
 */
export const getActiveRoutes = (client: SDKClient): RouteExtended[] => {
  return Object.values(getExecutionState(client).state)
    .map((dict) => dict?.route)
    .filter(Boolean) as RouteExtended[]
}

/**
 * Return the current route information for given route. The route has to be active.
 * @param client - The SDK client.
 * @param routeId - A route id.
 * @returns The updated route.
 */
export const getActiveRoute = (
  client: SDKClient,
  routeId: string
): RouteExtended | undefined => {
  return getExecutionState(client).get(routeId)?.route
}
