import {
  type Account,
  type Address,
  type Client,
  getAddress,
  hashTypedData,
  type Hex,
  isAddress,
  isAddressEqual,
  isHex,
  recoverAddress,
  size,
  zeroAddress,
  zeroHash,
} from 'viem'
import {
  getAddresses,
  getChainId,
  getCode,
  readContract,
  signTypedData,
} from 'viem/actions'
import { getAction } from 'viem/utils'
import {
  MAX_QUOTE_TTL_SECONDS,
  MAXY_SETTLERS,
  type MaxySellTerms,
  MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS,
  MIN_PRE_PAYMENT_SLACK_BLOCKS,
} from './maxySellTerms.js'
import { assertValidSignature } from './utils/isValidSignature.js'

const MAXY_EIP712_DOMAIN_NAME = 'BitcoinIntentSettler' as const
const MAXY_EIP712_DOMAIN_VERSION = '6' as const
const ERC1271_MAGIC_VALUE = '0x1626ba7e' as const

const ERC1271_ABI = [
  {
    name: 'isValidSignature',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'hash', type: 'bytes32' },
      { name: 'signature', type: 'bytes' },
    ],
    outputs: [{ name: 'magicValue', type: 'bytes4' }],
  },
] as const
const SIDE_SELL = 1
const PRICING_MODE_LIMIT = 0
// Maxy signer limits (maxy-labs SELL_LIMITS); commit deadline in (now+60s, now+1830s] (1800 + 30s skew).
const MAX_BOND_BPS = 500
const MAX_REQUIRED_CONFIRMATIONS = 6
const MAX_SETTLEMENT_TIMEOUT_BLOCKS = 144
const MIN_SELL_DEADLINE_MARGIN_SECONDS = 60n
// Maxy maxCommitTtlSec (1800) plus 30s explicit clock-skew allowance.
const MAX_SELL_DEADLINE_SECONDS = 1_830n
const MAX_UINT64 = (1n << 64n) - 1n
const MAX_UINT256 = (1n << 256n) - 1n
// secp256k1n / 2 (EIP-2): OpenZeppelin ECDSA.tryRecover rejects high-s and v not in {27, 28}.
const SECP256K1_HALF_N =
  0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n

const EMPTY_ORACLE_CONFIG = Object.freeze({
  feeds: Object.freeze([zeroAddress, zeroAddress, zeroAddress]) as readonly [
    Address,
    Address,
    Address,
  ],
  feedCount: 0,
  maxAge: 0n,
})

const INTENT_ABI_COMPONENTS = [
  { name: 'side', type: 'uint8' },
  { name: 'maker', type: 'address' },
  { name: 'asset', type: 'address' },
  { name: 'scriptHash', type: 'bytes32' },
  { name: 'satAmount', type: 'uint64' },
  { name: 'designatedFiller', type: 'address' },
  { name: 'pricingMode', type: 'uint8' },
  { name: 'limitPrice', type: 'uint256' },
  { name: 'startPrice', type: 'uint256' },
  { name: 'endPrice', type: 'uint256' },
  { name: 'decayStartTime', type: 'uint64' },
  { name: 'decayEndTime', type: 'uint64' },
  { name: 'slippageBps', type: 'uint16' },
  { name: 'oracleDiscountBps', type: 'uint16' },
  { name: 'bondBps', type: 'uint16' },
  { name: 'requiredConfirmations', type: 'uint16' },
  { name: 'settlementTimeoutBlocks', type: 'uint32' },
  { name: 'deadline', type: 'uint64' },
  { name: 'nonce', type: 'uint256' },
  { name: 'oracleConfigHash', type: 'bytes32' },
] as const

const ORACLE_CONFIG_ABI_COMPONENTS = [
  { name: 'feeds', type: 'address[3]' },
  { name: 'feedCount', type: 'uint8' },
  { name: 'maxAge', type: 'uint64' },
] as const

