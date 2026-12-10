import {
  type Address,
  encodeAbiParameters,
  hashDomain,
  keccak256,
  pad,
  parseAbiParameters,
  toBytes,
  toHex,
} from 'viem'
import { describe, expect, it } from 'vitest'
import { validateDomainSeparator } from './getNativePermit.js'

const TOKEN: Address = '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984'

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
