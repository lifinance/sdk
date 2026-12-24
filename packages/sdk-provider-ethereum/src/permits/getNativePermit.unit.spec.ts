import type { SDKClient } from '@lifi/sdk'
import {
  type Address,
  type Client,
  encodeAbiParameters,
  hashDomain,
  type Hex,
  keccak256,
  pad,
  parseAbiParameters,
  toBytes,
  toHex,
  zeroHash,
} from 'viem'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getMulticallAddress } from '../actions/getMulticallAddress.js'
import { getActionWithFallback } from '../utils/getActionWithFallback.js'
import { canAccountUseNativePermits } from './canAccountUseNativePermits.js'
import { getNativePermit, validateDomainSeparator } from './getNativePermit.js'

vi.mock('../actions/getMulticallAddress.js', () => ({
  getMulticallAddress: vi.fn(),
}))
vi.mock('../utils/getActionWithFallback.js', () => ({
  getActionWithFallback: vi.fn(),
}))
vi.mock('./canAccountUseNativePermits.js', () => ({
  canAccountUseNativePermits: vi.fn(),
}))

const TOKEN: Address = '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984'
const OWNER: Address = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'
const SPENDER: Address = '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE'
describe('validateDomainSeparator', () => {
  it('matches standard EIP-712 domain with version and chainId', () => {
    const domain = {
      name: 'USD Coin',
      version: '2',
      chainId: 1,
      verifyingContract: TOKEN,
    }
    const domainSeparator = hashDomain({
      domain: { ...domain, chainId: BigInt(domain.chainId) },
      types: {
        EIP712Domain: [
          { name: 'name', type: 'string' },
          { name: 'version', type: 'string' },
          { name: 'chainId', type: 'uint256' },
          { name: 'verifyingContract', type: 'address' },
        ],
      },
    })

    const result = validateDomainSeparator({
      name: domain.name,
      version: domain.version,
      chainId: domain.chainId,
      verifyingContract: TOKEN,
      domainSeparator,
    })

    expect(result).toEqual({ isValid: true, domain })
  })

  it('matches EIP-712 domain with salt', () => {
    const domain = {
      name: 'USD Coin (PoS)',
      version: '1',
      verifyingContract: TOKEN,
      salt: pad(toHex(137), { size: 32 }),
    }
    const domainSeparator = hashDomain({
      domain,
      types: {
        EIP712Domain: [
          { name: 'name', type: 'string' },
          { name: 'version', type: 'string' },
          { name: 'verifyingContract', type: 'address' },
          { name: 'salt', type: 'bytes32' },
        ],
      },
    })

    const result = validateDomainSeparator({
      name: domain.name,
      version: domain.version,
      chainId: 137,
      verifyingContract: TOKEN,
      domainSeparator,
    })

    expect(result).toEqual({ isValid: true, domain })
  })

  it('matches versionless EIP-712 domain and omits version from returned domain', () => {
    const domain = {
      name: 'Uniswap',
      chainId: 1,
      verifyingContract: TOKEN,
    }
    const domainSeparator = hashDomain({
      domain: { ...domain, chainId: BigInt(domain.chainId) },
      types: {
        EIP712Domain: [
          { name: 'name', type: 'string' },
          { name: 'chainId', type: 'uint256' },
          { name: 'verifyingContract', type: 'address' },
        ],
      },
    })

    const result = validateDomainSeparator({
      name: domain.name,
      version: '1',
      chainId: domain.chainId,
      verifyingContract: TOKEN,
      domainSeparator,
    })

    expect(result).toEqual({ isValid: true, domain })
    expect('version' in result.domain).toBe(false)
  })

  it('rejects non-canonical uint (not uint256) versionless domain separator', () => {
    const nonCanonicalTypehash = keccak256(
      toBytes(
        'EIP712Domain(string name,uint chainId,address verifyingContract)'
      )
    )
    const nonCanonicalDS = keccak256(
      encodeAbiParameters(
        parseAbiParameters('bytes32, bytes32, uint256, address'),
        [nonCanonicalTypehash, keccak256(toBytes('Legacy')), 1n, TOKEN]
      )
    )

    const result = validateDomainSeparator({
      name: 'Legacy',
      version: '1',
      chainId: 1,
      verifyingContract: TOKEN,
      domainSeparator: nonCanonicalDS,
    })

    expect(result).toEqual({ isValid: false, domain: {} })
  })
})

