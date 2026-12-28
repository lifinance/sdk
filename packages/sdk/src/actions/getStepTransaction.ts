import type { LiFiStep, RequestOptions } from '@lifi/types'
import { ChainId } from '@lifi/types'
import type { LiFiStepRequest } from '../types/actions.js'
import type { SDKClient } from '../types/core.js'
import { isStep } from '../utils/isStep.js'
import { request } from '../utils/request.js'

/**
 * Get the transaction data for a single step of a route
 * @param client - The SDK client
 * @param step - The step object.
 * @param options - Request options
 * @returns The step populated with the transaction data.
 * @throws {LiFiError} Throws a LiFiError if request fails.
 */
export const getStepTransaction = async (
  client: SDKClient,
  step: LiFiStepRequest,
  options?: RequestOptions
): Promise<LiFiStep> => {
  if (!isStep(step)) {
    // While the validation fails for some users we should not enforce it
    console.warn('SDK Validation: Invalid Step', step)
  }

  const { config } = client

  let requestUrl = `${config.apiUrl}/advanced/stepTransaction`
  const jitoBundle = config.routeOptions?.jitoBundle
  const svmSponsor = config.routeOptions?.svmSponsor
  const svmPriorityFeeLevel = config.routeOptions?.svmPriorityFeeLevel

  if (step.action.fromChainId === ChainId.SOL) {
    const queryParams = new URLSearchParams()
    if (jitoBundle) {
      queryParams.set('jitoBundle', jitoBundle.toString())
    }
    if (svmSponsor) {
      queryParams.set('svmSponsor', svmSponsor)
    }
    if (svmPriorityFeeLevel) {
      queryParams.set('svmPriorityFeeLevel', svmPriorityFeeLevel)
    }
    // Not `queryParams.size`: polyfills such as react-native-url-polyfill
    // leave it undefined, which would drop every param.
    const query = queryParams.toString()
    if (query) {
      requestUrl = `${requestUrl}?${query}`
    }
  }

  return await request<LiFiStep>(config, requestUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(step),
    signal: options?.signal,
  })
}
