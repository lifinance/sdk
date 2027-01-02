import type { TransactionAnalyticsRequest } from '@lifi/types'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { ValidationError } from '../errors/errors.js'
import { SDKError } from '../errors/SDKError.js'
import * as request from '../utils/request.js'
import { client, setupTestServer } from './actions.unit.handlers.js'
import { getTransactionHistory } from './getTransactionHistory.js'

const mockedFetch = vi.spyOn(request, 'request')

describe('getTransactionHistory', () => {
  const server = setupTestServer()

  it('returns empty array in response', async () => {
    server.use(
      http.get(`${client.config.apiUrl}/analytics/transfers`, async () =>
        HttpResponse.json({})
      )
    )

    const walletAnalyticsRequest: TransactionAnalyticsRequest = {
      fromTimestamp: 1696326609361,
      toTimestamp: 1696326609362,
      wallet: '0x5520abcd',
    }

    const generatedURL =
      'https://li.quest/v1/analytics/transfers?integrator=lifi-sdk&wallet=0x5520abcd&fromTimestamp=1696326609361&toTimestamp=1696326609362'

    await expect(
      getTransactionHistory(client, walletAnalyticsRequest)
    ).resolves.toEqual({})

    expect((mockedFetch.mock.calls[0][1] as URL).href).toEqual(generatedURL)
    expect(mockedFetch).toHaveBeenCalledOnce()
  })

  it('throws an SDKError wrapping ValidationError when wallet is missing', async () => {
    await expect(
      getTransactionHistory(client, { wallet: '' })
    ).rejects.toThrowError(
      new SDKError(
        new ValidationError('Required parameter "wallet" is missing.')
      )
    )
  })

  it('includes fromTimestamp and toTimestamp when set to 0', async () => {
    let requestUrl: URL | undefined

    server.use(
      http.get(`${client.config.apiUrl}/analytics/transfers`, ({ request }) => {
        requestUrl = new URL(request.url)
        return HttpResponse.json({ transfers: [] })
      })
    )

    await getTransactionHistory(client, {
      wallet: '0x1234567890123456789012345678901234567890',
      fromTimestamp: 0,
      toTimestamp: 0,
    })

    expect(requestUrl?.searchParams.get('fromTimestamp')).toBe('0')
    expect(requestUrl?.searchParams.get('toTimestamp')).toBe('0')
  })

  it('omits fromTimestamp and toTimestamp when undefined', async () => {
    let requestUrl: URL | undefined

    server.use(
      http.get(`${client.config.apiUrl}/analytics/transfers`, ({ request }) => {
        requestUrl = new URL(request.url)
        return HttpResponse.json({ transfers: [] })
      })
    )

    await getTransactionHistory(client, {
      wallet: '0x1234567890123456789012345678901234567890',
    })

    expect(requestUrl?.searchParams.has('fromTimestamp')).toBe(false)
    expect(requestUrl?.searchParams.has('toTimestamp')).toBe(false)
  })
})