const MAXY_SETTLER_READ_ABI = [
  {
    name: 'hashIntent',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      {
        name: 'intent',
        type: 'tuple',
        components: INTENT_ABI_COMPONENTS,
      },
    ],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    name: 'previewSettlementAmount',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      {
        name: 'intent',
        type: 'tuple',
        components: INTENT_ABI_COMPONENTS,
      },
      {
        name: 'oracleConfig',
        type: 'tuple',
        components: ORACLE_CONFIG_ABI_COMPONENTS,
      },
      { name: 'limitExecutionPrice18', type: 'uint256' },
    ],
    outputs: [
      { name: 'settlementAmount', type: 'uint256' },
      { name: 'price18', type: 'uint256' },
    ],
  },
] as const

const MAXY_INTENT_TYPES = {
  Intent: INTENT_ABI_COMPONENTS,
} as const

export type MaxySellIntent = Readonly<{
  side: number
  maker: Address
  asset: Address
  scriptHash: Hex
  satAmount: bigint
  designatedFiller: Address
  pricingMode: number
  limitPrice: bigint
  startPrice: bigint
  endPrice: bigint
  decayStartTime: bigint
  decayEndTime: bigint
  slippageBps: number
  oracleDiscountBps: number
  bondBps: number
  requiredConfirmations: number
  settlementTimeoutBlocks: number
  deadline: bigint
  nonce: bigint
  oracleConfigHash: Hex
}>

export interface SignMaxySellIntentParams {
  walletClient: Client
  publicClient: Client
  terms: MaxySellTerms
  intent: MaxySellIntent
  preparedQuote?: Readonly<{ intentHash: Hex; expiresAt: number }>
}

export interface SignMaxySellIntentResult {
  intentHash: Hex
  signature: Hex
}

function isBytes32(value: unknown): value is Hex {
  return (
    typeof value === 'string' &&
    isHex(value, { strict: true }) &&
    size(value) === 32
  )
}

function isSafeIntInRange(
  value: unknown,
  min: number,
  max: number
): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
  )
}

function isBigIntInRange(
  value: unknown,
  min: bigint,
  max: bigint
): value is bigint {
  return typeof value === 'bigint' && value >= min && value <= max
}

function snapshotTerms(terms: MaxySellTerms): MaxySellTerms {
  if (!terms || typeof terms !== 'object') {
    throw new Error('Invalid Maxy sell terms.')
  }
  return Object.freeze({
    chainId: terms.chainId,
    recipient: terms.recipient,
    asset: terms.asset,
    minPayout: terms.minPayout,
    sats: terms.sats,
    scriptHash: terms.scriptHash,
  })
}

function snapshotIntent(intent: MaxySellIntent): MaxySellIntent {
  if (!intent || typeof intent !== 'object') {
    throw new Error('Invalid Maxy sell intent.')
  }
  return Object.freeze({
    side: intent.side,
    maker: intent.maker,
    asset: intent.asset,
    scriptHash: intent.scriptHash,
    satAmount: intent.satAmount,
    designatedFiller: intent.designatedFiller,
    pricingMode: intent.pricingMode,
    limitPrice: intent.limitPrice,
    startPrice: intent.startPrice,
    endPrice: intent.endPrice,
    decayStartTime: intent.decayStartTime,
    decayEndTime: intent.decayEndTime,
    slippageBps: intent.slippageBps,
    oracleDiscountBps: intent.oracleDiscountBps,
    bondBps: intent.bondBps,
    requiredConfirmations: intent.requiredConfirmations,
    settlementTimeoutBlocks: intent.settlementTimeoutBlocks,
    deadline: intent.deadline,
    nonce: intent.nonce,
    oracleConfigHash: intent.oracleConfigHash,
  })
}

function resolvePinnedSettler(chainId: number): Address {
  if (
    !Number.isSafeInteger(chainId) ||
    chainId <= 0 ||
    !Object.prototype.hasOwnProperty.call(MAXY_SETTLERS, chainId)
  ) {
    throw new Error(`Unsupported Maxy sell chainId: ${String(chainId)}.`)
  }
  const settler = MAXY_SETTLERS[chainId]
  if (
    typeof settler !== 'string' ||
    !isAddress(settler) ||
    isAddressEqual(settler, zeroAddress)
  ) {
    throw new Error(`Invalid pinned Maxy settler for chainId ${chainId}.`)
  }
  return getAddress(settler)
}

