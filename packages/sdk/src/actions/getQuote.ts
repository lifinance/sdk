import type { LiFiStep, RequestOptions } from '@lifi/types'
import { ValidationError } from '../errors/errors.js'
import { SDKError } from '../errors/SDKError.js'
import type {
  QuoteRequest,
  QuoteRequestFromAmount,
  QuoteRequestToAmount,
} from '../types/actions.js'
import type { SDKClient } from '../types/core.js'
import { request } from '../utils/request.js'
import { toQueryString } from '../utils/toQueryString.js'

/**
 * Get a quote for a token transfer
 * @param client - The SDK client
 * @param params - The configuration of the requested quote
 * @param options - Request options
 * @throws {LiFiError} - Throws a LiFiError if request fails
 * @returns Quote for a token transfer
 */
export async function getQuote(
  client: SDKClient,
  params: QuoteRequestFromAmount,
  options?: RequestOptions
): Promise<LiFiStep>
export async function getQuote(
  client: SDKClient,
  params: QuoteRequestToAmount,
  options?: RequestOptions
): Promise<LiFiStep>
export async function getQuote(
  client: SDKClient,
  params: QuoteRequest,
  options?: RequestOptions
): Promise<LiFiStep> {
  const requiredParameters: Array<keyof QuoteRequest> = [
    'fromChain',
    'fromToken',
    'fromAddress',
    'toChain',
    'toToken',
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

  const isFromAmountRequest =
    'fromAmount' in params && params.fromAmount !== undefined
  const isToAmountRequest =
    'toAmount' in params && params.toAmount !== undefined

  if (!isFromAmountRequest && !isToAmountRequest) {
    throw new SDKError(
      new ValidationError(
        'Required parameter "fromAmount" or "toAmount" is missing.'
      )
    )
  }

  if (isFromAmountRequest && isToAmountRequest) {
    throw new SDKError(
      new ValidationError(
        'Cannot provide both "fromAmount" and "toAmount" parameters.'
      )
    )
  }

  // apply defaults without mutating caller params
  const queryParams: Record<string, unknown> = {
    ...params,
    integrator: params.integrator ?? client.config.integrator,
    order: params.order ?? client.config.routeOptions?.order,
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

  for (const key of Object.keys(queryParams)) {
    if (queryParams[key] === undefined || queryParams[key] === null) {
      delete queryParams[key]
    }
  }

  return await request<LiFiStep>(
    client.config,
    `${client.config.apiUrl}/${isFromAmountRequest ? 'quote' : 'quote/toAmount'}?${toQueryString(
      queryParams
    )}`,
    {
      signal: options?.signal,
    }
  )
}
