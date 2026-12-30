import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lifi/sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@lifi/sdk')>()
  return {
    ...actual,
    getStepTransaction: vi.fn(),
    relayTransaction: vi.fn(),
    // The terminal destination-status watcher polls `getStatus` over HTTP on a
    // 5s interval and never settles under test. It runs after everything these
    // specs assert on; the rest of the pipeline stays real.
    WaitForTransactionStatusTask: class WaitForTransactionStatusTask {
      shouldRun = async (): Promise<boolean> => true
      run = async (): Promise<{ status: 'COMPLETED' }> => ({
        status: 'COMPLETED',
      })
    },
  }
})
vi.mock('../../client/publicClient.js')
vi.mock('../../actions/waitForTransactionReceipt.js')
vi.mock('../../actions/waitForRelayedTransactionReceipt.js')

import type { Hex } from 'viem'
import {
  APPROVAL_ADDRESS,
  buildStep,
  buildTransactionRequest,
  CANONICAL_PERMIT2,
  createScenario,
  decodeApproval,
  decodePermit2ProxyCall,
  FROM_AMOUNT,
  FROM_TOKEN_ADDRESS,
  LIFI_PERMIT2_PROXY,
  type Scenario,
  WALLET_SIGNATURE,
} from './harness.mock.js'

/**
 * No typed data, an allowance of zero, an EIP-2612 token, a chain with a
 * Permit2Proxy and a plain EOA signer.
 */
const buildNativePermitScenario = (): Scenario =>
  createScenario({
    step: buildStep({ transactionRequest: buildTransactionRequest() }),
    allowance: 0n,
    nativePermitSupported: true,
    accountCode: '0x',
  })

beforeEach(() => {
  vi.clearAllMocks()
})

describe('C6 — a native permit replaces the approval', () => {
  it('signs one EIP-2612 permit naming the Permit2Proxy as spender', async () => {
    const scenario = buildNativePermitScenario()

    await scenario.run()

    const signatures = scenario.events('signTypedData')
    expect(signatures.map((event) => event.primaryType)).toEqual(['Permit'])

    // The permit authorises the **Permit2Proxy** — `EthereumNativePermitTask`
    // passes `fromChain.permit2Proxy` as the spender — and is verified by the
    // token. Canonical Permit2 plays no part in this flow at all.
    expect(signatures[0].message.spender).toBe(LIFI_PERMIT2_PROXY)
    expect(signatures[0].message.owner).toBe(
      scenario.executedStep().action.fromAddress
    )
    expect(signatures[0].message.value).toBe(FROM_AMOUNT)
    expect(signatures[0].domain.verifyingContract).toBe(FROM_TOKEN_ADDRESS)
  })

  it('sends no approval transaction', async () => {
    const scenario = buildNativePermitScenario()

    await scenario.run()

    // The permit sets `hasMatchingPermit`, which is what both allowance-writing
    // tasks gate on, so the allowance is read once and then never acted on.
    // Pinned as a full sequence rather than `toContain`: this is the only
    // scenario that reaches the native-permit *success* path
    // (`EthereumNativePermitTask.ts:96-132`), so an extra or missing status
    // update in that branch is invisible everywhere else.
    expect(
      scenario
        .events('action')
        .map((event) => `${event.actionType}:${event.status}`)
    ).toEqual([
      'CHECK_ALLOWANCE:STARTED',
      'CHECK_ALLOWANCE:DONE',
      'NATIVE_PERMIT:STARTED',
      'NATIVE_PERMIT:ACTION_REQUIRED',
      'NATIVE_PERMIT:DONE',
      'SWAP:STARTED',
      'SWAP:ACTION_REQUIRED',
      'SWAP:PENDING',
    ])

    // The array a consumer renders, and the entry its headline reads while the
    // permit prompt is open.
    expect(scenario.finalActions()).toEqual([
      'CHECK_ALLOWANCE:DONE',
      'NATIVE_PERMIT:DONE',
      'SWAP:PENDING',
    ])
    expect(scenario.events('signTypedData')[0].actions.at(-1)).toBe(
      'NATIVE_PERMIT:ACTION_REQUIRED'
    )

    // Exactly one transaction leaves the wallet, and it is the swap, not an
    // approval. Asserted positively: an approval to some *other* contract would
    // also satisfy "not the token".
    const sent = scenario.events('sendTransaction')
    expect(sent).toHaveLength(1)
    expect(sent[0].to).toBe(LIFI_PERMIT2_PROXY)
    expect(sent[0].to).not.toBe(FROM_TOKEN_ADDRESS)
  })

  it('sends the swap to the Permit2Proxy with native-permit calldata', async () => {
    const scenario = buildNativePermitScenario()

    await scenario.run()

    const [transaction] = scenario.events('sendTransaction')
    // The proxy, not the diamond the quote named as `approvalAddress` — the
    // retarget is the claim, so that guard stays; it is the one address the
    // step itself supplies and so the one a regression would land on.
    expect(transaction.to).toBe(LIFI_PERMIT2_PROXY)
    expect(transaction.to).not.toBe(APPROVAL_ADDRESS)

    const call = decodePermit2ProxyCall(transaction.data as Hex)
    expect(call.functionName).toBe('callDiamondWithEIP2612Signature')
    // token, amount, deadline, v, r, s, wrapped diamond calldata.
    expect(call.args[0]).toBe(FROM_TOKEN_ADDRESS)
    expect(call.args[1]).toBe(BigInt(FROM_AMOUNT))
    expect(call.args[6]).toBe(buildTransactionRequest().data)

    // The signature is split by `parseSignature`: `1b` is the recovery id of
    // the harness signature, and r is its first 32 bytes.
    expect(call.args[3]).toBe(27)
    expect(call.args[4]).toBe(WALLET_SIGNATURE.slice(0, 66))
  })
})

describe('JUMEMB-250 — an EIP-7702 owner whose delegate rejects its own permit', () => {
  // The delegate answers every signature with a non-magic word, so the
  // ERC-1271 probe lets it through and only the real signature tells.
  const buildRejectingDelegateScenario = (): Scenario =>
    createScenario({
      step: buildStep({ transactionRequest: buildTransactionRequest() }),
      allowance: 0n,
      nativePermitSupported: true,
      accountCode: '0xef010036d3cbd800000000000000000000000000000001',
      erc1271Response: `0xffffffff${'00'.repeat(28)}`,
    })

  it('approves the quote spender and sends the swap without any permit', async () => {
    const scenario = buildRejectingDelegateScenario()

    await scenario.run()

    expect(
      scenario.events('signTypedData').map((event) => event.primaryType)
    ).toEqual(['Permit'])

    const sent = scenario.events('sendTransaction')
    expect(sent).toHaveLength(2)
    expect(sent[0].to).toBe(FROM_TOKEN_ADDRESS)
    const { spender } = decodeApproval(sent[0].data as Hex)
    expect(spender).toBe(APPROVAL_ADDRESS)
    expect(spender).not.toBe(CANONICAL_PERMIT2)

    expect(sent[1].to).toBe(APPROVAL_ADDRESS)
    expect(sent[1].data).toBe(buildTransactionRequest().data)
  })
})
