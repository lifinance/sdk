import type { RequestOptions } from '@lifi/types'
import { BaseError } from '../errors/baseError.js'
import { ErrorName, LiFiErrorCode } from '../errors/constants.js'
import { HTTPError } from '../errors/httpError.js'
import { SDKError } from '../errors/SDKError.js'
import type { SDKClient } from '../types/core.js'
import type { ExtendedRequestInit } from '../types/request.js'
import { request } from '../utils/request.js'

type Hex = `0x${string}`

/** Direct BTC sell. Amounts are decimal integers in the respective chain's base units. */
export interface MaxySellRequest {
  fromAddress: string
  toChainId: number
  toAddress: Hex
  toTokenAddress: Hex
  fromAmount: string
  minToAmount: string
}

export type MaxySellPriceRequest = Pick<
  MaxySellRequest,
  'fromAmount' | 'toChainId' | 'toTokenAddress'
>
export interface MaxySellPrice {
  sats: string
  toAmount: string
  toAmountMin: string
  expiresAt: number
  sandbox: boolean
}

export interface MaxySellReference {
  transactionId: string
  intentHash: Hex
}

/** JSON encoding of the fixed-price v6 Intent; wide integers never pass through JS numbers. */
export interface MaxySellQuote extends MaxySellReference {
  fromAddress: string
  expiresAt: number
  terms: {
    chainId: number
    recipient: Hex
    asset: Hex
    minPayout: string
    sats: string
    scriptHash: Hex
  }
  intent: {
    side: number
    maker: Hex
    asset: Hex
    scriptHash: Hex
    satAmount: string
    designatedFiller: Hex
    pricingMode: number
    limitPrice: string
    startPrice: string
    endPrice: string
    decayStartTime: string
    decayEndTime: string
    slippageBps: number
    oracleDiscountBps: number
    bondBps: number
    requiredConfirmations: number
    settlementTimeoutBlocks: number
    deadline: string
    nonce: string
    oracleConfigHash: Hex
  }
}

export interface MaxySellOrder extends MaxySellReference {
  expiresAt: number
  status: 'PREPARED' | 'PLACING' | 'PLACED' | 'FAILED' | 'EXPIRED'
  orderId?: string
  lockBy?: number | null
  /** A ready response is a candidate deposit, not permission to pay. Verify the payout lock. */
  deposit:
    | null
    | {
        ready: false
        retryAfterSeconds?: number
        reason?: 'EXPIRED' | 'CLOSED'
      }
    | {
        ready: true
        address: string
        sats: string
        scriptPubKey: string
        intentHash: Hex
        expiresAt: number
      }
}

// HTTPError carries authenticated headers, request bodies and partner responses.
// Retain the error code and status, but never pass that object to app telemetry.
async function sellRequest<T>(
  client: SDKClient,
  path: string,
  options: ExtendedRequestInit
): Promise<T> {
  try {
    return await request<T>(
      client.config,
      `${client.config.apiUrl}/advanced/maxy/sell/${path}`,
      { ...options, redirect: 'error' }
    )
  } catch (error) {
    const status =
      error instanceof SDKError && error.cause instanceof HTTPError
        ? ` (HTTP ${error.cause.status})`
        : ''
    const message =
      path === 'submit'
        ? `Maxy order submission did not return a confirmation${status}. Read the same transactionId before retrying.`
        : `Maxy sell request failed${status}.`
    throw new SDKError(
      new BaseError(
        ErrorName.ServerError,
        error instanceof SDKError ? error.code : LiFiErrorCode.InternalError,
        message
      )
    )
  }
}

function reference({
  transactionId,
  intentHash,
}: MaxySellReference): MaxySellReference {
  if (
    !/^0x[0-9a-f]{64}$/.test(transactionId) ||
    !/^0x[0-9a-fA-F]{64}$/.test(intentHash)
  ) {
    throw new Error('Invalid Maxy sell reference.')
  }
  return { transactionId, intentHash }
}

/** Display-only BTC sell price. Never sends wallet addresses or prepares an order. */
export function getMaxySellPrice(
  client: SDKClient,
  { fromAmount, toChainId, toTokenAddress }: MaxySellPriceRequest,
  options?: RequestOptions
): Promise<MaxySellPrice> {
  return sellRequest(client, 'price', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromAmount, toChainId, toTokenAddress }),
    retries: 0,
    signal: options?.signal,
  })
}

/** Get a fresh, address-bound intent for the receiving EVM wallet. Does not place an order. */
export function prepareMaxySell(
  client: SDKClient,
  {
    fromAddress,
    toChainId,
    toAddress,
    toTokenAddress,
    fromAmount,
    minToAmount,
  }: MaxySellRequest,
  options?: RequestOptions
): Promise<MaxySellQuote> {
  return sellRequest(client, 'prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fromAddress,
      toChainId,
      toAddress,
      toTokenAddress,
      fromAmount,
      minToAmount,
    }),
    retries: 0,
    signal: options?.signal,
  })
}

function checkReference(
  view: MaxySellOrder,
  ref: MaxySellReference
): MaxySellOrder {
  const hash = ref.intentHash.toLowerCase()
  if (
    view.transactionId !== ref.transactionId ||
    view.intentHash?.toLowerCase() !== hash ||
    (view.orderId != null && view.orderId.toLowerCase() !== hash) ||
    (view.deposit?.ready &&
      (view.status !== 'PLACED' ||
        view.deposit.intentHash.toLowerCase() !== hash))
  ) {
    throw new Error(
      'Maxy response does not belong to the requested sell intent.'
    )
  }
  return view
}

/** Submit exactly one receiving-wallet signature. If the response is lost, read the same order. */
export async function submitMaxySell(
  client: SDKClient,
  ref: MaxySellReference,
  signature: Hex,
  options?: RequestOptions
): Promise<MaxySellOrder> {
  const expected = reference(ref)
  const view = await sellRequest<MaxySellOrder>(client, 'submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transactionId: expected.transactionId, signature }),
    retries: 0,
    signal: options?.signal,
  })
  return checkReference(view, expected)
}

/** Read-only recovery or deposit polling; never re-quotes or resubmits. */
export async function getMaxySellOrder(
  client: SDKClient,
  ref: MaxySellReference,
  options?: RequestOptions
): Promise<MaxySellOrder> {
  const expected = reference(ref)
  const view = await sellRequest<MaxySellOrder>(
    client,
    expected.transactionId,
    {
      signal: options?.signal,
    }
  )
  return checkReference(view, expected)
}
