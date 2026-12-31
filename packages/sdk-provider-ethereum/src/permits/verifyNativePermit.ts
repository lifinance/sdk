import type { SDKClient, SignedTypedData } from '@lifi/sdk'
import {
  type Address,
  encodeFunctionData,
  type Hex,
  parseSignature,
} from 'viem'
import { call } from 'viem/actions'
import { getAction } from 'viem/utils'
import { getAccountCode } from '../actions/getAccountCode.js'
import { getPublicClient } from '../client/publicClient.js'
import { eip2612Abi } from '../utils/abi.js'
import { isExecutionReverted } from '../utils/isExecutionReverted.js'
import type { NativePermitMessage } from './types.js'
import {
  type OwnerSignatureVerdict,
  verifyOwnerSignature,
} from './verifyOwnerSignature.js'

// Keyed by token, because tokens verify differently, and by code, so a
// re-delegated account is checked again.
const rejectedNativePermits = new Set<string>()

const rejectionKey = (
  chainId: number,
  address: Address,
  code: Hex,
  tokenAddress: Address
): string => `${chainId}:${address}:${code}:${tokenAddress}`.toLowerCase()

/**
 * Whether {@link verifyNativePermit} saw this token reject a permit of this
 * account, with this code, in this session.
 */
export const hasRejectedNativePermit = (
  chainId: number,
  address: Address,
  code: Hex,
  tokenAddress: Address
): boolean =>
  rejectedNativePermits.has(rejectionKey(chainId, address, code, tokenAddress))

/**
 * Whether the token will accept the signed EIP-2612 `permit`.
 *
 * Some tokens (USDC) verify an owner with code through ERC-1271. Others
 * (OpenZeppelin's `ERC20Permit`: ARB, ENS) only recover the signer, so the
 * owner's own rejection does not matter there. Only a rejection by the owner
 * is worth the extra call, which simulates the token's `permit`.
 */
export const verifyNativePermit = async (
  client: SDKClient,
  {
    chainId,
    address,
    tokenAddress,
    permit,
  }: {
    chainId: number
    address: Address
    tokenAddress: Address
    permit: SignedTypedData
  }
): Promise<OwnerSignatureVerdict> => {
  const ownerVerdict = await verifyOwnerSignature(client, {
    chainId,
    address,
    typedData: permit,
  })
  if (ownerVerdict !== 'rejected') {
    return ownerVerdict
  }
  try {
    const { owner, spender, value, deadline } =
      permit.message as NativePermitMessage
    const { v, r, s } = parseSignature(permit.signature)
    const publicClient = await getPublicClient(client, chainId)
    await getAction(
      publicClient,
      call,
      'call'
    )({
      to: tokenAddress,
      data: encodeFunctionData({
        abi: eip2612Abi,
        functionName: 'permit',
        args: [
          owner,
          spender,
          BigInt(value),
          BigInt(deadline),
          Number(v),
          r,
          s,
        ],
      }),
    })
    return 'accepted'
  } catch (error) {
    if (!isExecutionReverted(error)) {
      return 'unknown'
    }
    const code = await getAccountCode({ client, chainId, address })
    if (code) {
      rejectedNativePermits.add(
        rejectionKey(chainId, address, code, tokenAddress)
      )
    }
    return 'rejected'
  }
}
