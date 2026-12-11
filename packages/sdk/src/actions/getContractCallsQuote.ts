import type {
  ContractCallsQuoteRequest,
  LiFiStep,
  RequestOptions,
} from '@lifi/types'
import {
  isContractCallsRequestWithFromAmount,
  isContractCallsRequestWithToAmount,
} from '@lifi/types'
import { ValidationError } from '../errors/errors.js'
import { SDKError } from '../errors/SDKError.js'
import type { SDKClient } from '../types/core.js'
import { request } from '../utils/request.js'

/**
 * Get a quote for a destination contract call
 * @param client - The SDK client
 * @param params - The configuration of the requested destination call
 * @param options - Request options
 * @throws {LiFiError} - Throws a LiFiError if request fails
 * @returns - Returns step.
 */
export const getContractCallsQuote = async (
  client: SDKClient,
  params: ContractCallsQuoteRequest,
  options?: RequestOptions
): Promise<LiFiStep> => {
  // validation
  const requiredParameters: Array<keyof ContractCallsQuoteRequest> = [
    'fromChain',
    'fromToken',
    'fromAddress',
    'toChain',
    'toToken',
    'contractCalls',
  ]
  for (const requiredParameter of requiredParameters) {
    if (!params[requiredParameter]) {
      throw new SDKError(
        new ValidationError(
          `Required parameter "${requiredParameter}" is missing.`
        )
      )
    }
  }
  if (
    !isContractCallsRequestWithFromAmount(params) &&
    !isContractCallsRequestWithToAmount(params)
  ) {
    throw new SDKError(
      new ValidationError(
        `Required parameter "fromAmount" or "toAmount" is missing.`
      )
    )
  }
  // apply defaults without mutating caller params
  // option.order is not used in this endpoint
  const body: ContractCallsQuoteRequest = {
    ...params,
    integrator: params.integrator ?? client.config.integrator,
    slippage: params.slippage ?? client.config.routeOptions?.slippage,
    referrer: params.referrer ?? client.config.routeOptions?.referrer,
    fee: params.fee ?? client.config.routeOptions?.fee,
    allowBridges:
      params.allowBridges ?? client.config.routeOptions?.bridges?.allow,
    denyBridges:
      params.denyBridges ?? client.config.routeOptions?.bridges?.deny,
    preferBridges:
      params.preferBridges ?? client.config.routeOptions?.bridges?.prefer,
    allowExchanges:
      params.allowExchanges ?? client.config.routeOptions?.exchanges?.allow,
    denyExchanges:
      params.denyExchanges ?? client.config.routeOptions?.exchanges?.deny,
    preferExchanges:
      params.preferExchanges ?? client.config.routeOptions?.exchanges?.prefer,
  }
  // send request
  return await request<LiFiStep>(
    client.config,
    `${client.config.apiUrl}/quote/contractCalls`,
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
