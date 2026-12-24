import {
  type Address,
  type Client,
  createClient,
  custom,
  decodeFunctionData,
  type EIP1193RequestFn,
  encodeFunctionResult,
  hashTypedData,
  type Hex,
  numberToHex,
  recoverTypedDataAddress,
  zeroAddress,
  zeroHash,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { arbitrum, base } from 'viem/chains'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizePreparedMaxySell } from './authorizePreparedMaxySell.js'
import {
  MAXY_SETTLERS,
  type MaxySellTerms,
  MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS,
  MIN_PRE_PAYMENT_SLACK_BLOCKS,
} from './maxySellTerms.js'
import {
  type MaxySellIntent,
  signMaxySellIntent,
} from './signMaxySellIntent.js'

const TEST_PRIVATE_KEY =
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' as const
const OTHER_PRIVATE_KEY =
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d' as const
const OTHER_ACCOUNT = privateKeyToAccount(OTHER_PRIVATE_KEY)
const OTHER_ADDRESS = OTHER_ACCOUNT.address
const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as Address
const BASE_SETTLER = MAXY_SETTLERS[8453]!
const SCRIPT_HASH =
  '0xff5846406bf0a2cc4810e6bf5614e2ad4cb8708032bff7f6f1292fa9c1542902' as Hex

const FIXED_NOW_MS = 1_800_000_000_000
const FIXED_NOW_SEC = BigInt(FIXED_NOW_MS / 1000)

const INTENT_TYPES = {
  Intent: [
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
  ],
} as const

const SETTLER_ABI = [
  {
    name: 'hashIntent',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      {
        name: 'intent',
        type: 'tuple',
        components: INTENT_TYPES.Intent,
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
        components: INTENT_TYPES.Intent,
      },
      {
        name: 'oracleConfig',
        type: 'tuple',
        components: [
          { name: 'feeds', type: 'address[3]' },
          { name: 'feedCount', type: 'uint8' },
          { name: 'maxAge', type: 'uint64' },
        ],
      },
      { name: 'limitExecutionPrice18', type: 'uint256' },
    ],
    outputs: [
      { name: 'settlementAmount', type: 'uint256' },
      { name: 'price18', type: 'uint256' },
    ],
  },
] as const

const account = privateKeyToAccount(TEST_PRIVATE_KEY)

function makeTerms(overrides: Partial<MaxySellTerms> = {}): MaxySellTerms {
  return {
    chainId: 8453,
    recipient: account.address,
    asset: BASE_USDC,
    minPayout: 50_000_000n,
    sats: 50_000n,
    scriptHash: SCRIPT_HASH,
    ...overrides,
  }
}

function makeIntent(overrides: Partial<MaxySellIntent> = {}): MaxySellIntent {
  return {
    side: 1,
    maker: account.address,
    asset: BASE_USDC,
    scriptHash: SCRIPT_HASH,
    satAmount: 50_000n,
    designatedFiller: zeroAddress,
    pricingMode: 0,
    limitPrice: 1_000_000_000_000_000n,
    startPrice: 0n,
    endPrice: 0n,
    decayStartTime: 0n,
    decayEndTime: 0n,
    slippageBps: 0,
    oracleDiscountBps: 0,
    bondBps: 100,
    requiredConfirmations: 1,
    settlementTimeoutBlocks: 36,
    deadline: FIXED_NOW_SEC + 900n,
    nonce: 42n,
    oracleConfigHash: zeroHash,
    ...overrides,
  }
}

function expectedIntentHash(
  intent: MaxySellIntent,
  domainOverrides: Partial<{
    name: string
    version: string
    chainId: number
    verifyingContract: Address
  }> = {}
): Hex {
  return hashTypedData({
    domain: {
      name: 'BitcoinIntentSettler',
      version: '6',
      chainId: 8453,
      verifyingContract: BASE_SETTLER,
      ...domainOverrides,
    },
    types: INTENT_TYPES,
    primaryType: 'Intent',
    message: intent,
  })
}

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

