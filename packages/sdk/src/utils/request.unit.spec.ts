import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { client, setupTestServer } from '../actions/actions.unit.handlers.js'
import { ValidationError } from '../errors/errors.js'
import type { HTTPError } from '../errors/httpError.js'
import { SDKError } from '../errors/SDKError.js'
import type { ExtendedRequestInit } from '../types/request.js'
import { version } from '../version.js'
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

  it('should not mutate caller options or headers', async () => {
    const url = `${client.config.apiUrl}/advanced/routes`
    server.use(http.post(url, () => HttpResponse.json({ ok: true })))

    const headers = Object.freeze({ 'x-custom': '1' })
    const options: ExtendedRequestInit = Object.freeze({
      method: 'POST',
      headers,
    })

    const response = await request<{ ok: boolean }>(client.config, url, options)
    expect(response).toEqual({ ok: true })
    expect(options.retries).toBeUndefined()
    expect(options.headers).toBe(headers)
  })

  it('should preserve Headers instance and tuple array headers', async () => {
    const url = `${client.config.apiUrl}/advanced/routes`
    let seenHeaders: Headers | undefined

    server.use(
      http.post(url, ({ request: req }) => {
        seenHeaders = req.headers
        return HttpResponse.json({ ok: true })
      })
    )

    await request(client.config, url, {
      method: 'POST',
      headers: new Headers({ 'x-from-headers': 'yes' }),
    })
    expect(seenHeaders?.get('x-from-headers')).toBe('yes')
    expect(seenHeaders?.get('x-lifi-integrator')).toBe(client.config.integrator)

    await request(client.config, url, {
      method: 'POST',
      headers: [
        ['Accept', 'application/json'],
        ['Accept', 'text/plain'],
        ['X-LiFi-Integrator', 'stale-integrator'],
      ],
    })
    expect(seenHeaders?.get('accept')).toBe('application/json, text/plain')
    expect(seenHeaders?.get('x-lifi-integrator')).toBe(client.config.integrator)
  })

  it('should let the SDK value replace a plain-object header in another case', async () => {
    const url = `${client.config.apiUrl}/advanced/routes`
    let seenHeaders: Headers | undefined
    server.use(
      http.post(url, ({ request: req }) => {
        seenHeaders = req.headers
        return HttpResponse.json({ ok: true })
      })
    )

    await request({ ...client.config, apiKey: 'sdk-apikey' }, url, {
      method: 'POST',
      headers: { 'X-LiFi-Api-Key': 'stale' },
    })

    expect(seenHeaders?.get('x-lifi-api-key')).toBe('sdk-apikey')
  })

  it('should pass normalized headers to requestInterceptor and send what it returns', async () => {
    const url = `${client.config.apiUrl}/advanced/routes`
    let seenHeaders: Headers | undefined
    server.use(
      http.post(url, ({ request: req }) => {
        seenHeaders = req.headers
        return HttpResponse.json({ ok: true })
      })
    )

    let interceptedHeaders: ExtendedRequestInit['headers']
    await request(
      {
        ...client.config,
        requestInterceptor: (init) => {
          interceptedHeaders = init.headers
          return {
            ...init,
            headers: { ...init.headers, 'x-intercepted': 'yes' },
          }
        },
      },
      url,
      { method: 'POST', headers: new Headers({ 'X-Custom': '1' }) }
    )

    expect(interceptedHeaders).toEqual({
      'x-custom': '1',
      'x-lifi-integrator': client.config.integrator,
      'x-lifi-sdk': version,
    })
    expect(seenHeaders?.get('x-custom')).toBe('1')
    expect(seenHeaders?.get('x-intercepted')).toBe('yes')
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
    it('should cancel the 500 retry delay immediately when the request signal aborts', async () => {
      const url = `${client.config.apiUrl}/advanced/routes`
      const controller = new AbortController()
      let attempts = 0

      server.use(
        http.post(url, async () => {
          attempts += 1
          setTimeout(
            () => controller.abort(new DOMException('Aborted', 'AbortError')),
            10
          )
          return HttpResponse.json({ message: 'server error' }, { status: 500 })
        })
      )

      const start = Date.now()
      await expect(
        request<{ message: string }>(client.config, url, {
          method: 'POST',
          retries: 1,
          signal: controller.signal,
        })
      ).rejects.toThrow()
      const elapsed = Date.now() - start

      expect(attempts).toBe(1)
      expect(elapsed).toBeLessThan(400)
    })
  })
})
