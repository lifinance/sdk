import { ValidationError } from '../errors/errors.js'
import { HTTPError } from '../errors/httpError.js'
import { SDKError } from '../errors/SDKError.js'
import type { SDKBaseConfig } from '../types/core.js'
import type { ExtendedRequestInit } from '../types/request.js'
import { version } from '../version.js'
import { sleep } from './sleep.js'

export const requestSettings = {
  retries: 1,
}

const stripExtendRequestInitProperties = ({
  retries,
  ...rest
}: ExtendedRequestInit): RequestInit => ({
  ...rest,
})

const normalizeHeaders = (headers?: HeadersInit): Record<string, string> => {
  if (!headers) {
    return {}
  }
  if (headers instanceof Headers) {
    return Object.fromEntries(headers.entries())
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers)
  }
  return { ...headers }
}

export const request = async <T = Response>(
  config: SDKBaseConfig,
  url: RequestInfo | URL,
  options: ExtendedRequestInit = {
    retries: requestSettings.retries,
  }
): Promise<T> => {
  const { userId, integrator, widgetVersion, apiKey, requestInterceptor } =
    config

  if (!integrator) {
    throw new SDKError(
      new ValidationError(
        'You need to provide the Integrator property. Please see documentation https://docs.li.fi/integrate-li.fi-js-sdk/set-up-the-sdk'
      )
    )
  }

  let requestOptions: ExtendedRequestInit = {
    ...options,
    retries: options.retries ?? requestSettings.retries,
  }

  try {
    const headers = normalizeHeaders(requestOptions.headers)

    if (apiKey) {
      headers['x-lifi-api-key'] = apiKey
    }

    if (userId) {
      headers['x-lifi-userid'] = userId
    }

    if (widgetVersion) {
      headers['x-lifi-widget'] = widgetVersion
    }

    if (version) {
      headers['x-lifi-sdk'] = version
    }

    // integrator is mandatory during SDK initialization
    headers['x-lifi-integrator'] = integrator

    requestOptions = {
      ...requestOptions,
      headers,
    }

    if (requestInterceptor) {
      requestOptions = await requestInterceptor(requestOptions)
    }

    const response: Response = await fetch(
      url,
      stripExtendRequestInitProperties(requestOptions)
    )

    if (!response.ok) {
      throw new HTTPError(response, url, requestOptions)
    }

    return await response.json()
  } catch (error) {
    const retries = requestOptions.retries ?? 0
    if (retries > 0 && (error as HTTPError).status === 500) {
      await sleep(500)
      return request<T>(config, url, {
        ...requestOptions,
        retries: retries - 1,
      })
    }

    await (error as HTTPError).buildAdditionalDetails?.()

    throw new SDKError(error as HTTPError)
  }
}