function createMockPublicClient(
  options: {
    chain?: typeof base | typeof arbitrum
    rpcChainId?: number
    hashIntentResult?: Hex | ((intent: MaxySellIntent) => Hex)
    previewResult?: readonly [bigint, bigint]
    makerCode?: Hex
    erc1271Result?: Hex | Error
    onEthCall?: () => void
    onPreviewCall?: (args: readonly unknown[]) => void
  } = {}
): Client {
  const {
    chain = base,
    rpcChainId = chain.id,
    hashIntentResult,
    previewResult = [50_000_000n, 1_000_000_000_000_000n] as const,
    makerCode = '0x',
    erc1271Result = '0x1626ba7e',
    onEthCall,
    onPreviewCall,
  } = options

  const request = (async ({ method, params }) => {
    if (method === 'eth_chainId') {
      return numberToHex(rpcChainId)
    }
    if (method === 'eth_getCode') {
      return makerCode
    }
    if (method === 'eth_call') {
      onEthCall?.()
      const [{ data }] = params as [{ to: Address; data: Hex }]
      try {
        const decoded1271 = decodeFunctionData({
          abi: ERC1271_ABI,
          data,
        })
        if (decoded1271.functionName === 'isValidSignature') {
          if (erc1271Result instanceof Error) {
            throw erc1271Result
          }
          return encodeFunctionResult({
            abi: ERC1271_ABI,
            functionName: 'isValidSignature',
            result: erc1271Result,
          })
        }
      } catch (err) {
        if (err === erc1271Result) {
          throw err
        }
      }

      const decoded = decodeFunctionData({
        abi: SETTLER_ABI,
        data,
      })
      if (decoded.functionName === 'hashIntent') {
        const [decodedIntent] = decoded.args as [MaxySellIntent]
        const digest =
          typeof hashIntentResult === 'function'
            ? hashIntentResult(decodedIntent)
            : (hashIntentResult ?? expectedIntentHash(decodedIntent))
        return encodeFunctionResult({
          abi: SETTLER_ABI,
          functionName: 'hashIntent',
          result: digest,
        })
      }
      if (decoded.functionName === 'previewSettlementAmount') {
        onPreviewCall?.(decoded.args)
        return encodeFunctionResult({
          abi: SETTLER_ABI,
          functionName: 'previewSettlementAmount',
          result: previewResult,
        })
      }
    }
    throw new Error(`Unexpected publicClient RPC method: ${method}`)
  }) as EIP1193RequestFn

  return createClient({
    chain,
    transport: custom({ request }, { retryCount: 0 }),
  })
}

function createLocalWalletClient(
  options: {
    chain?: typeof base | typeof arbitrum
    rpcChainId?: number
    signerAccount?: typeof account
  } = {}
) {
  const {
    chain = base,
    rpcChainId = chain.id,
    signerAccount = account,
  } = options
  const signSpy = vi.spyOn(signerAccount, 'signTypedData')

  const request = (async ({ method }) => {
    if (method === 'eth_chainId') {
      return numberToHex(rpcChainId)
    }
    throw new Error(`Unexpected walletClient RPC method: ${method}`)
  }) as EIP1193RequestFn

  const walletClient = createClient({
    account: signerAccount,
    chain,
    transport: custom({ request }),
  })

  return { walletClient, signSpy }
}

function createJsonRpcWalletClient(
  options: {
    chain?: typeof base | typeof arbitrum
    rpcChainId?: number
    addresses?: Address[]
    signature?: Hex
    onPrompt?: () => void
  } = {}
) {
  const {
    chain = base,
    rpcChainId = chain.id,
    addresses = [account.address],
    signature,
  } = options

  const signedPayloads: Array<{ method: string; params: unknown }> = []

  const request = (async ({ method, params }) => {
    if (method === 'eth_chainId') {
      return numberToHex(rpcChainId)
    }
    if (method === 'eth_accounts') {
      return addresses
    }
    if (method === 'eth_signTypedData_v4') {
      options.onPrompt?.()
      signedPayloads.push({ method, params })
      if (signature !== undefined) {
        return signature
      }
      const [, rawTypedData] = params as [Address, string]
      const parsed = JSON.parse(rawTypedData)
      return account.signTypedData(parsed)
    }
    throw new Error(`Unexpected json-rpc walletClient method: ${method}`)
  }) as EIP1193RequestFn

  const walletClient = createClient({
    chain,
    transport: custom({ request }),
  })

  return { walletClient, signedPayloads }
}