function validateTerms(terms: MaxySellTerms): {
  chainId: number
  settler: Address
  recipient: Address
  asset: Address
  minPayout: bigint
  sats: bigint
  scriptHash: Hex
} {
  const settler = resolvePinnedSettler(terms.chainId)

  if (
    typeof terms.recipient !== 'string' ||
    !isAddress(terms.recipient) ||
    isAddressEqual(terms.recipient, zeroAddress)
  ) {
    throw new Error('Invalid Maxy sell recipient address.')
  }
  if (typeof terms.asset !== 'string' || !isAddress(terms.asset)) {
    throw new Error('Invalid Maxy sell asset address.')
  }
  if (!isBigIntInRange(terms.minPayout, 1n, MAX_UINT256)) {
    throw new Error('Invalid Maxy sell minPayout.')
  }
  if (!isBigIntInRange(terms.sats, 1n, MAX_UINT64)) {
    throw new Error('Invalid Maxy sell satoshi amount.')
  }
  if (
    !isBytes32(terms.scriptHash) ||
    terms.scriptHash.toLowerCase() === zeroHash
  ) {
    throw new Error('Invalid Maxy sell scriptHash.')
  }

  return Object.freeze({
    chainId: terms.chainId,
    settler,
    recipient: getAddress(terms.recipient),
    asset: getAddress(terms.asset),
    minPayout: terms.minPayout,
    sats: terms.sats,
    scriptHash: terms.scriptHash.toLowerCase() as Hex,
  })
}

function validateAndCanonicalizeIntent(
  intent: MaxySellIntent,
  terms: {
    recipient: Address
    asset: Address
    sats: bigint
    scriptHash: Hex
  },
  nowSeconds: bigint
): MaxySellIntent {
  if (intent.side !== SIDE_SELL) {
    throw new Error('Maxy intent side must be SELL (1).')
  }
  if (
    typeof intent.maker !== 'string' ||
    !isAddress(intent.maker) ||
    isAddressEqual(intent.maker, zeroAddress) ||
    !isAddressEqual(intent.maker, terms.recipient)
  ) {
    throw new Error(
      'Maxy intent maker does not match approved recipient wallet.'
    )
  }
  if (
    typeof intent.asset !== 'string' ||
    !isAddress(intent.asset) ||
    !isAddressEqual(intent.asset, terms.asset)
  ) {
    throw new Error('Maxy intent asset does not match approved payout asset.')
  }
  if (
    !isBytes32(intent.scriptHash) ||
    intent.scriptHash.toLowerCase() !== terms.scriptHash
  ) {
    throw new Error('Maxy intent scriptHash does not match approved terms.')
  }
  if (
    !isBigIntInRange(intent.satAmount, 1n, MAX_UINT64) ||
    intent.satAmount !== terms.sats
  ) {
    throw new Error('Maxy intent satAmount does not match approved terms.')
  }
  if (
    typeof intent.designatedFiller !== 'string' ||
    !isAddress(intent.designatedFiller)
  ) {
    throw new Error('Invalid Maxy intent designatedFiller.')
  }
  if (intent.pricingMode !== PRICING_MODE_LIMIT) {
    throw new Error('Maxy sell intent must use fixed LIMIT pricingMode (0).')
  }
  if (!isBigIntInRange(intent.limitPrice, 1n, MAX_UINT256)) {
    throw new Error('Invalid Maxy intent limitPrice.')
  }
  if (
    intent.startPrice !== 0n ||
    intent.endPrice !== 0n ||
    intent.decayStartTime !== 0n ||
    intent.decayEndTime !== 0n
  ) {
    throw new Error(
      'Maxy fixed-price sell intent must zero out Dutch decay fields.'
    )
  }
  if (intent.slippageBps !== 0) {
    throw new Error('Maxy fixed-price sell intent must have slippageBps of 0.')
  }
  if (intent.oracleDiscountBps !== 0) {
    throw new Error(
      'Maxy fixed-price sell intent must have oracleDiscountBps of 0.'
    )
  }
  if (
    !isBytes32(intent.oracleConfigHash) ||
    intent.oracleConfigHash.toLowerCase() !== zeroHash
  ) {
    throw new Error(
      'Maxy fixed-price sell intent must have zero oracleConfigHash.'
    )
  }
  if (!isSafeIntInRange(intent.bondBps, 0, MAX_BOND_BPS)) {
    throw new Error('Invalid Maxy intent bondBps.')
  }
  if (
    !isSafeIntInRange(
      intent.requiredConfirmations,
      1,
      MAX_REQUIRED_CONFIRMATIONS
    )
  ) {
    throw new Error('Invalid Maxy intent requiredConfirmations.')
  }
  if (
    !isSafeIntInRange(
      intent.settlementTimeoutBlocks,
      1,
      MAX_SETTLEMENT_TIMEOUT_BLOCKS
    ) ||
    intent.settlementTimeoutBlocks <
      intent.requiredConfirmations +
        MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS +
        MIN_PRE_PAYMENT_SLACK_BLOCKS
  ) {
    throw new Error('Invalid Maxy intent settlementTimeoutBlocks.')
  }
  if (!isBigIntInRange(intent.deadline, 1n, MAX_UINT64)) {
    throw new Error('Invalid Maxy intent deadline.')
  }
  if (intent.deadline <= nowSeconds + MIN_SELL_DEADLINE_MARGIN_SECONDS) {
    throw new Error('Maxy sell intent deadline has expired.')
  }
  if (intent.deadline > nowSeconds + MAX_SELL_DEADLINE_SECONDS) {
    throw new Error('Maxy sell intent deadline exceeds maximum allowed window.')
  }
  if (!isBigIntInRange(intent.nonce, 0n, MAX_UINT256)) {
    throw new Error('Invalid Maxy intent nonce.')
  }

  return Object.freeze({
    side: SIDE_SELL,
    maker: getAddress(intent.maker),
    asset: getAddress(intent.asset),
    scriptHash: intent.scriptHash.toLowerCase() as Hex,
    satAmount: intent.satAmount,
    designatedFiller: getAddress(intent.designatedFiller),
    pricingMode: PRICING_MODE_LIMIT,
    limitPrice: intent.limitPrice,
    startPrice: 0n,
    endPrice: 0n,
    decayStartTime: 0n,
    decayEndTime: 0n,
    slippageBps: 0,
    oracleDiscountBps: 0,
    bondBps: intent.bondBps,
    requiredConfirmations: intent.requiredConfirmations,
    settlementTimeoutBlocks: intent.settlementTimeoutBlocks,
    deadline: intent.deadline,
    nonce: intent.nonce,
    oracleConfigHash: zeroHash,
  })
}

