import type { ExtendedChain, LiFiStepExtended } from '@lifi/sdk'
import { zeroAddress } from 'viem'
import { describe, expect, it } from 'vitest'
import { getExtraNativeAmount } from './getExtraNativeAmount.js'

const CHAIN = 1
const NATIVE_ALIAS = '0x471EcE3750Da237f93B8E339c536989b8978a438'
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'

type Fee = { address: string; amount: string; [key: string]: unknown }

const extra = ({
  source = USDC,
  value,
  fees = [],
  chain = {},
}: {
  source?: string
  value?: string | bigint
  fees?: Fee[]
  chain?: Partial<ExtendedChain>
}): bigint =>
  getExtraNativeAmount(
    {
      action: { fromToken: { address: source }, fromAmount: '100' },
      estimate: {
        feeCosts: fees.map(({ address, chainId = CHAIN, ...fee }) => ({
          included: false,
          ...fee,
          token: { address, chainId },
        })),
      },
      ...(value !== undefined && { transactionRequest: { value } }),
    } as unknown as LiFiStepExtended,
    {
      id: CHAIN,
      nativeToken: { address: zeroAddress },
      ...chain,
    } as ExtendedChain
  )

describe('getExtraNativeAmount', () => {
  it('is the whole value when the step names another source token', () => {
    expect(extra({ value: '500' })).toBe(500n)
    expect(extra({ value: '0x1f4' })).toBe(500n)
    expect(extra({ value: 500n })).toBe(500n)
  })

  it('is 0 without a transaction or a value', () => {
    expect(extra({})).toBe(0n)
    expect(extra({ value: '0' })).toBe(0n)
  })

  it('leaves out a native source, also under the native address of the chain', () => {
    expect(extra({ source: zeroAddress, value: '100' })).toBe(0n)
    expect(extra({ source: zeroAddress, value: '130' })).toBe(30n)
    const chain = { nativeToken: { address: NATIVE_ALIAS } } as never
    expect(extra({ source: zeroAddress, value: '100', chain })).toBe(0n)
    expect(
      extra({ source: NATIVE_ALIAS.toLowerCase(), value: '100', chain })
    ).toBe(0n)
  })

  it('leaves out only the native fees that are paid on top', () => {
    const fee = { address: zeroAddress, amount: '10' }
    expect(extra({ value: '10', fees: [fee] })).toBe(0n)
    expect(extra({ value: '10', fees: [{ ...fee, included: true }] })).toBe(10n)
    expect(extra({ value: '10', fees: [{ ...fee, chainId: 137 }] })).toBe(10n)
    expect(extra({ value: '10', fees: [{ ...fee, address: USDC }] })).toBe(10n)
  })

  it('is never negative', () => {
    expect(extra({ source: zeroAddress, value: '40' })).toBe(0n)
  })

  it('is 0 on chains with non-standard native decimals', () => {
    expect(
      extra({ value: '500', chain: { nonStandardNativeDecimals: true } })
    ).toBe(0n)
  })
})