describe('signMaxySellIntent', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW_MS)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('verifies on-chain hash + preview and returns a recoverable EIP-712 signature for the pinned settler', async () => {
    const terms = makeTerms()
    const intent = makeIntent()
    const publicClient = createMockPublicClient()
    const { walletClient, signSpy } = createLocalWalletClient()

    const result = await signMaxySellIntent({
      walletClient,
      publicClient,
      terms,
      intent,
    })

    const expectedHash = expectedIntentHash(intent)
    expect(result.intentHash).toBe(expectedHash)
    expect(signSpy).toHaveBeenCalledTimes(1)

    const recovered = await recoverTypedDataAddress({
      domain: {
        name: 'BitcoinIntentSettler',
        version: '6',
        chainId: 8453,
        verifyingContract: BASE_SETTLER,
      },
      types: INTENT_TYPES,
      primaryType: 'Intent',
      message: intent,
      signature: result.signature,
    })
    expect(recovered).toBe(account.address)
  })

  it('signs the prepared wire intent only for the original payer, minimum, and digest', async () => {
    // Payer commitment for bc1qw508…f3t4 (see authorizeMaxySell.unit.spec.ts).
    const intent = makeIntent({
      nonce: (0xc6df5f888373d56300e6efd28d2373f1n << 128n) | 5n,
    })
    const terms = makeTerms()
    const payer = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
    const requested = {
      fromAddress: payer,
      toChainId: terms.chainId,
      toAddress: terms.recipient,
      toTokenAddress: terms.asset,
      fromAmount: String(terms.sats),
      minToAmount: String(terms.minPayout),
    }
    const quote = {
      fromAddress: payer,
      expiresAt: Number(FIXED_NOW_SEC) + 60,
      transactionId: `0x${'ab'.repeat(32)}`,
      intentHash: expectedIntentHash(intent),
      terms: {
        ...terms,
        minPayout: requested.minToAmount,
        sats: requested.fromAmount,
      },
      intent: {
        ...intent,
        satAmount: String(intent.satAmount),
        limitPrice: String(intent.limitPrice),
        startPrice: '0',
        endPrice: '0',
        decayStartTime: '0',
        decayEndTime: '0',
        deadline: String(intent.deadline),
        nonce: String(intent.nonce),
      },
    }
    const { walletClient, signSpy } = createLocalWalletClient()
    const authorize = async (q = quote, approved = requested) =>
      authorizePreparedMaxySell({
        quote: q,
        requested: approved,
        publicClient: createMockPublicClient(),
        walletClient,
      })
    await expect(
      authorize(quote, { ...requested, minToAmount: '0' })
    ).rejects.toThrow(/requested wallets/)
    await expect(
      authorize(quote, { ...requested, fromAmount: '0' })
    ).rejects.toThrow(/requested wallets/)
    await expect(
      authorize({ ...quote, expiresAt: FIXED_NOW_MS })
    ).rejects.toThrow(/before signing/)
    await expect(
      authorize({ ...quote, fromAddress: 'another-payer' })
    ).rejects.toThrow(/requested wallets/)
    await expect(
      authorize({ ...quote, terms: { ...quote.terms, minPayout: '1' } })
    ).rejects.toThrow(/requested wallets/)
    await expect(
      authorize({
        ...quote,
        intent: { ...quote.intent, nonce: String(2n ** 200n) },
      })
    ).rejects.toThrow(/bind the approved payer/)
    await expect(authorize({ ...quote, intentHash: zeroHash })).rejects.toThrow(
      /signing digest/
    )
    await expect(
      authorize({ ...quote, expiresAt: Number(FIXED_NOW_SEC) })
    ).rejects.toThrow(/expired before signing/)
    expect(signSpy).not.toHaveBeenCalled()
    const signed = await authorize()
    expect(signed.intentHash).toBe(quote.intentHash)
    expect(signSpy).toHaveBeenCalledOnce()
  })

  it('discards the signature if the wallet prompt outlasts the signed intent', async () => {
    const { walletClient, signedPayloads } = createJsonRpcWalletClient({
      onPrompt: () => vi.advanceTimersByTime(6000),
    })
    await expect(
      signMaxySellIntent({
        walletClient,
        publicClient: createMockPublicClient(),
        terms: makeTerms(),
        intent: makeIntent({ deadline: FIXED_NOW_SEC + 65n }),
      })
    ).rejects.toThrow(/expired during signing/)
    expect(signedPayloads).toHaveLength(1)
  })

  it('discards the signature when a >60s prompt leaves under 60s to commit', async () => {
    const { walletClient, signedPayloads } = createJsonRpcWalletClient({
      onPrompt: () => vi.advanceTimersByTime(61_000),
    })
    await expect(
      signMaxySellIntent({
        walletClient,
        publicClient: createMockPublicClient(),
        terms: makeTerms(),
        intent: makeIntent({ deadline: FIXED_NOW_SEC + 120n }),
      })
    ).rejects.toThrow(/expired during signing/)
    expect(signedPayloads).toHaveLength(1)
  })

  it.each([61n, 1_830n])(
    'accepts a commit deadline at now+%ss',
    async (offset) => {
      const { walletClient, signSpy } = createLocalWalletClient()
      await signMaxySellIntent({
        walletClient,
        publicClient: createMockPublicClient(),
        terms: makeTerms(),
        intent: makeIntent({ deadline: FIXED_NOW_SEC + offset }),
      })
      expect(signSpy).toHaveBeenCalledOnce()
    }
  )

  it('supports native zeroAddress payout asset and JSON-RPC wallets with pinned domain', async () => {
    const terms = makeTerms({ asset: zeroAddress, minPayout: 10n ** 16n })
    const intent = makeIntent({ asset: zeroAddress })
    const publicClient = createMockPublicClient({
      previewResult: [10n ** 16n, intent.limitPrice],
    })
    const { walletClient, signedPayloads } = createJsonRpcWalletClient()

    const result = await signMaxySellIntent({
      walletClient,
      publicClient,
      terms,
      intent,
    })

    expect(result.intentHash).toBe(expectedIntentHash(intent))
    expect(signedPayloads).toHaveLength(1)
    expect(signedPayloads[0]!.method).toBe('eth_signTypedData_v4')
    const [signer, payloadJson] = signedPayloads[0]!.params as [Address, string]
    expect(signer.toLowerCase()).toBe(account.address.toLowerCase())
    const payload = JSON.parse(payloadJson)
    expect(payload.domain).toEqual({
      name: 'BitcoinIntentSettler',
      version: '6',
      chainId: 8453,
      verifyingContract: BASE_SETTLER.toLowerCase(),
    })
    expect(payload.primaryType).toBe('Intent')
  })

  it('matches the official Maxy Base EIP-712 intent hash vector', () => {
    const officialVectorHash = hashTypedData({
      domain: {
        name: 'BitcoinIntentSettler',
        version: '6',
        chainId: 8453,
        verifyingContract: BASE_SETTLER,
      },
      types: INTENT_TYPES,
      primaryType: 'Intent',
      message: {
        side: 0,
        maker: '0x000000000000000000000000000000000000dEaD',
        asset: zeroAddress,
        scriptHash: SCRIPT_HASH,
        satAmount: 30_000n,
        designatedFiller: zeroAddress,
        pricingMode: 0,
        limitPrice: 300_000_000_000n,
        startPrice: 0n,
        endPrice: 0n,
        decayStartTime: 0n,
        decayEndTime: 0n,
        slippageBps: 0,
        oracleDiscountBps: 0,
        bondBps: 100,
        requiredConfirmations: 1,
        settlementTimeoutBlocks: 36,
        deadline: 1_767_232_800n,
        nonce: 1n,
        oracleConfigHash: zeroHash,
      },
    })
    expect(officialVectorHash).toBe(
      '0x97fb82446dd517870e9f62275c724ede83ad18a6c9147d3e743b506afa769ae9'
    )
  })

  it('rejects unsupported chains without signing', async () => {
    const publicClient = createMockPublicClient()
    const { walletClient, signSpy } = createLocalWalletClient()

    await expect(
      signMaxySellIntent({
        walletClient,
        publicClient,
        terms: makeTerms({ chainId: 1 }),
        intent: makeIntent(),
      })
    ).rejects.toThrow(/Unsupported Maxy sell chainId/i)

    expect(signSpy).not.toHaveBeenCalled()
  })

  it('rejects wrong publicClient or walletClient chain (configured or live RPC) without signing', async () => {
    const terms = makeTerms({ chainId: 8453 })
    const intent = makeIntent()

    // Configured wrong publicClient chain
    {
      const publicClient = createMockPublicClient({ chain: arbitrum })
      const { walletClient, signSpy } = createLocalWalletClient({ chain: base })
      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/Public client chain/i)
      expect(signSpy).not.toHaveBeenCalled()
    }

    // Configured wrong walletClient chain
    {
      const publicClient = createMockPublicClient({ chain: base })
      const { walletClient, signSpy } = createLocalWalletClient({
        chain: arbitrum,
      })
      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/Wallet client chain/i)
      expect(signSpy).not.toHaveBeenCalled()
    }

    // Live RPC wrong publicClient chainId
    {
      const publicClient = createMockPublicClient({
        chain: base,
        rpcChainId: 42161,
      })
      const { walletClient, signSpy } = createLocalWalletClient({ chain: base })
      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/Public client RPC chainId/i)
      expect(signSpy).not.toHaveBeenCalled()
    }

    // Live RPC wrong walletClient chainId
    {
      const publicClient = createMockPublicClient({ chain: base })
      const { walletClient, signSpy } = createLocalWalletClient({
        chain: base,
        rpcChainId: 42161,
      })
      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/Wallet client RPC chainId/i)
      expect(signSpy).not.toHaveBeenCalled()
    }
  })

  it('rejects when on-chain hashIntent disagrees with independently computed pinned domain digest (wrong domain) without signing', async () => {
    const terms = makeTerms()
    const intent = makeIntent()
    const wrongDomainHash = expectedIntentHash(intent, { version: '5' })
    const publicClient = createMockPublicClient({
      hashIntentResult: wrongDomainHash,
    })
    const { walletClient, signSpy } = createLocalWalletClient()

    await expect(
      signMaxySellIntent({ walletClient, publicClient, terms, intent })
    ).rejects.toThrow(/hashIntent does not match/i)

    expect(signSpy).not.toHaveBeenCalled()
  })

  it('ignores partner-injected domain/types/method properties on intent and signs only the pinned domain', async () => {
    const terms = makeTerms()
    const poisonedIntent = {
      ...makeIntent(),
      domain: {
        name: 'AttackerSettler',
        version: '99',
        chainId: 1,
        verifyingContract: OTHER_ADDRESS,
      },
      types: { Permit: [{ name: 'spender', type: 'address' }] },
      primaryType: 'Permit',
      method: 'personal_sign',
    } as MaxySellIntent
    const publicClient = createMockPublicClient()
    const { walletClient, signedPayloads } = createJsonRpcWalletClient()

    const result = await signMaxySellIntent({
      walletClient,
      publicClient,
      terms,
      intent: poisonedIntent,
    })

    expect(result.intentHash).toBe(expectedIntentHash(makeIntent()))
    expect(signedPayloads).toHaveLength(1)
    expect(signedPayloads[0]!.method).toBe('eth_signTypedData_v4')
    const [, raw] = signedPayloads[0]!.params as [Address, string]
    const parsed = JSON.parse(raw)
    expect(parsed.domain.verifyingContract.toLowerCase()).toBe(
      BASE_SETTLER.toLowerCase()
    )
    expect(parsed.primaryType).toBe('Intent')
    expect(parsed.message.domain).toBeUndefined()
  })

  it('rejects bad intent fields and mismatched terms without signing', async () => {
    const cases: Array<{
      name: string
      terms?: Partial<MaxySellTerms>
      intent?: Partial<MaxySellIntent>
    }> = [
      { name: 'BUY side (0)', intent: { side: 0 } },
      { name: 'wrong maker', intent: { maker: OTHER_ADDRESS } },
      { name: 'wrong asset', intent: { asset: OTHER_ADDRESS } },
      { name: 'wrong satAmount', intent: { satAmount: 49_999n } },
      {
        name: 'wrong scriptHash',
        intent: {
          scriptHash:
            '0x1111111111111111111111111111111111111111111111111111111111111111',
        },
      },
      { name: 'zero scriptHash in terms', terms: { scriptHash: zeroHash } },
      { name: 'DUTCH pricingMode', intent: { pricingMode: 1 } },
      { name: 'ORACLE pricingMode', intent: { pricingMode: 2 } },
      { name: 'non-zero startPrice', intent: { startPrice: 1n } },
      { name: 'non-zero endPrice', intent: { endPrice: 1n } },
      { name: 'non-zero decayStartTime', intent: { decayStartTime: 1n } },
      { name: 'non-zero decayEndTime', intent: { decayEndTime: 1n } },
      { name: 'non-zero slippageBps', intent: { slippageBps: 50 } },
      { name: 'non-zero oracleDiscountBps', intent: { oracleDiscountBps: 1 } },
      {
        name: 'non-zero oracleConfigHash',
        intent: {
          oracleConfigHash:
            '0x2222222222222222222222222222222222222222222222222222222222222222',
        },
      },
      { name: 'zero limitPrice', intent: { limitPrice: 0n } },
      { name: 'expired deadline', intent: { deadline: FIXED_NOW_SEC } },
      {
        name: 'deadline at now+60s',
        intent: { deadline: FIXED_NOW_SEC + 60n },
      },
      {
        name: 'excessive deadline',
        intent: { deadline: FIXED_NOW_SEC + 1_831n },
      },
      { name: 'invalid bondBps', intent: { bondBps: 501 } },
      { name: 'zero confirmations', intent: { requiredConfirmations: 0 } },
      {
        name: 'too many confirmations',
        intent: { requiredConfirmations: 7, settlementTimeoutBlocks: 36 },
      },
      { name: 'timeout above 144', intent: { settlementTimeoutBlocks: 145 } },
      { name: 'unsafe bondBps', intent: { bondBps: 1.5 } },
      {
        name: 'requiredConfirmations > settlementTimeoutBlocks',
        intent: { requiredConfirmations: 40, settlementTimeoutBlocks: 36 },
      },
    ]

    for (const testCase of cases) {
      const publicClient = createMockPublicClient()
      const { walletClient, signSpy } = createLocalWalletClient()

      await expect(
        signMaxySellIntent({
          walletClient,
          publicClient,
          terms: makeTerms(testCase.terms),
          intent: makeIntent(testCase.intent),
        }),
        `Expected rejection for case: ${testCase.name}`
      ).rejects.toThrow()

      expect(signSpy).not.toHaveBeenCalled()
    }
  })

  it('rejects when wallet account does not match approved recipient without signing', async () => {
    const terms = makeTerms({ recipient: OTHER_ADDRESS })
    const intent = makeIntent({ maker: OTHER_ADDRESS })
    const publicClient = createMockPublicClient()
    const { walletClient, signSpy } = createLocalWalletClient()

    await expect(
      signMaxySellIntent({ walletClient, publicClient, terms, intent })
    ).rejects.toThrow(/Wallet account does not match/i)

    expect(signSpy).not.toHaveBeenCalled()
  })

  it('rejects when on-chain previewSettlementAmount is below minPayout or price mismatches without signing', async () => {
    const terms = makeTerms({ minPayout: 50_000_000n })
    const intent = makeIntent()

    // Below minPayout by 1 unit
    {
      const publicClient = createMockPublicClient({
        previewResult: [49_999_999n, intent.limitPrice],
      })
      const { walletClient, signSpy } = createLocalWalletClient()

      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/below approved minPayout/i)

      expect(signSpy).not.toHaveBeenCalled()
    }

    // Price mismatch
    {
      const publicClient = createMockPublicClient({
        previewResult: [50_000_000n, intent.limitPrice - 1n],
      })
      const { walletClient, signSpy } = createLocalWalletClient()

      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/preview price does not match/i)

      expect(signSpy).not.toHaveBeenCalled()
    }
  })

  it('snapshots mutable intent fields before awaits so mid-flight mutation cannot alter the signed intent', async () => {
    const terms = makeTerms()
    const mutableIntent = { ...makeIntent() }
    const expectedHash = expectedIntentHash(mutableIntent)

    const publicClient = createMockPublicClient({
      onEthCall: () => {
        mutableIntent.satAmount = 999_999n
        mutableIntent.limitPrice = 1n
        mutableIntent.maker = OTHER_ADDRESS
      },
    })
    const { walletClient } = createLocalWalletClient()

    const result = await signMaxySellIntent({
      walletClient,
      publicClient,
      terms,
      intent: mutableIntent,
    })

    expect(result.intentHash).toBe(expectedHash)
    const recovered = await recoverTypedDataAddress({
      domain: {
        name: 'BitcoinIntentSettler',
        version: '6',
        chainId: 8453,
        verifyingContract: BASE_SETTLER,
      },
      types: INTENT_TYPES,
      primaryType: 'Intent',
      message: makeIntent(),
      signature: result.signature,
    })
    expect(recovered).toBe(account.address)
  })

  it('rejects if deadline expires while on-chain checks are in flight without signing', async () => {
    const terms = makeTerms()
    const intent = makeIntent({ deadline: FIXED_NOW_SEC + 65n })
    const publicClient = createMockPublicClient({
      onEthCall: () => {
        vi.advanceTimersByTime(10_000)
      },
    })
    const { walletClient, signSpy } = createLocalWalletClient()

    await expect(
      signMaxySellIntent({ walletClient, publicClient, terms, intent })
    ).rejects.toThrow(/deadline has expired/i)

    expect(signSpy).not.toHaveBeenCalled()
  })

  it('rejects empty wallet signature', async () => {
    const terms = makeTerms()
    const intent = makeIntent()
    const publicClient = createMockPublicClient()
    const { walletClient } = createJsonRpcWalletClient({ signature: '0x' })

    await expect(
      signMaxySellIntent({ walletClient, publicClient, terms, intent })
    ).rejects.toThrow(/valid signature/i)
  })

  it('enforces settlementTimeoutBlocks >= requiredConfirmations + payment margin + pre-payment slack', async () => {
    const terms = makeTerms()
    const publicClient = createMockPublicClient()
    const { walletClient, signSpy } = createLocalWalletClient()

    // Exactly 1 block short of the signing minimum -> reject without signing.
    // Signing needs MIN_PRE_PAYMENT_SLACK_BLOCKS more than paying, so Bitcoin
    // blocks mined before the payment do not close the window.
    await expect(
      signMaxySellIntent({
        walletClient,
        publicClient,
        terms,
        intent: makeIntent({
          requiredConfirmations: 2,
          settlementTimeoutBlocks:
            2 +
            MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS +
            MIN_PRE_PAYMENT_SLACK_BLOCKS -
            1,
        }),
      })
    ).rejects.toThrow(/settlementTimeoutBlocks/i)
    expect(signSpy).not.toHaveBeenCalled()

    // Exactly at the signing minimum -> accepted
    const validIntent = makeIntent({
      requiredConfirmations: 2,
      settlementTimeoutBlocks:
        2 +
        MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS +
        MIN_PRE_PAYMENT_SLACK_BLOCKS,
    })
    const result = await signMaxySellIntent({
      walletClient,
      publicClient,
      terms,
      intent: validIntent,
    })
    expect(result.intentHash).toBe(expectedIntentHash(validIntent))
    expect(signSpy).toHaveBeenCalledTimes(1)
  })

  it('passes canonical SELL intent, zero OracleConfig, and 0n limitExecutionPrice18 to previewSettlementAmount', async () => {
    const terms = makeTerms()
    const intent = makeIntent()
    let capturedArgs: readonly unknown[] | undefined
    const publicClient = createMockPublicClient({
      onPreviewCall: (args) => {
        capturedArgs = args
      },
    })
    const { walletClient } = createLocalWalletClient()

    await signMaxySellIntent({ walletClient, publicClient, terms, intent })

    expect(capturedArgs).toEqual([
      intent,
      {
        feeds: [zeroAddress, zeroAddress, zeroAddress],
        feedCount: 0,
        maxAge: 0n,
      },
      0n,
    ])
  })

  it('rejects EOA signature signed by a different key, for a different hash, or with non-65-byte length', async () => {
    const terms = makeTerms()
    const intent = makeIntent()
    const publicClient = createMockPublicClient({ makerCode: '0x' })

    // Wrong signer key
    const wrongKeySig = await OTHER_ACCOUNT.signTypedData({
      domain: {
        name: 'BitcoinIntentSettler',
        version: '6',
        chainId: 8453,
        verifyingContract: BASE_SETTLER,
      },
      types: INTENT_TYPES,
      primaryType: 'Intent',
      message: intent,
    })
    {
      const { walletClient } = createJsonRpcWalletClient({
        signature: wrongKeySig,
      })
      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/does not recover to approved maker/i)
    }

    // Correct key, wrong domain/hash
    const wrongDomainSig = await account.signTypedData({
      domain: {
        name: 'BitcoinIntentSettler',
        version: '5',
        chainId: 8453,
        verifyingContract: BASE_SETTLER,
      },
      types: INTENT_TYPES,
      primaryType: 'Intent',
      message: intent,
    })
    {
      const { walletClient } = createJsonRpcWalletClient({
        signature: wrongDomainSig,
      })
      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/does not recover to approved maker/i)
    }

    // Non-65-byte signature for EOA
    {
      const { walletClient } = createJsonRpcWalletClient({
        signature: `0x${'11'.repeat(64)}` as Hex,
      })
      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/must be 65 bytes/i)
    }

    // Bare recovery id v (0/1) is normalized to 27/28 before it is returned
    {
      const validSig = await privateKeyToAccount(
        TEST_PRIVATE_KEY
      ).signTypedData({
        domain: {
          name: 'BitcoinIntentSettler',
          version: '6',
          chainId: 8453,
          verifyingContract: BASE_SETTLER,
        },
        types: INTENT_TYPES,
        primaryType: 'Intent',
        message: intent,
      })
      const vByte = Number.parseInt(validSig.slice(130, 132), 16)
      const sigV01 =
        `${validSig.slice(0, 130)}${(vByte - 27).toString(16).padStart(2, '0')}` as Hex
      const { walletClient } = createJsonRpcWalletClient({ signature: sigV01 })
      const normalized = await signMaxySellIntent({
        walletClient,
        publicClient,
        terms,
        intent,
      })
      expect(normalized.signature).toBe(validSig)

      // Any other v is still rejected
      const { walletClient: badVWallet } = createJsonRpcWalletClient({
        signature: `${validSig.slice(0, 130)}1d` as Hex,
      })
      await expect(
        signMaxySellIntent({
          walletClient: badVWallet,
          publicClient,
          terms,
          intent,
        })
      ).rejects.toThrow(/canonical EIP-2/i)

      // High-s malleable signature rejected (OpenZeppelin ECDSA.tryRecover rejects it on-chain)
      const secp256k1N =
        0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n
      const sHigh = (secp256k1N - BigInt(`0x${validSig.slice(66, 130)}`))
        .toString(16)
        .padStart(64, '0')
      const vFlipped = (vByte === 27 ? 28 : 27).toString(16)
      const sigHighS = `${validSig.slice(0, 66)}${sHigh}${vFlipped}` as Hex
      const { walletClient: highSWallet } = createJsonRpcWalletClient({
        signature: sigHighS,
      })
      await expect(
        signMaxySellIntent({
          walletClient: highSWallet,
          publicClient,
          terms,
          intent,
        })
      ).rejects.toThrow(/canonical EIP-2/i)
    }
  })

  it('fails fast on expired or mismatched preparedQuote before any RPC or wallet call', async () => {
    const terms = makeTerms()
    const intent = makeIntent()
    const rpcSpy = vi.fn()
    const publicClient = {
      chain: base,
      transport: { type: 'custom' },
      request: rpcSpy,
    } as unknown as Client
    const { walletClient, signSpy } = createLocalWalletClient()

    await expect(
      signMaxySellIntent({
        walletClient,
        publicClient,
        terms,
        intent,
        preparedQuote: {
          intentHash: expectedIntentHash(intent),
          expiresAt: Math.floor(Date.now() / 1000) - 1,
        },
      })
    ).rejects.toThrow(/expired before signing/i)
    expect(rpcSpy).not.toHaveBeenCalled()
    expect(signSpy).not.toHaveBeenCalled()
  })

  it('verifies smart contract wallet signatures via EIP-1271 isValidSignature', async () => {
    const terms = makeTerms()
    const intent = makeIntent()
    const contractSig = `0x${'ab'.repeat(85)}` as Hex

    // Valid EIP-1271 magic value
    {
      const publicClient = createMockPublicClient({
        makerCode: '0x6000',
        erc1271Result: '0x1626ba7e',
      })
      const { walletClient } = createJsonRpcWalletClient({
        signature: contractSig,
      })
      const result = await signMaxySellIntent({
        walletClient,
        publicClient,
        terms,
        intent,
      })
      expect(result.signature).toBe(contractSig)
      expect(result.intentHash).toBe(expectedIntentHash(intent))
    }

    // Invalid EIP-1271 magic value
    {
      const publicClient = createMockPublicClient({
        makerCode: '0x6000',
        erc1271Result: '0xffffffff',
      })
      const { walletClient } = createJsonRpcWalletClient({
        signature: contractSig,
      })
      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/EIP-1271 magic value/i)
    }

    // Contract without EIP-1271 (reverts)
    {
      const publicClient = createMockPublicClient({
        makerCode: '0x6000',
        erc1271Result: new Error('execution reverted'),
      })
      const { walletClient } = createJsonRpcWalletClient({
        signature: contractSig,
      })
      await expect(
        signMaxySellIntent({ walletClient, publicClient, terms, intent })
      ).rejects.toThrow(/EIP-1271 isValidSignature verification/i)
    }
  })
})