async function resolveVerifiedSignerAccount(
  walletClient: Client,
  walletAccountSnapshot: Account | undefined,
  walletAccountAddressSnapshot: Address | undefined,
  expectedRecipient: Address
): Promise<Account | Address> {
  if (walletAccountSnapshot) {
    if (
      typeof walletAccountAddressSnapshot !== 'string' ||
      !isAddress(walletAccountAddressSnapshot) ||
      !isAddressEqual(walletAccountAddressSnapshot, expectedRecipient)
    ) {
      throw new Error('Wallet account does not match approved recipient.')
    }
    return walletAccountSnapshot.type === 'json-rpc'
      ? getAddress(walletAccountAddressSnapshot)
      : walletAccountSnapshot
  }

  const addresses = await getAction(
    walletClient,
    getAddresses,
    'getAddresses'
  )({})
  const activeAddress = addresses[0]
  if (
    !activeAddress ||
    !isAddress(activeAddress) ||
    !isAddressEqual(activeAddress, expectedRecipient)
  ) {
    throw new Error('Wallet account does not match approved recipient.')
  }
  return getAddress(activeAddress)
}

/**
 * Independently verifies a canonical Maxy BTC->EVM sell intent against user-approved
 * terms and on-chain settler state before requesting an EIP-712 signature.
 *
 * Never trusts partner-supplied EIP-712 domain, types, primaryType, or signing method.
 */
