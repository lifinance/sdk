import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { client, setupTestServer } from '../actions/actions.unit.handlers.js'
import { ValidationError } from '../errors/errors.js'
import type { HTTPError } from '../errors/httpError.js'
import { SDKError } from '../errors/SDKError.js'
import type { ExtendedRequestInit } from '../types/request.js'
import { version } from '../version.js'
import { isAbortError } from './abort.js'
import { request } from './request.js'

describe('request new', () => {
  const server = setupTestServer()

  it('should be able to successfully make a fetch request', async () => {
    const url = `${client.config.apiUrl}/advanced/routes`

    const response = await request<{ message: string }>(client.config, url, {
      method: 'POST',
      retries: 0,
    })

    expect(response).toEqual({})
  })

  it('should remove the extended request init properties that fetch does not care about', async () => {
    const url = `${client.config.apiUrl}/advanced/routes`
    const successResponse = { message: 'it works' }

    server.use(
      http.post(url, async ({ request }) => {
        expect(request.headers.get('x-lifi-integrator')).toEqual('lifi-sdk')
        expect(request.headers.get('x-lifi-sdk')).toEqual(version)
        expect(request.headers.get('x-lifi-api-key')).toBeNull()
        expect(request.headers.get('x-lifi-userid')).toBeNull()
        expect(request.headers.get('x-lifi-widget')).toBeNull()

        return HttpResponse.json(successResponse, { status: 200 })
      })
    )

    const options: ExtendedRequestInit = {
      method: 'POST',
      retries: 0,
    }

    const response = await request<{ message: string }>(
      client.config,
      url,
      options
    )

    expect(response).toEqual(successResponse)
  })

  it('should update the headers information available from config', async () => {
    const url = `${client.config.apiUrl}/advanced/routes`
    const successResponse = { message: 'it works' }

    server.use(
      http.post(url, async ({ request }) => {
        expect(request.headers.get('x-lifi-api-key')).toEqual('mock-apikey')
        expect(request.headers.get('x-lifi-integrator')).toEqual('lifi-sdk')
        expect(request.headers.get('x-lifi-sdk')).toEqual(version)
        expect(request.headers.get('x-lifi-userid')).toEqual('user-id')
        expect(request.headers.get('x-lifi-widget')).toEqual(
          'mock-widget-version'
        )

        return HttpResponse.json(successResponse, { status: 200 })
      })
    )

    const options: ExtendedRequestInit = {
      method: 'POST',
      retries: 0,
      headers: {
        'x-lifi-api-key': 'mock-apikey',
        'x-lifi-userid': 'user-id',
        'x-lifi-widget': 'mock-widget-version',
      },
    }

    const response = await request<{ message: string }>(
      client.config,
      url,
      options
    )

    expect(response).toEqual(successResponse)
  })

  describe('when dealing with errors', () => {
    it('should throw an error if the Integrator property is missing from the config', async () => {
      const originalIntegrator = client.config.integrator
      client.config.integrator = ''

      const url = `${client.config.apiUrl}/advanced/routes`

      await expect(
        request<{ message: string }>(client.config, url, {
          method: 'POST',
          retries: 0,
        })
      ).rejects.toThrowError(
        new SDKError(
          new ValidationError(
            'You need to provide the Integrator property. Please see documentation https://docs.li.fi/integrate-li.fi-js-sdk/set-up-the-sdk'
          )
        )
      )

      client.config.integrator = originalIntegrator
    })
    it('should throw a error with when the request fails', async () => {
      expect.assertions(2)

      const url = `${client.config.apiUrl}/advanced/routes`
      const errorResponse = { message: 'something went wrong on the server' }

      server.use(
        http.post(url, async () => {
          return HttpResponse.json(errorResponse, { status: 400 })
        })
      )

      try {
        await request<{ message: string }>(client.config, url, {
          method: 'POST',
          retries: 0,
        })
      } catch (e) {
        expect((e as SDKError).name).toEqual('SDKError')
        expect(((e as SDKError).cause as HTTPError).status).toEqual(400)
      }
    })
    it('should throw a error and attempt retries when the request fails with a 500', async () => {
      expect.assertions(2)

      const url = `${client.config.apiUrl}/advanced/routes`
      const errorResponse = { message: 'something went wrong on the server' }

      server.use(
        http.post(url, async () => {
          return HttpResponse.json(errorResponse, { status: 500 })
        })
      )

      try {
        await request<{ message: string }>(client.config, url, {
          method: 'POST',
          retries: 0,
        })
      } catch (e) {
        expect((e as SDKError).name).toEqual('SDKError')
        expect(((e as SDKError).cause as HTTPError).status).toEqual(500)
      }
    })

    it('should retry transient 429 and 502 responses on GET and wait for Retry-After', async () => {
      const url = `${client.config.apiUrl}/chains`
      const timestamps: number[] = []

      server.use(
        http.get(url, () => {
          timestamps.push(Date.now())
          if (timestamps.length === 1) {
            return HttpResponse.json(
              { message: 'rate limited' },
              { status: 429, headers: { 'Retry-After': '0.05' } }
            )
          }
          if (timestamps.length === 2) {
            return HttpResponse.json(
              { message: 'bad gateway' },
              { status: 502, headers: { 'Retry-After': '0' } }
            )
          }
          return HttpResponse.json({ ok: true })
        })
      )

      const res = await request<{ ok: boolean }>(client.config, url, {
        retries: 2,
      })
      expect(res).toEqual({ ok: true })
      expect(timestamps).toHaveLength(3)
      expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(40)
    })

    it('should not replay non-idempotent POST requests on 504 gateway timeout', async () => {
      const url = `${client.config.apiUrl}/advanced/routes`
      let calls = 0

      server.use(
        http.post(url, () => {
          calls++
          return HttpResponse.json(
            { message: 'gateway timeout' },
            { status: 504 }
          )
        })
      )

      await expect(
        request(client.config, url, { method: 'POST', retries: 2 })
      ).rejects.toBeInstanceOf(SDKError)
      expect(calls).toBe(1)
    })

    it('should not retry early when Retry-After exceeds the max retry delay', async () => {
      const url = `${client.config.apiUrl}/chains`
      let calls = 0

      server.use(
        http.get(url, () => {
          calls++
          return HttpResponse.json(
            { message: 'rate limited' },
            { status: 429, headers: { 'Retry-After': '120' } }
          )
        })
      )

      await expect(
        request(client.config, url, { retries: 2 })
      ).rejects.toBeInstanceOf(SDKError)
      expect(calls).toBe(1)
    })

    it('should cancel retry backoff immediately when aborted and preserve isAbortError', async () => {
      const url = `${client.config.apiUrl}/chains`
      let calls = 0
      const controller = new AbortController()

      server.use(
        http.get(url, () => {
          calls++
          setTimeout(() => controller.abort(), 10)
          return HttpResponse.json(
            { message: 'service unavailable' },
            { status: 503, headers: { 'Retry-After': '10' } }
          )
        })
      )

      const startedAt = Date.now()
      try {
        await request(client.config, url, {
          retries: 2,
          signal: controller.signal,
        })
        expect.unreachable('should have rejected on abort')
      } catch (error) {
        expect(error).toBeInstanceOf(SDKError)
        expect(isAbortError(error)).toBe(true)
        expect(calls).toBe(1)
        expect(Date.now() - startedAt).toBeLessThan(1000)
      }
    })

    it('should handle cyclic error.cause chains in isAbortError without overflowing', () => {
      const cyclic: { name: string; cause?: unknown } = { name: 'Error' }
      cyclic.cause = cyclic
      expect(isAbortError(cyclic)).toBe(false)
    })
  })
})
