import { bech32 } from 'bech32'
import { concat, type Hex, keccak256, stringToHex, toHex } from 'viem'
import {
  type MaxySellIntent,
  signMaxySellIntent,
  type SignMaxySellIntentParams,
} from './signMaxySellIntent.js'
import { verifyMaxySellLock } from './verifyMaxySellLock.js'

/** maxy-labs payer binding: nonce >> 128 == first 16 bytes of keccak256(tag || payer scriptPubKey). */
const MAXY_PAYER_TAG = 'MAXY_BTC_PAYER_V1'

/** @experimental */
export interface AuthorizedMaxySell {
  readonly intentHash: Hex
  readonly signature: Hex
  readonly sats: bigint
  readonly payerAddress: string
  verifyPayoutLock(
    depositScript: Uint8Array,
    bitcoinHeight: number
  ): Promise<void>
}

function p2wpkhScript(payerAddress: string): Uint8Array {
  const payer =
    typeof payerAddress === 'string' &&
    payerAddress === payerAddress.toLowerCase()
      ? bech32.decodeUnsafe(payerAddress)
      : null
  const program =
    payer?.prefix === 'bc' && payer.words[0] === 0
      ? bech32.fromWordsUnsafe(payer.words.slice(1))
      : undefined
  if (!program || program.length !== 20) {
    throw new Error('A mainnet P2WPKH funding wallet is required.')
  }
  return Uint8Array.of(0x00, 0x14, ...program)
}

function isSegwitV0Script(script: Uint8Array): boolean {
  return (
    script instanceof Uint8Array &&
    script[0] === 0x00 &&
    ((script.length === 22 && script[1] === 0x14) ||
      (script.length === 34 && script[1] === 0x20))
  )
}

/** First wallet: authorize a direct sell. Submit the returned signature and original order
 * through the integrator's backend; never put the Maxy server key in the SDK. Pass this
 * authorization (not a partner response) to signMaxySellPayment once the solver commits.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
export async function authorizeMaxySell({
  payerAddress,
  terms: requested,
  publicClient,
  walletClient,
  intent: requestedIntent,
  preparedQuote,
}: SignMaxySellIntentParams & {
  payerAddress: string
}): Promise<AuthorizedMaxySell> {
  const payerCommitment = BigInt(
    keccak256(
      concat([stringToHex(MAXY_PAYER_TAG), toHex(p2wpkhScript(payerAddress))])
    ).slice(0, 34)
  )
  const terms = Object.freeze({ ...requested })
  const intent: MaxySellIntent = Object.freeze({ ...requestedIntent })
  if (
    typeof intent.nonce !== 'bigint' ||
    intent.nonce < 0n ||
    intent.nonce >> 128n !== payerCommitment
  ) {
    throw new Error(
      'Maxy intent nonce does not bind the approved payer wallet.'
    )
  }
  const { intentHash, signature } = await signMaxySellIntent({
    publicClient,
    walletClient,
    terms,
    intent,
    preparedQuote,
  })
  return Object.freeze({
    intentHash,
    signature,
    payerAddress,
    sats: terms.sats,
    async verifyPayoutLock(depositScript: Uint8Array, bitcoinHeight: number) {
      if (!isSegwitV0Script(depositScript)) {
        throw new Error(
          'Maxy deposit script must be SegWit v0 P2WPKH or P2WSH.'
        )
      }
      if (
        keccak256(depositScript).toLowerCase() !==
        terms.scriptHash.toLowerCase()
      ) {
        throw new Error(
          'Deposit script does not match the authorized Maxy intent.'
        )
      }
      await verifyMaxySellLock(publicClient, intentHash, terms, bitcoinHeight)
    },
  })
}
