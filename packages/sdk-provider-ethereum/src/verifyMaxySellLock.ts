import {
  type Address,
  type Client,
  type Hex,
  isAddress,
  isAddressEqual,
  zeroAddress,
  zeroHash,
} from 'viem'
import { getChainId, readContract } from 'viem/actions'
import {
  MAXY_SETTLERS,
  type MaxySellTerms,
  MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS,
} from './maxySellTerms.js'

const BYTES32_HEX_REGEX = /^0x[0-9a-fA-F]{64}$/
const MAX_UINT40 = 0xff_ffff_ffff
const MAX_UINT64 = 0xffff_ffff_ffff_ffffn

/**
 * Verified from Sourcify Base implementation 0x3f6034368dba100918774ee2d7e40ffcb87ba74f
 * (`BitcoinIntentSettlerStorage.IntentState`):
 * 0 = NONE, 1 = COMMITTED, 2 = FILLED, 3 = SLASHED, 4 = REFUNDED.
 */
const INTENT_STATE_COMMITTED = 1

/**
 * Verified from Sourcify Base implementation 0x3f6034368dba100918774ee2d7e40ffcb87ba74f
 * (`IBitcoinIntentTypes.Side`):
 * 0 = BUY, 1 = SELL.
 */
const INTENT_SIDE_SELL = 1

/**
 * Verified `commitments(bytes32)` ABI from
 * https://maxy.co/docs/_media/abi/BitcoinIntentSettler.json
 */
const BITCOIN_INTENT_SETTLER_COMMITMENTS_ABI = [
  {
    name: 'commitments',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      {
        name: 'intentHash',
        type: 'bytes32',
        internalType: 'bytes32',
      },
    ],
    outputs: [
      {
        name: 'state',
        type: 'uint8',
        internalType: 'enum BitcoinIntentSettlerStorage.IntentState',
      },
      {
        name: 'side',
        type: 'uint8',
        internalType: 'enum IBitcoinIntentTypes.Side',
      },
      {
        name: 'maker',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'filler',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'asset',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'bondToken',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'scriptHash',
        type: 'bytes32',
        internalType: 'bytes32',
      },
      {
        name: 'usageKey',
        type: 'bytes32',
        internalType: 'bytes32',
      },
      {
        name: 'satAmount',
        type: 'uint64',
        internalType: 'uint64',
      },
      {
        name: 'settlementAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'bondAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'btcCommitHeight',
        type: 'uint40',
        internalType: 'uint40',
      },
      {
        name: 'btcDeadline',
        type: 'uint40',
        internalType: 'uint40',
      },
      {
        name: 'requiredConfirmations',
        type: 'uint16',
        internalType: 'uint16',
      },
    ],
  },
] as const

type CommitmentTuple = readonly [
  number,
  number,
  Address,
  Address,
  Address,
  Address,
  Hex,
  Hex,
  bigint,
  bigint,
  bigint,
  number,
  number,
  number,
]

const validateInputs = (
  orderHash: Hex,
  terms: MaxySellTerms,
  bitcoinHeight: number
): Address => {
  const settler =
    typeof terms.chainId === 'number' &&
    Object.prototype.hasOwnProperty.call(MAXY_SETTLERS, terms.chainId)
      ? MAXY_SETTLERS[terms.chainId]
      : undefined
  if (!settler) {
    throw new Error(`Unsupported Maxy sell chainId: ${String(terms.chainId)}`)
  }

  if (
    typeof orderHash !== 'string' ||
    !BYTES32_HEX_REGEX.test(orderHash) ||
    orderHash.toLowerCase() === zeroHash
  ) {
    throw new Error(`Invalid Maxy orderHash: ${String(orderHash)}`)
  }
  if (
    typeof terms.recipient !== 'string' ||
    !isAddress(terms.recipient, { strict: false }) ||
    isAddressEqual(terms.recipient, zeroAddress)
  ) {
    throw new Error(`Invalid Maxy sell recipient: ${String(terms.recipient)}`)
  }
  if (
    typeof terms.asset !== 'string' ||
    !isAddress(terms.asset, { strict: false })
  ) {
    throw new Error(`Invalid Maxy sell asset: ${String(terms.asset)}`)
  }
  if (typeof terms.minPayout !== 'bigint' || terms.minPayout <= 0n) {
    throw new Error(
      `Invalid Maxy sell minPayout: expected bigint > 0, got ${String(terms.minPayout)}`
    )
  }
  if (
    typeof terms.sats !== 'bigint' ||
    terms.sats <= 0n ||
    terms.sats > MAX_UINT64
  ) {
    throw new Error(
      `Invalid Maxy sell sats: expected bigint 1..${MAX_UINT64}, got ${String(terms.sats)}`
    )
  }
  if (
    typeof terms.scriptHash !== 'string' ||
    !BYTES32_HEX_REGEX.test(terms.scriptHash) ||
    terms.scriptHash.toLowerCase() === zeroHash
  ) {
    throw new Error(`Invalid Maxy sell scriptHash: ${String(terms.scriptHash)}`)
  }
  if (
    !Number.isSafeInteger(bitcoinHeight) ||
    bitcoinHeight <= 0 ||
    bitcoinHeight > MAX_UINT40
  ) {
    throw new Error(`Invalid Bitcoin height: ${String(bitcoinHeight)}`)
  }

  return settler
}