export async function signMaxySellIntent(
  params: SignMaxySellIntentParams
): Promise<SignMaxySellIntentResult> {
  if (!params || typeof params !== 'object') {
    throw new Error('Invalid signMaxySellIntent parameters.')
  }

  const { walletClient, publicClient } = params
  if (!walletClient || !publicClient) {
    throw new Error('Both walletClient and publicClient are required.')
  }
  // Snapshot all mutable fields synchronously before any await.
  const walletAccountSnapshot = walletClient.account
  const walletAccountAddressSnapshot = walletAccountSnapshot?.address
  const walletChainIdSnapshot = walletClient.chain?.id
  const publicChainIdSnapshot = publicClient.chain?.id
  const termsSnapshot = snapshotTerms(params.terms)
  const intentSnapshot = snapshotIntent(params.intent)
  const prepared = params.preparedQuote && { ...params.preparedQuote }
  const verifiedTerms = validateTerms(termsSnapshot)
  const nowSeconds = BigInt(Math.floor(Date.now() / 1000))
  const canonicalIntent = validateAndCanonicalizeIntent(
    intentSnapshot,
    verifiedTerms,
    nowSeconds
  )

  if (
    publicChainIdSnapshot !== undefined &&
    publicChainIdSnapshot !== verifiedTerms.chainId
  ) {
    throw new Error('Public client chain does not match approved terms.')
  }
  if (
    walletChainIdSnapshot !== undefined &&
    walletChainIdSnapshot !== verifiedTerms.chainId
  ) {
    throw new Error('Wallet client chain does not match approved terms.')
  }

  if (walletAccountSnapshot) {
    if (
      typeof walletAccountAddressSnapshot !== 'string' ||
      !isAddress(walletAccountAddressSnapshot) ||
      !isAddressEqual(walletAccountAddressSnapshot, verifiedTerms.recipient)
    ) {
      throw new Error('Wallet account does not match approved recipient.')
    }
  }

  const domain = Object.freeze({
    name: MAXY_EIP712_DOMAIN_NAME,
    version: MAXY_EIP712_DOMAIN_VERSION,
    chainId: verifiedTerms.chainId,
    verifyingContract: verifiedTerms.settler,
  })

  const localIntentHash = hashTypedData({
    domain,
    types: MAXY_INTENT_TYPES,
    primaryType: 'Intent',
    message: canonicalIntent,
  })
  if (prepared) {
    if (
      !isBytes32(prepared.intentHash) ||
      prepared.intentHash.toLowerCase() !== localIntentHash.toLowerCase()
    ) {
      throw new Error('Prepared Maxy quote does not match the signing digest.')
    }
    if (
      !Number.isSafeInteger(prepared.expiresAt) ||
      BigInt(prepared.expiresAt) > canonicalIntent.deadline ||
      prepared.expiresAt > Number(nowSeconds) + MAX_QUOTE_TTL_SECONDS ||
      prepared.expiresAt <= Number(nowSeconds)
    ) {
      throw new Error('Prepared Maxy quote expired before signing.')
    }
  }

  const [signerAccount, publicChainId, walletChainId] = await Promise.all([
    resolveVerifiedSignerAccount(
      walletClient,
      walletAccountSnapshot,
      walletAccountAddressSnapshot,
      verifiedTerms.recipient
    ),
    getAction(publicClient, getChainId, 'getChainId')({}),
    getAction(walletClient, getChainId, 'getChainId')({}),
  ])

  if (publicChainId !== verifiedTerms.chainId) {
    throw new Error('Public client RPC chainId does not match approved terms.')
  }
  if (walletChainId !== verifiedTerms.chainId) {
    throw new Error('Wallet client RPC chainId does not match approved terms.')
  }

  const [onchainIntentHash, previewResult] = await Promise.all([
    getAction(
      publicClient,
      readContract,
      'readContract'
    )({
      address: verifiedTerms.settler,
      abi: MAXY_SETTLER_READ_ABI,
      functionName: 'hashIntent',
      args: [canonicalIntent],
    }),
    getAction(
      publicClient,
      readContract,
      'readContract'
    )({
      address: verifiedTerms.settler,
      abi: MAXY_SETTLER_READ_ABI,
      functionName: 'previewSettlementAmount',
      args: [canonicalIntent, EMPTY_ORACLE_CONFIG, 0n],
    }),
  ])

  if (
    !isBytes32(onchainIntentHash) ||
    onchainIntentHash.toLowerCase() !== localIntentHash.toLowerCase()
  ) {
    throw new Error(
      'On-chain settler hashIntent does not match independently computed EIP-712 digest.'
    )
  }

  const [settlementAmount, previewPrice18] = previewResult
  if (
    typeof previewPrice18 !== 'bigint' ||
    previewPrice18 !== canonicalIntent.limitPrice
  ) {
    throw new Error(
      'On-chain preview price does not match fixed intent limitPrice.'
    )
  }
  if (
    typeof settlementAmount !== 'bigint' ||
    settlementAmount < verifiedTerms.minPayout
  ) {
    throw new Error(
      'On-chain preview settlement amount is below approved minPayout.'
    )
  }

  if (
    canonicalIntent.deadline <=
    BigInt(Math.floor(Date.now() / 1000)) + MIN_SELL_DEADLINE_MARGIN_SECONDS
  ) {
    throw new Error('Maxy sell intent deadline has expired.')
  }
  if (
    prepared &&
    (!Number.isSafeInteger(prepared.expiresAt) ||
      BigInt(prepared.expiresAt) > canonicalIntent.deadline ||
      prepared.expiresAt > Number(nowSeconds) + MAX_QUOTE_TTL_SECONDS ||
      prepared.expiresAt <= Math.floor(Date.now() / 1000))
  ) {
    throw new Error('Prepared Maxy quote expired before signing.')
  }

  const rawSignature = await getAction(
    walletClient,
    signTypedData,
    'signTypedData'
  )({
    account: signerAccount,
    domain,
    types: MAXY_INTENT_TYPES,
    primaryType: 'Intent',
    message: canonicalIntent,
  })

  assertValidSignature(rawSignature)
  const signature = await verifyMakerSignature(
    publicClient,
    canonicalIntent.maker,
    localIntentHash,
    rawSignature
  )
  const signedAt = Math.floor(Date.now() / 1000)
  if (
    canonicalIntent.deadline <=
      BigInt(signedAt) + MIN_SELL_DEADLINE_MARGIN_SECONDS ||
    (prepared && prepared.expiresAt <= signedAt)
  ) {
    throw new Error(
      'Maxy sell authorization expired during signing; request a fresh quote.'
    )
  }

  return {
    intentHash: localIntentHash,
    signature,
  }
}

