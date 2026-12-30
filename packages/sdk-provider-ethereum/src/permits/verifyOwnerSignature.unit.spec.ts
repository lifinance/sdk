import type { SDKClient, SignedTypedData } from '@lifi/sdk'
import {
  type Address,
  CallExecutionError,
  decodeFunctionData,
  ExecutionRevertedError,
  hashTypedData,
  type Hex,
} from 'viem'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../actions/getAccountCode.js', () => ({
  getAccountCode: vi.fn(),
}))
vi.mock('viem/actions', () => ({ call: vi.fn() }))
vi.mock('../client/publicClient.js', () => ({ getPublicClient: vi.fn() }))

import { call } from 'viem/actions'
import { getAccountCode } from '../actions/getAccountCode.js'
import { getPublicClient } from '../client/publicClient.js'
import { ERC1271_ABI } from './acceptsRawEcdsaSignature.js'
import { canAccountUsePermit2 } from './canAccountUsePermit2.js'
import { eip2612Types } from './constants.js'
import {
  hasRejectedOwnerSignature,
  verifyOwnerSignature,
} from './verifyOwnerSignature.js'

const client = {} as SDKClient
const CHAIN_ID = 42161
const TOKEN = '0xaf88d065e77c8cc2239327c5edb3a432268e5831' as Address
const SIGNATURE = `0x${'11'.repeat(65)}` as Hex
// The delegate from the JUMEMB-250 Tenderly traces, padded to an address.
const DELEGATE_7702 = '0xef010036d3cbd800000000000000000000000000000000' as Hex

const MAGIC_VALUE =
  '0x1626ba7e00000000000000000000000000000000000000000000000000000000' as Hex
const SIG_VALIDATION_FAILED =
  '0xffffffff00000000000000000000000000000000000000000000000000000000' as Hex

// Each test uses its own owner: rejections are remembered per account.
let ownerIndex = 0
const nextOwner = (): Address =>
  `0xaaaa${(++ownerIndex).toString(16).padStart(36, '0')}` as Address

const buildPermit = (owner: Address): SignedTypedData =>
  ({
    primaryType: 'Permit',
    domain: {
      name: 'USD Coin',
      version: '2',
      chainId: CHAIN_ID,
      verifyingContract: TOKEN,
    },
    types: eip2612Types,
    message: {
      owner,
      spender: '0xdddd000000000000000000000000000000000004',
      value: '1000000',
      nonce: '0',
      deadline: '1999999999',
    },
    signature: SIGNATURE,
  }) as unknown as SignedTypedData

const verify = (owner: Address) =>
  verifyOwnerSignature(client, {
    chainId: CHAIN_ID,
    address: owner,
    typedData: buildPermit(owner),
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getPublicClient).mockResolvedValue({} as never)
})

describe('verifyOwnerSignature', () => {
  it('accepts an EOA signature without a call (the verifier uses ecrecover)', async () => {
    vi.mocked(getAccountCode).mockResolvedValue('0x')

    expect(await verify(nextOwner())).toBe('accepted')
    expect(call).not.toHaveBeenCalled()
  })

  it('asks the owner to validate the EIP-712 hash of the signed permit', async () => {
    const owner = nextOwner()
    vi.mocked(getAccountCode).mockResolvedValue(DELEGATE_7702)
    vi.mocked(call).mockResolvedValue({ data: MAGIC_VALUE })

    expect(await verify(owner)).toBe('accepted')

    const { to, data } = vi.mocked(call).mock.calls[0][1] as {
      to: Address
      data: Hex
    }
    const permit = buildPermit(owner)
    expect(to).toBe(owner)
    expect(decodeFunctionData({ abi: ERC1271_ABI, data }).args).toEqual([
      hashTypedData(permit as unknown as Parameters<typeof hashTypedData>[0]),
      SIGNATURE,
    ])
  })

  it('rejects a 7702 owner whose delegate returns a non-magic value, and stops offering it Permit2', async () => {
    const owner = nextOwner()
    vi.mocked(getAccountCode).mockResolvedValue(DELEGATE_7702)
    // The probe signature gets the same answer, so the probe let it through.
    vi.mocked(call).mockResolvedValue({ data: SIG_VALIDATION_FAILED })
    const params = { chainId: CHAIN_ID, address: owner }
    expect(await canAccountUsePermit2(client, params)).toBe(true)

    expect(await verify(owner)).toBe('rejected')

    expect(await canAccountUsePermit2(client, params)).toBe(false)
  })

  it('checks the account again once it delegates elsewhere', async () => {
    const owner = nextOwner()
    vi.mocked(getAccountCode).mockResolvedValue(DELEGATE_7702)
    vi.mocked(call).mockResolvedValue({ data: SIG_VALIDATION_FAILED })
    await verify(owner)

    vi.mocked(getAccountCode).mockResolvedValue(
      '0xef010063c0c19a282a1b52b07dd5a65b58948a07dae32b'
    )

    expect(
      await canAccountUsePermit2(client, { chainId: CHAIN_ID, address: owner })
    ).toBe(true)
  })

  it('counts a revert of isValidSignature as a rejection', async () => {
    const owner = nextOwner()
    vi.mocked(getAccountCode).mockResolvedValue(DELEGATE_7702)
    vi.mocked(call).mockRejectedValueOnce(
      new CallExecutionError(
        new ExecutionRevertedError({ message: 'execution reverted' }),
        {}
      )
    )

    expect(await verify(owner)).toBe('rejected')
    expect(hasRejectedOwnerSignature(CHAIN_ID, owner, DELEGATE_7702)).toBe(true)
  })

  it('returns unknown on an RPC failure without remembering a rejection', async () => {
    const owner = nextOwner()
    vi.mocked(getAccountCode).mockResolvedValue(DELEGATE_7702)
    vi.mocked(call).mockRejectedValueOnce(new Error('rpc down'))

    expect(await verify(owner)).toBe('unknown')

    vi.mocked(call).mockResolvedValue({ data: SIG_VALIDATION_FAILED })
    expect(
      await canAccountUsePermit2(client, { chainId: CHAIN_ID, address: owner })
    ).toBe(true)
  })

  it('returns unknown when the code lookup fails', async () => {
    vi.mocked(getAccountCode).mockResolvedValue(undefined)

    expect(await verify(nextOwner())).toBe('unknown')
    expect(call).not.toHaveBeenCalled()
  })
})
