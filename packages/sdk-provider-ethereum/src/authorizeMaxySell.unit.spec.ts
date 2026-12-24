import { type Client, type Hex, keccak256, zeroAddress } from 'viem'
import { expect, it, vi } from 'vitest'
import { authorizeMaxySell } from './authorizeMaxySell.js'
import {
  type MaxySellIntent,
  signMaxySellIntent,
} from './signMaxySellIntent.js'
import { verifyMaxySellLock } from './verifyMaxySellLock.js'

vi.mock('./signMaxySellIntent.js', () => ({ signMaxySellIntent: vi.fn() }))
vi.mock('./verifyMaxySellLock.js', () => ({ verifyMaxySellLock: vi.fn() }))

// keccak256(MAXY_BTC_PAYER_V1 || 0014751e76e8199196d454941c45d1b3a323f1433bd6)[0:16]
const PAYER = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
const BOUND_NONCE = (0xc6df5f888373d56300e6efd28d2373f1n << 128n) | 7n

it('pins the signed hash and original user terms through the second wallet handoff', async () => {
  const script = Uint8Array.of(0, 20, ...new Uint8Array(20).fill(1))
  const terms = {
    chainId: 8453,
    recipient: zeroAddress,
    asset: zeroAddress,
    minPayout: 10n,
    sats: 2000n,
    scriptHash: keccak256(script),
  }
  const hash: Hex = '0x1234'
  vi.mocked(signMaxySellIntent).mockResolvedValue({
    intentHash: hash,
    signature: '0x12',
  })
  const client = {} as Client
  const pending = authorizeMaxySell({
    terms,
    publicClient: client,
    walletClient: client,
    payerAddress: PAYER,
    intent: { nonce: BOUND_NONCE } as MaxySellIntent,
  })
  terms.minPayout = 0n
  const authorization = await pending
  await expect(
    authorization.verifyPayoutLock(
      Uint8Array.of(0, 20, ...new Uint8Array(20).fill(9)),
      900000
    )
  ).rejects.toThrow('Deposit script')
  expect(verifyMaxySellLock).not.toHaveBeenCalled()
  await authorization.verifyPayoutLock(script, 900000)
  expect(verifyMaxySellLock).toHaveBeenCalledWith(
    client,
    hash,
    expect.objectContaining({ minPayout: 10n }),
    900000
  )
})

it('rejects an unsupported payer before the receiving wallet signs', async () => {
  vi.clearAllMocks()
  await expect(
    authorizeMaxySell({
      payerAddress: 'not-a-bitcoin-wallet',
      publicClient: {} as Client,
      walletClient: {} as Client,
      intent: {} as MaxySellIntent,
      terms: {
        chainId: 8453,
        recipient: zeroAddress,
        asset: zeroAddress,
        minPayout: 10n,
        sats: 1n,
        scriptHash: keccak256(new Uint8Array()),
      },
    })
  ).rejects.toThrow('mainnet P2WPKH')
  expect(signMaxySellIntent).not.toHaveBeenCalled()
})

const TERMS = {
  chainId: 8453,
  recipient: zeroAddress,
  asset: zeroAddress,
  minPayout: 10n,
  sats: 1n,
  scriptHash: keccak256(new Uint8Array()),
}

it.each([
  ['nonce bound to another payer', BOUND_NONCE ^ (1n << 200n)],
  ['unbound nonce', 7n],
  ['negative nonce', -BOUND_NONCE],
  ['non-bigint nonce', Number(7n) as unknown as bigint],
])('refuses %s before signing', async (_, nonce) => {
  vi.clearAllMocks()
  await expect(
    authorizeMaxySell({
      payerAddress: PAYER,
      publicClient: {} as Client,
      walletClient: {} as Client,
      intent: { nonce } as MaxySellIntent,
      terms: TERMS,
    })
  ).rejects.toThrow('does not bind the approved payer')
  expect(signMaxySellIntent).not.toHaveBeenCalled()
})

it('refuses a valid nonce for a different P2WPKH payer before signing', async () => {
  vi.clearAllMocks()
  await expect(
    authorizeMaxySell({
      payerAddress: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
      publicClient: {} as Client,
      walletClient: {} as Client,
      intent: { nonce: BOUND_NONCE } as MaxySellIntent,
      terms: TERMS,
    })
  ).rejects.toThrow('does not bind the approved payer')
  expect(signMaxySellIntent).not.toHaveBeenCalled()
})

it.each([
  ['taproot', 'bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297'],
  ['P2WSH', 'bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3'],
  ['testnet', 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'],
  ['uppercase', 'BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4'],
  ['mixed-case', 'bc1QW508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'],
])('rejects a %s payer before signing', async (_, payerAddress) => {
  vi.clearAllMocks()
  await expect(
    authorizeMaxySell({
      payerAddress,
      publicClient: {} as Client,
      walletClient: {} as Client,
      intent: { nonce: BOUND_NONCE } as MaxySellIntent,
      terms: TERMS,
    })
  ).rejects.toThrow('mainnet P2WPKH')
  expect(signMaxySellIntent).not.toHaveBeenCalled()
})

it('refuses a non-SegWit-v0 committed script before the BTC wallet signs', async () => {
  const taproot = Uint8Array.of(0x51, 0x20, ...new Uint8Array(32).fill(2))
  vi.mocked(signMaxySellIntent).mockResolvedValue({
    intentHash: '0x12',
    signature: '0x12',
  })
  vi.mocked(verifyMaxySellLock).mockClear()
  const authorization = await authorizeMaxySell({
    payerAddress: PAYER,
    publicClient: {} as Client,
    walletClient: {} as Client,
    intent: { nonce: BOUND_NONCE } as MaxySellIntent,
    terms: { ...TERMS, scriptHash: keccak256(taproot) },
  })
  await expect(authorization.verifyPayoutLock(taproot, 900000)).rejects.toThrow(
    'SegWit v0'
  )
  expect(verifyMaxySellLock).not.toHaveBeenCalled()
})
