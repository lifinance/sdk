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
    const headers = new Headers(requestOptions.headers)

    if (apiKey) {
      headers.set('x-lifi-api-key', apiKey)
    }

    if (userId) {
      headers.set('x-lifi-userid', userId)
    }

    if (widgetVersion) {
      headers.set('x-lifi-widget', widgetVersion)
    }

    if (version) {
      headers.set('x-lifi-sdk', version)
    }

    // integrator is mandatory during SDK initialization
    headers.set('x-lifi-integrator', integrator)

    requestOptions = {
      ...requestOptions,
      headers: Object.fromEntries(headers.entries()),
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
      await sleep(500, { signal: requestOptions.signal ?? undefined })
      return request<T>(config, url, {
        ...requestOptions,
        retries: retries - 1,
      })
    }

    await (error as HTTPError).buildAdditionalDetails?.()

    throw new SDKError(error as HTTPError)
  }
}
