import type { RequestOptions, RoutesResponse } from '@lifi/types'
import { ValidationError } from '../errors/errors.js'
import { SDKError } from '../errors/SDKError.js'
import type { RoutesRequest } from '../types/actions.js'
import type { SDKClient } from '../types/core.js'
import { isRoutesRequest } from '../utils/isRoutesRequest.js'
import { request } from '../utils/request.js'

/**
 * Get a set of routes for a request that describes a transfer of tokens.
 * @param client - The SDK client.
 * @param params - A description of the transfer.
 * @param options - Request options
 * @returns The resulting routes that can be used to realize the described transfer of tokens.
 * @throws {LiFiError} Throws a LiFiError if request fails.
 */
export const getRoutes = async (
  client: SDKClient,
  params: RoutesRequest,
  options?: RequestOptions
): Promise<RoutesResponse> => {
  if (!isRoutesRequest(params)) {
    throw new SDKError(new ValidationError('Invalid routes request.'))
  }
  // apply defaults without mutating caller params
  const body: RoutesRequest = {
    ...params,
    options: {
      integrator: client.config.integrator,
      ...client.config.routeOptions,
      ...params.options,
    },
  }

  return await request<RoutesResponse>(
    client.config,
    `${client.config.apiUrl}/advanced/routes`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: options?.signal,
    }
  )
}