describe('getNativePermit EIP-5267 fields bitmap', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(canAccountUseNativePermits).mockResolvedValue(true)
  })

  it('omits version from domain when EIP-5267 fields bitmap is 0x0d (no version)', async () => {
    vi.mocked(getMulticallAddress).mockResolvedValue(
      '0xcA11bde05977b3631167028862bE2a173976CA11'
    )
    vi.mocked(getActionWithFallback).mockResolvedValueOnce([
      {
        status: 'success',
        result: ['0x0d', 'Uniswap', '', 1n, TOKEN, zeroHash, []],
      },
      {
        status: 'failure',
        error: new Error('no permitNonces'),
      },
      {
        status: 'success',
        result: 7n,
      },
    ])

    const permit = await getNativePermit({} as Client, {
      client: {} as SDKClient,
      viemClient: {} as Client,
      chainId: 1,
      tokenAddress: TOKEN,
      spenderAddress: SPENDER,
      amount: 100n,
      ownerAddress: OWNER,
    })

    expect(permit?.domain).toEqual({
      name: 'Uniswap',
      chainId: 1,
      verifyingContract: TOKEN,
    })
    expect('version' in (permit?.domain ?? {})).toBe(false)
  })

  it('omits version on individual readContract fallback when EIP-5267 fields is 0x0d', async () => {
    vi.mocked(getMulticallAddress).mockResolvedValue(undefined)
    vi.mocked(getActionWithFallback)
      .mockResolvedValueOnce(['0x0d', 'Uniswap', '', 1n, TOKEN, zeroHash, []])
      .mockRejectedValueOnce(new Error('no permitNonces'))
      .mockResolvedValueOnce(3n)

    const permit = await getNativePermit({} as Client, {
      client: {} as SDKClient,
      viemClient: {} as Client,
      chainId: 1,
      tokenAddress: TOKEN,
      spenderAddress: SPENDER,
      amount: 100n,
      ownerAddress: OWNER,
    })

    expect(permit?.domain).toEqual({
      name: 'Uniswap',
      chainId: 1,
      verifyingContract: TOKEN,
    })
    expect('version' in (permit?.domain ?? {})).toBe(false)
  })
})

describe('getNativePermit EIP-5267 domain validation', () => {
  const MULTICALL: Address = '0xcA11bde05977b3631167028862bE2a173976CA11'
  const SALT = pad(toHex(1), { size: 32 })

  const getPermit = () =>
    getNativePermit({} as Client, {
      client: {} as SDKClient,
      viemClient: {} as Client,
      chainId: 1,
      tokenAddress: TOKEN,
      spenderAddress: SPENDER,
      amount: 100n,
      ownerAddress: OWNER,
    })

  const mockEip5267 = (fields: string, chainId = 1n, salt: Hex = zeroHash) =>
    vi.mocked(getActionWithFallback).mockResolvedValueOnce([
      {
        status: 'success',
        result: [fields, 'Token', '1', chainId, TOKEN, salt, []],
      },
      { status: 'failure', error: new Error('no permitNonces') },
      { status: 'success', result: 7n },
    ])

  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(canAccountUseNativePermits).mockResolvedValue(true)
    vi.mocked(getMulticallAddress).mockResolvedValue(MULTICALL)
  })

  it('includes version, chainId and salt when fields is 0x1f', async () => {
    mockEip5267('0x1f', 1n, SALT)

    const permit = await getPermit()

    expect(permit?.domain).toEqual({
      name: 'Token',
      version: '1',
      chainId: 1,
      verifyingContract: TOKEN,
      salt: SALT,
    })
  })

  it('keeps a declared zero salt', async () => {
    mockEip5267('0x1b')

    const permit = await getPermit()

    expect(permit?.domain).toEqual({
      name: 'Token',
      version: '1',
      verifyingContract: TOKEN,
      salt: zeroHash,
    })
  })

  it('uses the standard domain when fields is 0x0f', async () => {
    mockEip5267('0x0f')

    const permit = await getPermit()

    expect(permit?.domain).toEqual({
      name: 'Token',
      version: '1',
      chainId: 1,
      verifyingContract: TOKEN,
    })
  })

  it.each([
    ['the chainId does not match', '0x0f', 10n],
    ['the domain has neither chainId nor salt', '0x0b', 1n],
  ])('returns undefined when %s', async (_, fields, chainId) => {
    mockEip5267(fields, chainId)

    expect(await getPermit()).toBeUndefined()
  })

  it('falls back to DOMAIN_SEPARATOR when fields is 0x00', async () => {
    const domain = {
      name: 'Token',
      version: '1',
      chainId: 1,
      verifyingContract: TOKEN,
    }
    mockEip5267('0x00')
    vi.mocked(getActionWithFallback).mockResolvedValueOnce([
      { status: 'success', result: domain.name },
      {
        status: 'success',
        result: hashDomain({
          domain: { ...domain, chainId: 1n },
          types: {
            EIP712Domain: [
              { name: 'name', type: 'string' },
              { name: 'version', type: 'string' },
              { name: 'chainId', type: 'uint256' },
              { name: 'verifyingContract', type: 'address' },
            ],
          },
        }),
      },
      { status: 'failure', error: new Error('no PERMIT_TYPEHASH') },
      { status: 'failure', error: new Error('no permitNonces') },
      { status: 'success', result: 7n },
      { status: 'success', result: domain.version },
    ])

    const permit = await getPermit()

    expect(permit?.domain).toEqual(domain)
  })

  it('accepts a versionless DOMAIN_SEPARATOR when eip712Domain() is missing', async () => {
    const domain = { name: 'Token', chainId: 1, verifyingContract: TOKEN }
    vi.mocked(getActionWithFallback)
      .mockResolvedValueOnce([
        { status: 'failure', error: new Error('no eip712Domain') },
        { status: 'failure', error: new Error('no permitNonces') },
        { status: 'success', result: 7n },
      ])
      .mockRejectedValueOnce(new Error('no eip712Domain'))
      .mockRejectedValueOnce(new Error('no permitNonces'))
      .mockResolvedValueOnce(7n)
      .mockResolvedValueOnce([
        { status: 'success', result: domain.name },
        {
          status: 'success',
          result: hashDomain({
            domain: { ...domain, chainId: 1n },
            types: {
              EIP712Domain: [
                { name: 'name', type: 'string' },
                { name: 'chainId', type: 'uint256' },
                { name: 'verifyingContract', type: 'address' },
              ],
            },
          }),
        },
        { status: 'failure', error: new Error('no PERMIT_TYPEHASH') },
        { status: 'failure', error: new Error('no permitNonces') },
        { status: 'success', result: 7n },
        { status: 'failure', error: new Error('no version') },
      ])

    const permit = await getPermit()

    expect(permit?.domain).toEqual(domain)
    expect(permit?.message.nonce).toBe('7')
  })
})

