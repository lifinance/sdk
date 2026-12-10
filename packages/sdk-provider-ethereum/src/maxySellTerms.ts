import type { Address, Hex } from 'viem'

export const MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS = 6

/** Direct sell deployments published at https://openapi.maxy.co/v1/config. Never use a quote-provided contract. */
export const MAXY_SETTLERS: Readonly<Partial<Record<number, Address>>> =
  Object.freeze({
    56: '0xB0d873bF53b09A32139E45d225d16985227cA1Af',
    4663: '0x9e8d10Cae507ed849B140F0bC3C54e6b01067053',
    8453: '0xeC5a05b28dd848F628e19CB26Df32f053e64ab86',
    42161: '0x9e8d10Cae507ed849B140F0bC3C54e6b01067053',
    43114: '0xB0d873bF53b09A32139E45d225d16985227cA1Af',
  })

/** User-approved terms: payout in destination base units; scriptHash is keccak256 of the BTC deposit script. */
export type MaxySellTerms = Readonly<{
  chainId: number
  recipient: Address
  asset: Address
  minPayout: bigint
  sats: bigint
  scriptHash: Hex
}>
