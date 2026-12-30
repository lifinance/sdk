import type { SDKClient, SignedTypedData } from '@lifi/sdk'
import { type Address, ExecutionRevertedError, type Hex } from 'viem'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../actions/getAccountCode.js', () => ({ getAccountCode: vi.fn() }))
vi.mock('viem/actions', () => ({ call: vi.fn() }))
vi.mock('../client/publicClient.js', () => ({ getPublicClient: vi.fn() }))
vi.mock('./verifyOwnerSignature.js', () => ({ verifyOwnerSignature: vi.fn() }))

import { call } from 'viem/actions'
import { getAccountCode } from '../actions/getAccountCode.js'
import { getPublicClient } from '../client/publicClient.js'
import {
  hasRejectedNativePermit,
  verifyNativePermit,
} from './verifyNativePermit.js'
import { verifyOwnerSignature } from './verifyOwnerSignature.js'

const CHAIN_ID = 42161
const CODE = '0xef010036d3cbd800000000000000000000000000000000' as Hex
const OWNER = '0xaaaa000000000000000000000000000000000001' as Address
const TOKEN = '0xbbbb000000000000000000000000000000000001' as Address
const OTHER_TOKEN = '0xbbbb000000000000000000000000000000000002' as Address

const permit = {
  primaryType: 'Permit',
  message: {
    owner: OWNER,
    spender: '0xdddd000000000000000000000000000000000004',
    value: '1000000',
    nonce: '0',
    deadline: '1999999999',
  },
  signature: `0x${'11'.repeat(64)}1b`,
} as unknown as SignedTypedData

const verify = (tokenAddress: Address) =>
  verifyNativePermit({} as SDKClient, {
    chainId: CHAIN_ID,
    address: OWNER,
    tokenAddress,
    permit,
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getAccountCode).mockResolvedValue(CODE)
  vi.mocked(getPublicClient).mockResolvedValue({} as never)
  vi.mocked(verifyOwnerSignature).mockResolvedValue('rejected')
})

describe('verifyNativePermit', () => {
  it.each(['accepted', 'unknown'] as const)(
    'does not simulate the permit when the owner verdict is %s',
    async (verdict) => {
      vi.mocked(verifyOwnerSignature).mockResolvedValue(verdict)

      expect(await verify(TOKEN)).toBe(verdict)
      expect(call).not.toHaveBeenCalled()
    }
  )

  it('accepts a permit the token accepts, whatever the owner says', async () => {
    vi.mocked(call).mockResolvedValue({ data: undefined })

    expect(await verify(TOKEN)).toBe('accepted')
    expect(vi.mocked(call).mock.calls[0][1].to).toBe(TOKEN)
  })

  it('returns unknown when the simulation fails without a revert', async () => {
    vi.mocked(call).mockRejectedValue(new Error('rpc down'))

    expect(await verify(TOKEN)).toBe('unknown')
    expect(hasRejectedNativePermit(CHAIN_ID, OWNER, CODE, TOKEN)).toBe(false)
  })

  it('remembers a rejection for that token only', async () => {
    vi.mocked(call).mockRejectedValue(
      new ExecutionRevertedError({ message: 'execution reverted' })
    )

    expect(await verify(TOKEN)).toBe('rejected')
    expect(hasRejectedNativePermit(CHAIN_ID, OWNER, CODE, TOKEN)).toBe(true)
    expect(hasRejectedNativePermit(CHAIN_ID, OWNER, CODE, OTHER_TOKEN)).toBe(
      false
    )
  })
})
