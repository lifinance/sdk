import { address, networks, Psbt } from 'bitcoinjs-lib'
import { describe, expect, it } from 'vitest'
import { assertMaxySellOutputs } from './assertMaxySellOutputs.js'

const deposit = address.toBech32(new Uint8Array(20).fill(1), 0, 'bc')
const change = address.toBech32(new Uint8Array(20).fill(2), 0, 'bc')
const other = address.toBech32(new Uint8Array(20).fill(3), 0, 'bc')
const agreed = { address: deposit, sats: 50000n }

function payment(...outputs: [string, bigint][]) {
  const psbt = new Psbt({ network: networks.bitcoin })
  for (const [address, value] of outputs) {
    psbt.addOutput({ address, value })
  }
  return psbt
}

describe('assertMaxySellOutputs', () => {
  it('accepts the exact deposit with or without wallet change', () => {
    for (const psbt of [
      payment([deposit, 50000n]),
      payment([change, 1200n], [deposit, 50000n]),
    ]) {
      expect(assertMaxySellOutputs(psbt, agreed, change)).toBeUndefined()
    }
  })

  it('accepts a mainnet Taproot exact spend before any wallet initializes ECC', () => {
    const key = Uint8Array.fromHex(
      '79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'
    )
    const taproot = address.toBech32(key, 1, 'bc')
    const psbt = new Psbt().addOutput({
      script: Uint8Array.of(0x51, 0x20, ...key),
      value: agreed.sats,
    })
    expect(
      assertMaxySellOutputs(psbt, { ...agreed, address: taproot })
    ).toBeUndefined()
    expect(() =>
      assertMaxySellOutputs(
        payment([deposit, agreed.sats], [change, 5n]),
        agreed
      )
    ).toThrow('Unexpected')
  })

  it('rejects future witness versions and extra nulldata outputs', () => {
    const future = address.toBech32(new Uint8Array(32).fill(1), 2, 'bc')
    const psbt = payment([deposit, agreed.sats])
    expect(() => assertMaxySellOutputs(psbt, agreed, future)).toThrow(
      'Unsupported Bitcoin witness version'
    )
    psbt.addOutput({ script: Uint8Array.of(0x6a), value: 0n })
    expect(() => assertMaxySellOutputs(psbt, agreed, change)).toThrow(
      'Unexpected'
    )
  })

  it.each([
    payment([deposit, 49999n]),
    payment([deposit, 50001n]),
    payment([deposit, 25000n], [deposit, 25000n]),
    payment([deposit, 50000n], [deposit, 50000n]),
    payment([change, 50000n]),
    payment([deposit, 50000n], [other, 1200n]),
    payment([deposit, 50000n], [change, 0n]),
  ])('rejects a payment inconsistent with the locked order', (psbt) => {
    expect(() => assertMaxySellOutputs(psbt, agreed, change)).toThrow()
  })

  it('rejects ambiguous, zero-value and testnet instructions', () => {
    const psbt = payment([deposit, 50000n])
    expect(() => assertMaxySellOutputs(psbt, agreed, deposit)).toThrow()
    expect(() =>
      assertMaxySellOutputs(psbt, { ...agreed, sats: 0n }, change)
    ).toThrow()
    const testnet = address.toBech32(new Uint8Array(20).fill(1), 0, 'tb')
    expect(() =>
      assertMaxySellOutputs(psbt, { ...agreed, address: testnet }, change)
    ).toThrow()
  })
})