describe('getNativePermit permit nonce', () => {
  const MULTICALL: Address = '0xcA11bde05977b3631167028862bE2a173976CA11'
  const VERSIONLESS_DOMAIN = {
    name: 'Boo Finance Token',
    chainId: 43114,
    verifyingContract: TOKEN,
  }
  const VERSIONLESS_SEPARATOR = hashDomain({
    domain: { ...VERSIONLESS_DOMAIN, chainId: 43114n },
    types: {
      EIP712Domain: [
        { name: 'name', type: 'string' },
        { name: 'chainId', type: 'uint256' },
        { name: 'verifyingContract', type: 'address' },
      ],
    },
  })

  const getPermit = () =>
    getNativePermit({} as Client, {
      client: {} as SDKClient,
      viemClient: {} as Client,
      chainId: 43114,
      tokenAddress: TOKEN,
      spenderAddress: SPENDER,
      amount: 100n,
      ownerAddress: OWNER,
    })

  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(canAccountUseNativePermits).mockResolvedValue(true)
  })

  it('uses permitNonces() when it differs from nonces() on a multicall', async () => {
    vi.mocked(getMulticallAddress).mockResolvedValue(MULTICALL)
    vi.mocked(getActionWithFallback)
      .mockResolvedValueOnce([
        { status: 'failure', error: new Error('no eip712Domain') },
        { status: 'success', result: 1n },
        { status: 'success', result: 0n },
      ])
      .mockRejectedValueOnce(new Error('no eip712Domain'))
      .mockResolvedValueOnce(1n)
      .mockResolvedValueOnce(0n)
      .mockResolvedValueOnce([
        { status: 'success', result: VERSIONLESS_DOMAIN.name },
        { status: 'success', result: VERSIONLESS_SEPARATOR },
        { status: 'failure', error: new Error('no PERMIT_TYPEHASH') },
        { status: 'success', result: 1n },
        { status: 'success', result: 0n },
        { status: 'failure', error: new Error('no version') },
      ])

    const permit = await getPermit()

    expect(permit?.domain).toEqual(VERSIONLESS_DOMAIN)
    expect(permit?.message.nonce).toBe('1')
  })

  it('uses permitNonces() on the individual readContract fallback', async () => {
    vi.mocked(getMulticallAddress).mockResolvedValue(undefined)
    vi.mocked(getActionWithFallback)
      .mockRejectedValueOnce(new Error('no eip712Domain'))
      .mockRejectedValueOnce(new Error('no permitNonces'))
      .mockResolvedValueOnce(0n)
      .mockResolvedValueOnce(VERSIONLESS_DOMAIN.name)
      .mockResolvedValueOnce(VERSIONLESS_SEPARATOR)
      .mockRejectedValueOnce(new Error('no PERMIT_TYPEHASH'))
      .mockResolvedValueOnce(1n)
      .mockResolvedValueOnce(0n)
      .mockRejectedValueOnce(new Error('no version'))

    const permit = await getPermit()

    expect(permit?.domain).toEqual(VERSIONLESS_DOMAIN)
    expect(permit?.message.nonce).toBe('1')
  })

  it('keeps nonces() when the token has no permitNonces()', async () => {
    vi.mocked(getMulticallAddress).mockResolvedValue(MULTICALL)
    vi.mocked(getActionWithFallback).mockResolvedValueOnce([
      {
        status: 'success',
        result: ['0x0f', 'Token', '1', 43114n, TOKEN, zeroHash, []],
      },
      { status: 'failure', error: new Error('no permitNonces') },
      { status: 'success', result: 7n },
    ])

    const permit = await getPermit()

    expect(permit?.message.nonce).toBe('7')
  })
})
