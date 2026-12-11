import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { createClient } from '../client/createClient.js'
import { LiFiErrorCode } from '../errors/constants.js'
import { SDKError } from '../errors/SDKError.js'
import { client, setupTestServer } from './actions.unit.handlers.js'
import {
  getMaxySellOrder,
  getMaxySellPrice,
  MaxySellRequestError,
  prepareMaxySell,
  submitMaxySell,
} from './maxySell.js'

const server = setupTestServer()
const base = `${client.config.apiUrl}/advanced/maxy/sell`
const intentHash = `0x${'bc'.repeat(32)}` as const
const ref = { transactionId: `0x${'ab'.repeat(32)}`, intentHash }
const signature = `0x${'12'.repeat(65)}` as const
const placed = {
  ...ref,
  status: 'PLACED',
  orderId: intentHash,
  deposit: null,
  expiresAt: 1800000000,
}

it('keeps both wallet addresses out of display-only pricing even when passed a full sell request', async () => {
  const pair = {
    fromAmount: '100000',
    toChainId: 8453,
    toTokenAddress: `0x${'11'.repeat(20)}` as const,
  }
  const full = {
    ...pair,
    fromAddress: 'private-payer',
    toAddress: 'private-recipient',
  }
  const price = {
    sats: pair.fromAmount,
    toAmount: '9000',
    toAmountMin: '8900',
    expiresAt: 1800000000,
    sandbox: false,
  }
  let received: unknown
  server.use(
    http.post(`${base}/price`, async ({ request }) => {
      received = await request.json()
      return HttpResponse.json(price)
    })
  )
  await expect(getMaxySellPrice(client, full)).resolves.toEqual(price)
  expect(received).toEqual(pair)
})

it('keeps extra caller fields out of the unsigned preparation request', async () => {
  const terms = {
    fromAmount: '100000',
    fromAddress: 'btc-payer',
    minToAmount: '8900',
    toChainId: 8453,
    toAddress: `0x${'22'.repeat(20)}` as const,
    toTokenAddress: `0x${'11'.repeat(20)}` as const,
  }
  const input = { ...terms, signature, walletMetadata: 'private' }
  let received: unknown
  server.use(
    http.post(`${base}/prepare`, async ({ request }) => {
      received = await request.json()
      return HttpResponse.json({})
    })
  )
  await prepareMaxySell(client, input)
  expect(received).toEqual(terms)
})

it('does not attach API credentials or echoed wallet data to read errors', async () => {
  const apiKey = 'test-secret-do-not-log'
  const privateData = 'private-wallet-data'
  const authenticated = createClient({
    integrator: 'test',
    apiKey,
    apiUrl: client.config.apiUrl,
  })
  server.use(
    http.get(`${base}/${ref.transactionId}`, () =>
      HttpResponse.json({ message: privateData }, { status: 403 })
    )
  )
  const error = await getMaxySellOrder(authenticated, ref).catch(
    (e: Error) => e
  )
  expect(String(error)).toContain('HTTP 403')
  expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain(privateData)
  expect(JSON.stringify(error)).not.toContain(apiKey)
})

it('sends only the signature and the stored quote reference; recovers without posting again', async () => {
  const posted: unknown[] = []
  server.use(
    http.post(`${base}/submit`, async ({ request }) => {
      posted.push(await request.json())
      return HttpResponse.json(placed)
    }),
    http.get(`${base}/${ref.transactionId}`, () => HttpResponse.json(placed))
  )
  await expect(
    submitMaxySell(client, { ...placed }, signature)
  ).resolves.toEqual(placed)
  await expect(getMaxySellOrder(client, ref)).resolves.toEqual(placed)
  expect(posted).toEqual([{ transactionId: ref.transactionId, signature }])
})

it('does not retry or expose signed request data after an ambiguous failure', async () => {
  let calls = 0
  server.use(
    http.post(`${base}/submit`, () => {
      calls++
      return HttpResponse.json({ message: signature }, { status: 500 })
    })
  )
  const error = await submitMaxySell(client, ref, signature).catch(
    (e: Error) => e
  )
  expect(error).toBeInstanceOf(Error)
  expect(String(error)).toContain('HTTP 500')
  expect(JSON.stringify(error)).not.toContain(signature)
  expect(calls).toBe(1)
})

it('refuses another order’s deposit even if the status reference matches', async () => {
  server.use(
    http.get(`${base}/${ref.transactionId}`, () =>
      HttpResponse.json({
        ...placed,
        deposit: { ready: true, intentHash: ref.transactionId },
      })
    )
  )
  await expect(getMaxySellOrder(client, ref)).rejects.toThrow('does not belong')
})

it('keeps HTTP status and backend code, maps 409 away from slippage, drops the body', async () => {
  const privateData = 'private-order-data'
  server.use(
    http.post(`${base}/submit`, () =>
      HttpResponse.json({ code: 1011, message: privateData }, { status: 409 })
    )
  )
  const error: SDKError = await submitMaxySell(client, ref, signature).then(
    () => expect.unreachable(),
    (e: SDKError) => e
  )
  expect(error).toBeInstanceOf(SDKError)
  expect(error.cause).toBeInstanceOf(MaxySellRequestError)
  const cause = error.cause as MaxySellRequestError
  expect(cause.status).toBe(409)
  expect(cause.backendCode).toBe(1011)
  expect(error.code).not.toBe(LiFiErrorCode.SlippageError)
  expect(cause.name).not.toBe('SlippageError')
  expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain(privateData)
})

it('rethrows caller aborts as AbortError instead of a server error', async () => {
  server.use(
    http.get(`${base}/${ref.transactionId}`, async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_000))
      return HttpResponse.json({})
    })
  )
  const controller = new AbortController()
  const pending = getMaxySellOrder(client, ref, { signal: controller.signal })
  controller.abort()
  const error: Error = await pending.then(
    () => expect.unreachable(),
    (e: Error) => e
  )
  expect(error.name).toBe('AbortError')
  expect(error).not.toBeInstanceOf(SDKError)
})
