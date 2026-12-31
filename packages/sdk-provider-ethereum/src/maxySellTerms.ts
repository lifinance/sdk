import type { Address, Hex } from 'viem'

/** Blocks the payer must still have when paying (same as backend `MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS`). */
export const MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS = 6

/**
 * Extra Bitcoin blocks required at signing time, on top of the payment-time
 * margin, so Bitcoin blocks mined between the settler commit and the payment
 * (e.g. while waiting for `finalized` on the destination chain, ~15-20 min) do
 * not make the order unpayable. With the backend bounds (requiredConfirmations
 * <= 6, settlementTimeoutBlocks <= 144) the strictest signing minimum is 18.
 */
export const MIN_PRE_PAYMENT_SLACK_BLOCKS = 6

/**
 * Longest accepted lifetime of a prepared quote (`expiresAt - now`). Must match
 * the backend `MAX_QUOTE_TTL_SECONDS` (60 s upstream firm quote + 30 s skew).
 */
export const MAX_QUOTE_TTL_SECONDS: number = 60 + 30

/** Direct sell deployments published at https://openapi.maxy.co/v1/config. Never use a quote-provided contract. */
export const MAXY_SETTLERS: Readonly<Partial<Record<number, Address>>> =
  Object.freeze({
    56: '0xB0d873bF53b09A32139E45d225d16985227cA1Af',
    4663: '0x9e8d10Cae507ed849B140F0bC3C54e6b01067053',
    8453: '0xeC5a05b28dd848F628e19CB26Df32f053e64ab86',
    42161: '0x9e8d10Cae507ed849B140F0bC3C54e6b01067053',
    43114: '0xB0d873bF53b09A32139E45d225d16985227cA1Af',
  })

/**
 * User-approved terms: payout in destination base units; scriptHash is keccak256 of the BTC deposit script.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
export type MaxySellTerms = Readonly<{
  chainId: number
  recipient: Address
  asset: Address
  minPayout: bigint
  sats: bigint
  scriptHash: Hex
}>
