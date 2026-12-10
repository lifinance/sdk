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

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504])
const BASE_RETRY_DELAY_MS = 500
const MAX_RETRY_DELAY_MS = 30_000

const getRetryDelayMs = (error: HTTPError, attempt: number): number => {
  const retryAfter = error.response?.headers?.get('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (!Number.isNaN(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS)
    }
    const dateMs = Date.parse(retryAfter)
    if (!Number.isNaN(dateMs)) {
      return Math.min(Math.max(0, dateMs - Date.now()), MAX_RETRY_DELAY_MS)
    }
  }
  return Math.min(BASE_RETRY_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS)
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
): Promise<T> => requestWithAttempt<T>(config, url, options, 0)

const requestWithAttempt = async <T = Response>(
  config: SDKBaseConfig,
  url: RequestInfo | URL,
  options: ExtendedRequestInit,
  attempt: number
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

  options.retries = options.retries ?? requestSettings.retries

  try {
    if (apiKey) {
      options.headers = {
        ...options.headers,
        'x-lifi-api-key': apiKey,
      }
    }

    if (userId) {
      options.headers = {
        ...options.headers,
        'x-lifi-userid': userId,
      }
    }

    if (widgetVersion) {
      options.headers = {
        ...options.headers,
        'x-lifi-widget': widgetVersion,
      }
    }

    if (version) {
      options.headers = {
        ...options.headers,
        'x-lifi-sdk': version,
      }
    }

    // integrator is mandatory during SDK initialization
    options.headers = {
      ...options.headers,
      'x-lifi-integrator': integrator,
    }

    if (requestInterceptor) {
      options = await requestInterceptor(options)
    }

    const response: Response = await fetch(
      url,
      stripExtendRequestInitProperties(options)
    )

    if (!response.ok) {
      throw new HTTPError(response, url, options)
    }

    return await response.json()
  } catch (error) {
    const retries = options.retries ?? 0
    if (
      retries > 0 &&
      !options.signal?.aborted &&
      error instanceof HTTPError &&
      RETRYABLE_STATUS_CODES.has(error.status)
    ) {
      try {
        await sleep(getRetryDelayMs(error, attempt), {
          signal: options.signal ?? undefined,
        })
      } catch (abortError) {
        throw new SDKError(abortError as HTTPError)
      }
      return requestWithAttempt<T>(
        config,
        url,
        { ...options, retries: retries - 1 },
        attempt + 1
      )
    }

    await (error as HTTPError).buildAdditionalDetails?.()

    throw new SDKError(error as HTTPError)
  }
}