async function verifyMakerSignature(
  publicClient: Client,
  maker: Address,
  digest: Hex,
  signature: Hex
): Promise<Hex> {
  const makerCode = await getAction(
    publicClient,
    getCode,
    'getCode'
  )({
    address: maker,
  })

  if (!makerCode || makerCode === '0x') {
    if (size(signature) !== 65) {
      throw new Error(
        'EOA wallet signature must be 65 bytes for Maxy settler verification.'
      )
    }
    const s = BigInt(`0x${signature.slice(66, 130)}`)
    const rawV = Number.parseInt(signature.slice(130, 132), 16)
    // Some wallets return the bare recovery id (0/1); the settler only accepts 27/28.
    const v = rawV === 0 || rawV === 1 ? rawV + 27 : rawV
    if (s === 0n || s > SECP256K1_HALF_N || (v !== 27 && v !== 28)) {
      throw new Error(
        'EOA wallet signature must have canonical EIP-2 low-s and v in {0, 1, 27, 28} for Maxy settler verification.'
      )
    }
    if (v !== rawV) {
      signature = `${signature.slice(0, 130)}${v.toString(16)}` as Hex
    }
    let recovered: Address
    try {
      recovered = await recoverAddress({ hash: digest, signature })
    } catch {
      throw new Error(
        'Wallet signature could not be recovered for intent hash.'
      )
    }
    if (!isAddressEqual(recovered, maker)) {
      throw new Error(
        'Wallet signature does not recover to approved maker address for intent hash.'
      )
    }
    return signature
  }

  let magicValue: Hex
  try {
    magicValue = await getAction(
      publicClient,
      readContract,
      'readContract'
    )({
      address: maker,
      abi: ERC1271_ABI,
      functionName: 'isValidSignature',
      args: [digest, signature],
    })
  } catch {
    throw new Error(
      'Contract wallet failed EIP-1271 isValidSignature verification.'
    )
  }

  if (magicValue.toLowerCase() !== ERC1271_MAGIC_VALUE) {
    throw new Error(
      'Contract wallet did not return EIP-1271 magic value for intent signature.'
    )
  }
  return signature
}
