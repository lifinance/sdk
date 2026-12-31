import {
  type Address,
  type Chain,
  createPublicClient,
  custom,
  type EIP1193RequestFn,
  encodeFunctionResult,
  type Hex,
  numberToHex,
  zeroAddress,
  zeroHash,
} from 'viem'
import { arbitrum, base } from 'viem/chains'
import { describe, expect, it } from 'vitest'
import {
  MAXY_SETTLERS,
  type MaxySellTerms,
  MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS,
} from './maxySellTerms.js'
import { verifyMaxySellLock } from './verifyMaxySellLock.js'

const COMMITMENTS_ABI = [
  {
    name: 'commitments',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'intentHash', type: 'bytes32' }],
    outputs: [
      { name: 'state', type: 'uint8' },
      { name: 'side', type: 'uint8' },
      { name: 'maker', type: 'address' },
      { name: 'filler', type: 'address' },
      { name: 'asset', type: 'address' },
      { name: 'bondToken', type: 'address' },
      { name: 'scriptHash', type: 'bytes32' },
      { name: 'usageKey', type: 'bytes32' },
      { name: 'satAmount', type: 'uint64' },
      { name: 'settlementAmount', type: 'uint256' },
      { name: 'bondAmount', type: 'uint256' },
      { name: 'btcCommitHeight', type: 'uint40' },
      { name: 'btcDeadline', type: 'uint40' },
      { name: 'requiredConfirmations', type: 'uint16' },
    ],
  },
] as const

type CommitmentFields = {
  state: number
  side: number
  maker: Address
  filler: Address
  asset: Address
  bondToken: Address
  scriptHash: Hex
  usageKey: Hex
  satAmount: bigint
  settlementAmount: bigint
  bondAmount: bigint
  btcCommitHeight: number
  btcDeadline: number
  requiredConfirmations: number
}

const ORDER_HASH: Hex =
  '0x97fb82446dd517870e9f62275c724ede83ad18a6c9147d3e743b506afa769ae9'
const RECIPIENT: Address = '0x1111111111111111111111111111111111111111'
const FILLER: Address = '0x36E6B9FC60c90700359c7d4A44eb3fafb0837dA7'
const ALT_FILLER: Address = '0xEd500b2dB269d5e2d798651Ea07e1cf338ECb150'
const USDC_BASE: Address = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
const SCRIPT_HASH: Hex =
  '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const USAGE_KEY: Hex =
  '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

const BASE_TERMS: MaxySellTerms = {
  chainId: 8453,
  recipient: RECIPIENT,
  asset: USDC_BASE,
  minPayout: 100_000_000n,
  sats: 100_000n,
  scriptHash: SCRIPT_HASH,
}

const BASE_COMMITMENT: CommitmentFields = {
  state: 1, // COMMITTED
  side: 1, // SELL
  maker: RECIPIENT,
  filler: FILLER,
  asset: USDC_BASE,
  bondToken: USDC_BASE,
  scriptHash: SCRIPT_HASH,
  usageKey: USAGE_KEY,
  satAmount: 100_000n,
  settlementAmount: 100_000_000n,
  bondAmount: 1_000_000n,
  btcCommitHeight: 900_000,
  btcDeadline: 900_036,
  requiredConfirmations: 2,
}

const BITCOIN_HEIGHT = 900_002

type RecordedEthCall = {
  to: string
  data: Hex
  blockTag: string
}

const encodeCommitment = (fields: CommitmentFields): Hex =>
  encodeFunctionResult({
    abi: COMMITMENTS_ABI,
    functionName: 'commitments',
    result: [
      fields.state,
      fields.side,
      fields.maker,
      fields.filler,
      fields.asset,
      fields.bondToken,
      fields.scriptHash,
      fields.usageKey,
      fields.satAmount,
      fields.settlementAmount,
      fields.bondAmount,
      fields.btcCommitHeight,
      fields.btcDeadline,
      fields.requiredConfirmations,
    ],
  })