const assertCommitmentValid = (
  commitment: CommitmentTuple,
  blockTag: 'finalized' | 'latest',
  terms: MaxySellTerms,
  bitcoinHeight: number
): void => {
  const [
    state,
    side,
    maker,
    filler,
    asset,
    ,
    scriptHash,
    ,
    satAmount,
    settlementAmount,
    ,
    btcCommitHeight,
    btcDeadline,
    requiredConfirmations,
  ] = commitment

  if (state !== INTENT_STATE_COMMITTED) {
    throw new Error(
      `Maxy sell commitment (${blockTag}) is not COMMITTED: expected state ${INTENT_STATE_COMMITTED}, got ${state}`
    )
  }
  if (side !== INTENT_SIDE_SELL) {
    throw new Error(
      `Maxy commitment (${blockTag}) is not SELL: expected side ${INTENT_SIDE_SELL}, got ${side}`
    )
  }
  if (isAddressEqual(filler, zeroAddress)) {
    throw new Error(`Maxy sell commitment (${blockTag}) has zero filler`)
  }
  if (!isAddressEqual(maker, terms.recipient)) {
    throw new Error(
      `Maxy sell commitment (${blockTag}) maker mismatch: expected ${terms.recipient}, got ${maker}`
    )
  }
  if (!isAddressEqual(asset, terms.asset)) {
    throw new Error(
      `Maxy sell commitment (${blockTag}) asset mismatch: expected ${terms.asset}, got ${asset}`
    )
  }
  if (satAmount !== terms.sats) {
    throw new Error(
      `Maxy sell commitment (${blockTag}) satAmount mismatch: expected ${terms.sats}, got ${satAmount}`
    )
  }
  if (scriptHash.toLowerCase() !== terms.scriptHash.toLowerCase()) {
    throw new Error(
      `Maxy sell commitment (${blockTag}) scriptHash mismatch: expected ${terms.scriptHash}, got ${scriptHash}`
    )
  }
  if (settlementAmount < terms.minPayout) {
    throw new Error(
      `Maxy sell commitment (${blockTag}) settlementAmount ${settlementAmount} is below minPayout ${terms.minPayout}`
    )
  }
  if (requiredConfirmations < 1) {
    throw new Error(
      `Maxy sell commitment (${blockTag}) has invalid requiredConfirmations: ${requiredConfirmations}`
    )
  }
  if (btcCommitHeight <= 0 || btcDeadline <= btcCommitHeight) {
    throw new Error(
      `Maxy sell commitment (${blockTag}) has invalid Bitcoin window: commitHeight=${btcCommitHeight}, deadline=${btcDeadline}`
    )
  }
  if (bitcoinHeight < btcCommitHeight) {
    throw new Error(
      `Bitcoin node height ${bitcoinHeight} is behind commitment (${blockTag}) btcCommitHeight ${btcCommitHeight}`
    )
  }

  // A BTC tx broadcast now can be mined at earliest in bitcoinHeight + 1 and
  // reaches requiredConfirmations at bitcoinHeight + requiredConfirmations,
  // which _fillIntent requires to be <= btcDeadline. Reserve an additional
  // safety margin for broadcast, mempool inclusion, header relay, and proving.
  const remainingBlocks = btcDeadline - bitcoinHeight
  const minRequiredBlocks =
    requiredConfirmations + MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS
  if (remainingBlocks < minRequiredBlocks) {
    throw new Error(
      `Maxy sell commitment (${blockTag}) Bitcoin window expired or imminent: remaining=${remainingBlocks} blocks, required>=${minRequiredBlocks} (confirmations=${requiredConfirmations}, margin=${MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS}, bitcoinHeight=${bitcoinHeight}, btcDeadline=${btcDeadline})`
    )
  }
}

