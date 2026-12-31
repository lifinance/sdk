import type { SDKClient, SignedTypedData } from '@lifi/sdk'
import { type Address, encodeFunctionData, hashTypedData, type Hex } from 'viem'
import { call } from 'viem/actions'
import { getAction } from 'viem/utils'
import { getAccountCode } from '../actions/getAccountCode.js'
import { getPublicClient } from '../client/publicClient.js'
import { isExecutionReverted } from '../utils/isExecutionReverted.js'
import { ERC1271_ABI } from './acceptsRawEcdsaSignature.js'

const ERC1271_MAGIC_VALUE = '0x1626ba7e'

/** `unknown`: an RPC read failed, so nothing is known about the signature. */
export type OwnerSignatureVerdict = 'accepted' | 'rejected' | 'unknown'

// Keyed by code too, so a re-delegated account is checked again.
const rejectedOwnerSignatures = new Set<string>()

const rejectionKey = (chainId: number, address: Address, code: Hex): string =>
  `${chainId}:${address.toLowerCase()}:${code.toLowerCase()}`

/**
 * Whether {@link verifyOwnerSignature} saw this account, with this code,
 * reject a signature from its own key in this session.
 */
export const hasRejectedOwnerSignature = (
  chainId: number,
  address: Address,
  code: Hex
): boolean => rejectedOwnerSignatures.has(rejectionKey(chainId, address, code))

/**
 * Whether the owner accepts `signature` as its own, the way Permit2 asks.
 *
 * Permit2 verifies an owner with code through ERC-1271 on the EIP-712 hash, so
 * this replays that call. A token may verify a native permit differently: see
 * `verifyNativePermit`. The `acceptsRawEcdsaSignature` probe cannot tell a
 * delegate that never validates its root key from one that found a signer
 * mismatch: both return a non-magic word (JUMEMB-250). A rejection is
 * remembered, so Permit2 is not offered to the account again.
 *
 * Only `rejected` is a reason to drop the signature. On `unknown` the caller
 * keeps it.
 */
export const verifyOwnerSignature = async (
  client: SDKClient,
  {
    chainId,
    address,
    typedData,
  }: { chainId: number; address: Address; typedData: SignedTypedData }
): Promise<OwnerSignatureVerdict> => {
  const code = await getAccountCode({ client, chainId, address })
  if (code === undefined) {
    return 'unknown'
  }
  if (code === '0x') {
    return 'accepted'
  }
  const reject = (): OwnerSignatureVerdict => {
    rejectedOwnerSignatures.add(rejectionKey(chainId, address, code))
    return 'rejected'
  }
  try {
    const publicClient = await getPublicClient(client, chainId)
    const { data } = await getAction(
      // CCIP-Read off, as in `acceptsRawEcdsaSignature`.
      { ...publicClient, ccipRead: false },
      call,
      'call'
    )({
      to: address,
      data: encodeFunctionData({
        abi: ERC1271_ABI,
        functionName: 'isValidSignature',
        args: [
          hashTypedData({
            domain: typedData.domain,
            types: typedData.types,
            primaryType: typedData.primaryType,
            message: typedData.message,
          } as Parameters<typeof hashTypedData>[0]),
          typedData.signature,
        ],
      }),
    })
    return data?.slice(0, 10).toLowerCase() === ERC1271_MAGIC_VALUE
      ? 'accepted'
      : reject()
  } catch (error) {
    return isExecutionReverted(error) ? reject() : 'unknown'
  }
}