const createMockPublicClient = ({
  rpcChainId = 8453,
  clientChain = base,
  commitment = BASE_COMMITMENT,
  finalizedCommitment,
  latestCommitment,
  rejectFinalized = false,
}: {
  rpcChainId?: number
  clientChain?: Chain | undefined
  commitment?: Partial<CommitmentFields>
  finalizedCommitment?: Partial<CommitmentFields>
  latestCommitment?: Partial<CommitmentFields>
  rejectFinalized?: boolean
} = {}) => {
  const ethCalls: RecordedEthCall[] = []
  const finalizedEncoded = encodeCommitment({
    ...BASE_COMMITMENT,
    ...commitment,
    ...finalizedCommitment,
  })
  const latestEncoded = encodeCommitment({
    ...BASE_COMMITMENT,
    ...commitment,
    ...latestCommitment,
  })

  const request = (async ({ method, params }) => {
    if (method === 'eth_chainId') {
      return numberToHex(rpcChainId)
    }
    if (method === 'eth_call') {
      const [tx, blockTag] = params as [{ to: string; data: Hex }, string]
      ethCalls.push({ to: tx.to, data: tx.data, blockTag })
      if (blockTag === 'finalized') {
        if (rejectFinalized) {
          throw new Error('unsupported block tag: finalized')
        }
        return finalizedEncoded
      }
      if (blockTag === 'latest') {
        return latestEncoded
      }
      throw new Error(`Unexpected blockTag: ${blockTag}`)
    }
    throw new Error(`Unexpected RPC method: ${method}`)
  }) as EIP1193RequestFn

  const publicClient = createPublicClient({
    chain: clientChain,
    transport: custom({ request }),
  })

  return { publicClient, ethCalls }
}