const assertCommitmentsMatch = (
  finalized: CommitmentTuple,
  latest: CommitmentTuple
): void => {
  const matches =
    finalized[0] === latest[0] &&
    finalized[1] === latest[1] &&
    isAddressEqual(finalized[2], latest[2]) &&
    isAddressEqual(finalized[3], latest[3]) &&
    isAddressEqual(finalized[4], latest[4]) &&
    isAddressEqual(finalized[5], latest[5]) &&
    finalized[6].toLowerCase() === latest[6].toLowerCase() &&
    finalized[7].toLowerCase() === latest[7].toLowerCase() &&
    finalized[8] === latest[8] &&
    finalized[9] === latest[9] &&
    finalized[10] === latest[10] &&
    finalized[11] === latest[11] &&
    finalized[12] === latest[12] &&
    finalized[13] === latest[13]

  if (!matches) {
    throw new Error(
      'Maxy sell commitment mismatch between finalized and latest blocks'
    )
  }
}

/**
 * Verifies that a Maxy direct BTC->EVM sell commitment is actively locked on
 * chain against user-approved {@link MaxySellTerms} before any BTC is sent.
 *
 * Trust assumptions:
 * - **Finalized + latest block & RPC trust**: Reads `commitments(orderHash)` in
 *   parallel at BOTH `blockTag: 'finalized'` and `blockTag: 'latest'` (never
 *   `'pending'`), and fails closed if the RPC does not support `'finalized'`.
 *   Requiring a matching `COMMITTED` lock at `'finalized'` prevents acting on
 *   unfinalized/reorgable `'latest'`-only locks; also requiring the identical
 *   `COMMITTED` lock at `'latest'` prevents acting on a stale `'finalized'`
 *   lock that has already moved to a terminal state (`FILLED`, `SLASHED`, or
 *   `REFUNDED`) at chain tip. Callers still trust their configured
 *   `publicClient` RPC for `eth_chainId` and `eth_call` integrity.
 * - **Bitcoin height trust**: `bitcoinHeight` must come from an independent
 *   Bitcoin node or header source trusted by the caller, never from an
 *   untrusted quote/API response; an artificially low height would mask an
 *   expired or imminent `btcDeadline`.
 * - **Pinned contracts**: Uses the compile-time `MAXY_SETTLERS` EIP-1967 proxy
 *   addresses (upgradeable behind Maxy's 48-hour timelock) and never accepts
 *   an API-supplied settler address.
 * - **Script binding**: Confirms the on-chain `scriptHash` equals
 *   `terms.scriptHash` (`keccak256(scriptPubKey)`); the separate BTC handoff
 *   step must verify the BTC deposit address decodes to that exact script.
 */
export const verifyMaxySellLock = async (
  publicClient: Client,
  orderHash: Hex,
  terms: MaxySellTerms,
  bitcoinHeight: number
): Promise<void> => {
  const settler = validateInputs(orderHash, terms, bitcoinHeight)

  if (
    publicClient.chain !== undefined &&
    publicClient.chain.id !== terms.chainId
  ) {
    throw new Error(
      `PublicClient chainId mismatch: expected ${terms.chainId}, got ${publicClient.chain.id}`
    )
  }

  const rpcChainId = await getChainId(publicClient)
  if (rpcChainId !== terms.chainId) {
    throw new Error(
      `RPC chainId mismatch: expected ${terms.chainId}, got ${rpcChainId}`
    )
  }

  const [finalizedCommitment, latestCommitment] = await Promise.all([
    readContract(publicClient, {
      address: settler,
      abi: BITCOIN_INTENT_SETTLER_COMMITMENTS_ABI,
      functionName: 'commitments',
      args: [orderHash],
      blockTag: 'finalized',
    }),
    readContract(publicClient, {
      address: settler,
      abi: BITCOIN_INTENT_SETTLER_COMMITMENTS_ABI,
      functionName: 'commitments',
      args: [orderHash],
      blockTag: 'latest',
    }),
  ])

  assertCommitmentValid(finalizedCommitment, 'finalized', terms, bitcoinHeight)
  assertCommitmentValid(latestCommitment, 'latest', terms, bitcoinHeight)
  assertCommitmentsMatch(finalizedCommitment, latestCommitment)
}
