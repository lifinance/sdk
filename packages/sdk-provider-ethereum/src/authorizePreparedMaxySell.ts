import type { MaxySellQuote, MaxySellRequest } from '@lifi/sdk'
import { type Client, isAddressEqual } from 'viem'
import {
  type AuthorizedMaxySell,
  authorizeMaxySell,
} from './authorizeMaxySell.js'

function uint(value: string): bigint {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,77})$/.test(value)) {
    throw new Error('Invalid base-unit integer in Maxy sell quote.')
  }
  return BigInt(value)
}

/** Authorize the server-prepared intent against the original request, not the echoed quote terms.
 * Nothing is submitted or broadcast. Keep the returned authorization for the Bitcoin wallet.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
export function authorizePreparedMaxySell({
  quote,
  requested,
  publicClient,
  walletClient,
}: {
  quote: MaxySellQuote
  requested: MaxySellRequest
  publicClient: Client
  walletClient: Client
}): Promise<AuthorizedMaxySell> {
  const { intent, terms } = quote
  const minPayout = uint(requested.minToAmount)
  const sats = uint(requested.fromAmount)
  if (
    minPayout === 0n ||
    sats === 0n ||
    !/^0x[0-9a-f]{64}$/.test(quote.transactionId) ||
    quote.fromAddress !== requested.fromAddress ||
    terms.chainId !== requested.toChainId ||
    !isAddressEqual(terms.recipient, requested.toAddress) ||
    !isAddressEqual(terms.asset, requested.toTokenAddress) ||
    uint(terms.sats) !== sats ||
    uint(terms.minPayout) < minPayout
  ) {
    throw new Error(
      'Prepared Maxy sell quote differs from the requested wallets or amounts.'
    )
  }
  return authorizeMaxySell({
    walletClient,
    publicClient,
    payerAddress: requested.fromAddress,
    preparedQuote: { intentHash: quote.intentHash, expiresAt: quote.expiresAt },
    terms: {
      chainId: requested.toChainId,
      recipient: requested.toAddress,
      asset: requested.toTokenAddress,
      minPayout: uint(terms.minPayout),
      sats,
      scriptHash: terms.scriptHash,
    },
    intent: {
      ...intent,
      satAmount: uint(intent.satAmount),
      limitPrice: uint(intent.limitPrice),
      startPrice: uint(intent.startPrice),
      endPrice: uint(intent.endPrice),
      decayStartTime: uint(intent.decayStartTime),
      decayEndTime: uint(intent.decayEndTime),
      deadline: uint(intent.deadline),
      nonce: uint(intent.nonce),
    },
  })
}
