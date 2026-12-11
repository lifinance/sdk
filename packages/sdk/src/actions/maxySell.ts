import type { RequestOptions } from '@lifi/types'
import { BaseError } from '../errors/baseError.js'
import { ErrorName, LiFiErrorCode } from '../errors/constants.js'
import { HTTPError } from '../errors/httpError.js'
import { SDKError } from '../errors/SDKError.js'
import type { SDKClient } from '../types/core.js'
import type { ExtendedRequestInit } from '../types/request.js'
import { request } from '../utils/request.js'

type Hex = `0x${string}`

/**
 * Direct BTC sell. Amounts are decimal integers in the respective chain's base units.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
export interface MaxySellRequest {
  fromAddress: string
  toChainId: number
  toAddress: Hex
  toTokenAddress: Hex
  fromAmount: string
  minToAmount: string
}

/** @experimental */
export type MaxySellPriceRequest = Pick<
  MaxySellRequest,
  'fromAmount' | 'toChainId' | 'toTokenAddress'
>
/** @experimental */
export interface MaxySellPrice {
  sats: string
  toAmount: string
  toAmountMin: string
  expiresAt: number
  sandbox: boolean
}

/** @experimental */
export interface MaxySellReference {
  transactionId: string
  intentHash: Hex
}

/**
 * JSON encoding of the fixed-price v6 Intent; wide integers never pass through JS numbers.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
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

/** @experimental */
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

/**
 * A failed Maxy sell API call. Carries only the HTTP status and the backend
 * error code so callers can branch (e.g. quote expired vs. already submitted);
 * never the request/response body, headers or URL.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
export class MaxySellRequestError extends BaseError {
  /** HTTP status, absent if no response was received. */
  readonly status?: number
  /** Numeric `code` from the backend error body, if present. */
  readonly backendCode?: number

  constructor(
    code: number,
    message: string,
    status?: number,
    backendCode?: number
  ) {
    super(
      status === undefined ? ErrorName.ServerError : ErrorName.HTTPError,
      code,
      message
    )
    this.status = status
    this.backendCode = backendCode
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
    const cause = error instanceof SDKError ? error.cause : error
    // Preserve caller cancellation as-is; an AbortError carries no request data.
    if (cause instanceof Error && cause.name === 'AbortError') {
      throw cause
    }
    const http = cause instanceof HTTPError ? cause : undefined
    const status = http?.status
    const rawCode = http?.responseBody?.code
    const backendCode = Number.isSafeInteger(rawCode) ? rawCode : undefined
    const suffix = status === undefined ? '' : ` (HTTP ${status})`
    const message =
      path === 'submit'
        ? `Maxy order submission did not return a confirmation${suffix}. Read the same transactionId before retrying.`
        : `Maxy sell request failed${suffix}.`
    // A 409 is an order-state conflict here, not route slippage.
    const code =
      status === 409
        ? LiFiErrorCode.ValidationError
        : error instanceof SDKError
          ? error.code
          : LiFiErrorCode.InternalError
    throw new SDKError(
      new MaxySellRequestError(code, message, status, backendCode)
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

/**
 * Display-only BTC sell price. Never sends wallet addresses or prepares an order.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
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

/**
 * Get a fresh, address-bound intent for the receiving EVM wallet. Does not place an order.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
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

/**
 * Submit exactly one receiving-wallet signature. If the response is lost, read the same order.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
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

/**
 * Read-only recovery or deposit polling; never re-quotes or resubmits.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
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