describe('verifyMaxySellLock', () => {
  it('accepts a valid commitment present and matching at both finalized and latest on a pinned settler', async () => {
    const { publicClient, ethCalls } = createMockPublicClient()

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).resolves.toBeUndefined()

    expect(ethCalls).toHaveLength(2)
    expect(ethCalls.map((c) => c.blockTag).sort()).toEqual([
      'finalized',
      'latest',
    ])
    for (const call of ethCalls) {
      expect(call.to.toLowerCase()).toBe(MAXY_SETTLERS[8453]?.toLowerCase())
    }
  })

  it('issues finalized and latest commitment RPC reads in parallel', async () => {
    const encoded = encodeCommitment(BASE_COMMITMENT)
    const pendingResolvers: Array<() => void> = []
    let maxInFlight = 0
    let inFlight = 0

    const request = (async ({ method }) => {
      if (method === 'eth_chainId') {
        return numberToHex(8453)
      }
      if (method === 'eth_call') {
        inFlight += 1
        maxInFlight = Math.max(maxInFlight, inFlight)
        const { promise, resolve } = Promise.withResolvers<void>()
        pendingResolvers.push(() => {
          inFlight -= 1
          resolve()
        })
        if (pendingResolvers.length === 2) {
          for (const done of pendingResolvers) {
            done()
          }
        }
        await promise
        return encoded
      }
      throw new Error(`Unexpected RPC method: ${method}`)
    }) as EIP1193RequestFn

    const publicClient = createPublicClient({
      chain: base,
      transport: custom({ request }),
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).resolves.toBeUndefined()
    expect(maxInFlight).toBe(2)
  })

  it('accepts native asset (zeroAddress), higher settlementAmount, and case-insensitive hex/addresses', async () => {
    const terms: MaxySellTerms = {
      ...BASE_TERMS,
      asset: zeroAddress,
      recipient: RECIPIENT.toUpperCase().replace('0X', '0x') as Address,
      scriptHash: SCRIPT_HASH.toUpperCase().replace('0X', '0x') as Hex,
    }
    const { publicClient } = createMockPublicClient({
      commitment: {
        asset: zeroAddress,
        settlementAmount: BASE_TERMS.minPayout + 500n,
      },
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, terms, BITCOIN_HEIGHT)
    ).resolves.toBeUndefined()
  })

  it('accepts when remaining Bitcoin blocks exactly equals confirmations + safety margin', async () => {
    const exactBoundaryHeight =
      BASE_COMMITMENT.btcDeadline -
      (BASE_COMMITMENT.requiredConfirmations +
        MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS)
    const { publicClient } = createMockPublicClient()

    await expect(
      verifyMaxySellLock(
        publicClient,
        ORDER_HASH,
        BASE_TERMS,
        exactBoundaryHeight
      )
    ).resolves.toBeUndefined()
  })

  it('fails closed when RPC does not support finalized blockTag', async () => {
    const { publicClient } = createMockPublicClient({ rejectFinalized: true })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/finalized/)
  })

  it('rejects unfinalized latest-only commitment (NONE at finalized, COMMITTED at latest)', async () => {
    const { publicClient } = createMockPublicClient({
      finalizedCommitment: { state: 0 },
      latestCommitment: { state: 1 },
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/\(finalized\) is not COMMITTED/)
  })

  it.each([
    ['FILLED', 2],
    ['SLASHED', 3],
    ['REFUNDED', 4],
  ])(
    'rejects stale finalized commitment when latest moved to terminal state %s (%i)',
    async (_label, latestState) => {
      const { publicClient } = createMockPublicClient({
        finalizedCommitment: { state: 1 },
        latestCommitment: { state: latestState },
      })

      await expect(
        verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
      ).rejects.toThrow(/\(latest\) is not COMMITTED/)
    }
  )

  it.each([
    ['filler', { filler: ALT_FILLER }],
    ['settlementAmount', { settlementAmount: BASE_TERMS.minPayout + 1n }],
    ['btcDeadline', { btcDeadline: BASE_COMMITMENT.btcDeadline + 1 }],
  ])(
    'rejects when %s differs between finalized and latest',
    async (_field, latestDiff) => {
      const { publicClient } = createMockPublicClient({
        latestCommitment: latestDiff,
      })

      await expect(
        verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
      ).rejects.toThrow(/mismatch between finalized and latest/)
    }
  )

  it('rejects unsupported chainId not in MAXY_SETTLERS', async () => {
    const { publicClient, ethCalls } = createMockPublicClient({
      rpcChainId: 1,
      clientChain: undefined,
    })

    await expect(
      verifyMaxySellLock(
        publicClient,
        ORDER_HASH,
        { ...BASE_TERMS, chainId: 1 },
        BITCOIN_HEIGHT
      )
    ).rejects.toThrow(/Unsupported Maxy sell chainId/)
    expect(ethCalls).toHaveLength(0)
  })

  it('rejects when publicClient.chain mismatches terms.chainId', async () => {
    const { publicClient, ethCalls } = createMockPublicClient({
      rpcChainId: 8453,
      clientChain: arbitrum,
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/PublicClient chainId mismatch/)
    expect(ethCalls).toHaveLength(0)
  })

  it('rejects when RPC eth_chainId mismatches terms.chainId even if client chain matches', async () => {
    const { publicClient, ethCalls } = createMockPublicClient({
      rpcChainId: 42161,
      clientChain: base,
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/RPC chainId mismatch/)
    expect(ethCalls).toHaveLength(0)
  })

  it.each([
    ['NONE', 0],
    ['FILLED', 2],
    ['SLASHED', 3],
    ['REFUNDED', 4],
  ])('rejects non-COMMITTED state %s (%i)', async (_label, state) => {
    const { publicClient } = createMockPublicClient({ commitment: { state } })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/not COMMITTED/)
  })

  it('rejects BUY side (0)', async () => {
    const { publicClient } = createMockPublicClient({ commitment: { side: 0 } })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/not SELL/)
  })

  it('rejects zero filler', async () => {
    const { publicClient } = createMockPublicClient({
      commitment: { filler: zeroAddress },
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/zero filler/)
  })

  it('rejects maker mismatch', async () => {
    const { publicClient } = createMockPublicClient({
      commitment: {
        maker: '0x2222222222222222222222222222222222222222',
      },
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/maker mismatch/)
  })

  it('rejects asset mismatch', async () => {
    const { publicClient } = createMockPublicClient({
      commitment: {
        asset: '0x3333333333333333333333333333333333333333',
      },
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/asset mismatch/)
  })

  it('rejects satAmount mismatch', async () => {
    const { publicClient } = createMockPublicClient({
      commitment: { satAmount: BASE_TERMS.sats + 1n },
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/satAmount mismatch/)
  })

  it('rejects scriptHash mismatch', async () => {
    const { publicClient } = createMockPublicClient({
      commitment: {
        scriptHash:
          '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      },
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/scriptHash mismatch/)
  })

  it('rejects settlementAmount below minPayout', async () => {
    const { publicClient } = createMockPublicClient({
      commitment: { settlementAmount: BASE_TERMS.minPayout - 1n },
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/below minPayout/)
  })

  it('rejects expired Bitcoin window', async () => {
    const { publicClient } = createMockPublicClient()

    await expect(
      verifyMaxySellLock(
        publicClient,
        ORDER_HASH,
        BASE_TERMS,
        BASE_COMMITMENT.btcDeadline
      )
    ).rejects.toThrow(/expired or imminent/)
  })

  it('rejects imminent Bitcoin window (1 block inside safety margin)', async () => {
    const imminentHeight =
      BASE_COMMITMENT.btcDeadline -
      (BASE_COMMITMENT.requiredConfirmations +
        MIN_BITCOIN_WINDOW_SAFETY_MARGIN_BLOCKS) +
      1
    const { publicClient } = createMockPublicClient()

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, imminentHeight)
    ).rejects.toThrow(/expired or imminent/)
  })

  it('rejects stale Bitcoin node height behind btcCommitHeight', async () => {
    const { publicClient } = createMockPublicClient()

    await expect(
      verifyMaxySellLock(
        publicClient,
        ORDER_HASH,
        BASE_TERMS,
        BASE_COMMITMENT.btcCommitHeight - 1
      )
    ).rejects.toThrow(/behind commitment .* btcCommitHeight/)
  })

  it('rejects invalid requiredConfirmations (0)', async () => {
    const { publicClient } = createMockPublicClient({
      commitment: { requiredConfirmations: 0 },
    })

    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/requiredConfirmations/)
  })

  it('rejects non-bigint runtime values for minPayout and sats before any RPC call', async () => {
    const { publicClient, ethCalls } = createMockPublicClient()

    for (const invalidValue of [undefined, Number.NaN, 100, '100']) {
      await expect(
        verifyMaxySellLock(
          publicClient,
          ORDER_HASH,
          { ...BASE_TERMS, minPayout: invalidValue as unknown as bigint },
          BITCOIN_HEIGHT
        )
      ).rejects.toThrow(/Invalid Maxy sell minPayout/)

      await expect(
        verifyMaxySellLock(
          publicClient,
          ORDER_HASH,
          { ...BASE_TERMS, sats: invalidValue as unknown as bigint },
          BITCOIN_HEIGHT
        )
      ).rejects.toThrow(/Invalid Maxy sell sats/)
    }

    expect(ethCalls).toHaveLength(0)
  })

  it('rejects malformed caller inputs before making any RPC call', async () => {
    const { publicClient, ethCalls } = createMockPublicClient()

    await expect(
      verifyMaxySellLock(publicClient, zeroHash, BASE_TERMS, BITCOIN_HEIGHT)
    ).rejects.toThrow(/Invalid Maxy orderHash/)
    await expect(
      verifyMaxySellLock(
        publicClient,
        ORDER_HASH,
        { ...BASE_TERMS, recipient: zeroAddress },
        BITCOIN_HEIGHT
      )
    ).rejects.toThrow(/Invalid Maxy sell recipient/)
    await expect(
      verifyMaxySellLock(
        publicClient,
        ORDER_HASH,
        { ...BASE_TERMS, minPayout: 0n },
        BITCOIN_HEIGHT
      )
    ).rejects.toThrow(/Invalid Maxy sell minPayout/)
    await expect(
      verifyMaxySellLock(
        publicClient,
        ORDER_HASH,
        { ...BASE_TERMS, sats: 0n },
        BITCOIN_HEIGHT
      )
    ).rejects.toThrow(/Invalid Maxy sell sats/)
    await expect(
      verifyMaxySellLock(
        publicClient,
        ORDER_HASH,
        { ...BASE_TERMS, scriptHash: zeroHash },
        BITCOIN_HEIGHT
      )
    ).rejects.toThrow(/Invalid Maxy sell scriptHash/)
    await expect(
      verifyMaxySellLock(publicClient, ORDER_HASH, BASE_TERMS, 0)
    ).rejects.toThrow(/Invalid Bitcoin height/)

    expect(ethCalls).toHaveLength(0)
  })
})
