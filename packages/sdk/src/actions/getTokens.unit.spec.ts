import { ChainId } from '@lifi/types'
import { delay, http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { createClient } from '../client/createClient.js'
import { HTTPError } from '../errors/httpError.js'
import { SDKError } from '../errors/SDKError.js'
import { client, setupTestServer } from './actions.unit.handlers.js'
import { getTokens } from './getTokens.js'

describe('getTokens', () => {
  const server = setupTestServer()

  it('return the tokens', async () => {
    const result = await getTokens(client, {
      chains: [ChainId.ETH, ChainId.POL],
    })
    expect(result).toBeDefined()
    expect(result.tokens[ChainId.ETH]).toBeDefined()
  })

  it('does not mutate frozen caller params', async () => {
    const params = Object.freeze({
      chains: [ChainId.ETH],
      chainTypes: undefined,
    })

    await getTokens(client, params)

    expect('chainTypes' in params).toBe(true)
  })

  // Requests are deduplicated while in flight. Two clients on different API
  // bases can ask the same query at once, and the bases can answer with
  // different token sets, so each client must get its own response.
  it('keeps concurrent requests to different API bases apart', async () => {
    const baseA = createClient({
      integrator: 'lifi-sdk',
      apiUrl: 'https://base-a.example/v1',
    })
    const baseB = createClient({
      integrator: 'lifi-sdk',
      apiUrl: 'https://base-b.example/v1',
    })
    server.use(
      http.get('https://base-a.example/v1/tokens', () =>
        HttpResponse.json({ tokens: { [ChainId.ETH]: [{ symbol: 'A' }] } })
      ),
      http.get('https://base-b.example/v1/tokens', () =>
        HttpResponse.json({ tokens: { [ChainId.ETH]: [{ symbol: 'B' }] } })
      )
    )

    const [fromA, fromB] = await Promise.all([
      getTokens(baseA, { chains: [ChainId.ETH] }),
      getTokens(baseB, { chains: [ChainId.ETH] }),
    ])

    expect(fromA.tokens[ChainId.ETH]?.[0]?.symbol).toBe('A')
    expect(fromB.tokens[ChainId.ETH]?.[0]?.symbol).toBe('B')
  })

  // A signal belongs to the caller that passed it. Callers that share an
  // in-flight request must not fail because another one aborted.
  it('lets a caller finish when another caller of the same request aborts', async () => {
    const base = createClient({
      integrator: 'lifi-sdk',
      apiUrl: 'https://abort.example/v1',
    })
    let requests = 0
    server.use(
      http.get('https://abort.example/v1/tokens', async () => {
        requests++
        await delay(50)
        return HttpResponse.json({
          tokens: { [ChainId.ETH]: [{ symbol: 'ETH' }] },
        })
      })
    )
    const leaving = new AbortController()

    const left = getTokens(
      base,
      { chains: [ChainId.ETH] },
      { signal: leaving.signal }
    )
    const stayed = getTokens(
      base,
      { chains: [ChainId.ETH] },
      { signal: new AbortController().signal }
    )
    leaving.abort()

    const error = await left.catch((error: unknown) => error)
    expect(error).toBeInstanceOf(SDKError)
    expect((error as SDKError).cause).toBe(leaving.signal.reason)
    await expect(stayed).resolves.toMatchObject({
      tokens: { [ChainId.ETH]: [{ symbol: 'ETH' }] },
    })
    expect(requests).toBe(1)
  })

  it('aborts the request once every caller has left', async () => {
    const base = createClient({
      integrator: 'lifi-sdk',
      apiUrl: 'https://abort-all.example/v1',
    })
    let requestAborted = false
    let reached!: () => void
    const handlerReached = new Promise<void>((resolve) => {
      reached = resolve
    })
    server.use(
      http.get('https://abort-all.example/v1/tokens', async ({ request }) => {
        request.signal.addEventListener('abort', () => {
          requestAborted = true
        })
        reached()
        await delay(50)
        return HttpResponse.json({ tokens: {} })
      })
    )
    const leaving = new AbortController()

    const left = getTokens(
      base,
      { chains: [ChainId.ETH] },
      { signal: leaving.signal }
    )
    // Abort only once the server has the request, so the test cannot race it.
    await handlerReached
    leaving.abort()

    await expect(left).rejects.toBeInstanceOf(SDKError)
    await vi.waitFor(() => expect(requestAborted).toBe(true))
  })

  // Older runtimes and polyfills can abort a signal without a `reason`.
  it('rejects with an SDKError when an abort has no reason', async () => {
    const controller = new AbortController()
    controller.abort()
    Object.defineProperty(controller.signal, 'reason', { value: undefined })

    await expect(
      getTokens(
        client,
        { chains: [ChainId.ETH] },
        { signal: controller.signal }
      )
    ).rejects.toBeInstanceOf(SDKError)
  })

  // The shared request already rejects with an SDKError; it must not be wrapped twice.
  it('gives every caller of a failed request the same SDKError', async () => {
    const base = createClient({
      integrator: 'lifi-sdk',
      apiUrl: 'https://not-found.example/v1',
    })
    server.use(
      http.get('https://not-found.example/v1/tokens', async () => {
        await delay(20)
        return HttpResponse.json({ message: 'not found' }, { status: 404 })
      })
    )

    const [withSignal, withoutSignal] = await Promise.allSettled([
      getTokens(
        base,
        { chains: [ChainId.ETH] },
        { signal: new AbortController().signal }
      ),
      getTokens(base, { chains: [ChainId.ETH] }),
    ])

    for (const result of [withSignal, withoutSignal]) {
      expect(result.status).toBe('rejected')
      const error = (result as PromiseRejectedResult).reason
      expect(error).toBeInstanceOf(SDKError)
      expect(error.cause).toBeInstanceOf(HTTPError)
      expect(error.cause.status).toBe(404)
    }
    expect((withSignal as PromiseRejectedResult).reason).toBe(
      (withoutSignal as PromiseRejectedResult).reason
    )
  })
})
