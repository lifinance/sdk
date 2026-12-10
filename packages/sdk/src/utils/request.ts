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

const IDEMPOTENT_METHODS: Record<string, true> = {
  GET: true,
  HEAD: true,
  OPTIONS: true,
}
const ALWAYS_RETRYABLE_STATUS_CODES: Record<number, true> = {
  429: true,
  500: true,
}
const IDEMPOTENT_RETRYABLE_STATUS_CODES: Record<number, true> = {
  502: true,
  503: true,
  504: true,
}
const BASE_RETRY_DELAY_MS = 500
const MAX_RETRY_DELAY_MS = 30_000

const canRetryHttpError = (
  url: RequestInfo | URL,
  options: ExtendedRequestInit,
  error: HTTPError
): boolean => {
  if (url instanceof Request && url.bodyUsed) {
    return false
  }
  if (ALWAYS_RETRYABLE_STATUS_CODES[error.status]) {
    return true
  }
  if (!IDEMPOTENT_RETRYABLE_STATUS_CODES[error.status]) {
    return false
  }
  const method = (
    options.method ?? (url instanceof Request ? url.method : 'GET')
  ).toUpperCase()
  return Boolean(IDEMPOTENT_METHODS[method])
}

const getRetryDelayMs = (
  error: HTTPError,
  attempt: number
): number | undefined => {
  const retryAfter = error.response?.headers?.get('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (!Number.isNaN(seconds) && seconds >= 0) {
      const delayMs = seconds * 1000
      return delayMs <= MAX_RETRY_DELAY_MS ? delayMs : undefined
    }
    const dateMs = Date.parse(retryAfter)
    if (!Number.isNaN(dateMs)) {
      const delayMs = Math.max(0, dateMs - Date.now())
      return delayMs <= MAX_RETRY_DELAY_MS ? delayMs : undefined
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
      canRetryHttpError(url, options, error)
    ) {
      const delayMs = getRetryDelayMs(error, attempt)
      if (delayMs !== undefined) {
        try {
          await sleep(delayMs, {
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
    }

    await (error as HTTPError).buildAdditionalDetails?.()

    throw new SDKError(error as HTTPError)
  }
}
