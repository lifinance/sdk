import {
  LiFiErrorCode,
  type LiFiStep,
  type SignedTypedData,
  TaskPipeline,
  type TypedData,
} from '@lifi/sdk'
import type { Address, Hex } from 'viem'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('viem/actions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem/actions')>()
  return {
    ...actual,
    sendTransaction: vi.fn(),
  }
})

vi.mock('../../actions/resolveTransactionHash.js', () => ({
  resolveTransactionHash: vi.fn(),
}))

vi.mock('../../permits/canAccountUsePermit2.js', () => ({
  canAccountUsePermit2: vi.fn(),
}))

vi.mock('../../permits/signPermit2Message.js', () => ({
  signPermit2Message: vi.fn(),
}))

vi.mock('../../permits/verifyOwnerSignature.js', () => ({
  verifyOwnerSignature: vi.fn(),
}))

vi.mock('../../permits/encodePermit2Data.js', () => ({
  encodePermit2Data: vi.fn(),
}))

vi.mock('../../permits/encodeNativePermitData.js', () => ({
  encodeNativePermitData: vi.fn(),
}))

vi.mock('./helpers/estimateTransactionRequest.js', () => ({
  estimateTransactionRequest: vi.fn(),
}))

import { sendTransaction } from 'viem/actions'
import { resolveTransactionHash } from '../../actions/resolveTransactionHash.js'
import { canAccountUsePermit2 } from '../../permits/canAccountUsePermit2.js'
import { encodeNativePermitData } from '../../permits/encodeNativePermitData.js'
import { encodePermit2Data } from '../../permits/encodePermit2Data.js'
import { signPermit2Message } from '../../permits/signPermit2Message.js'
import { verifyOwnerSignature } from '../../permits/verifyOwnerSignature.js'
import type { EthereumStepExecutorContext } from '../../types.js'
import { EthereumStandardSignAndExecuteTask } from './EthereumStandardSignAndExecuteTask.js'
import { estimateTransactionRequest } from './helpers/estimateTransactionRequest.js'

const SOURCE_CHAIN = 1
const FROM_ADDRESS = '0xaaaa000000000000000000000000000000000001' as Address
const TOKEN_ADDRESS = '0xcccc000000000000000000000000000000000003' as Address
const PERMIT2 = '0x000000000022D473030F116dDEE9F6B43aC78BA3' as Address
const PERMIT2_PROXY = '0xdddd000000000000000000000000000000000004' as Address
const UNIVERSAL_ROUTER = '0x66a9893cc07d91d95644aedd05d03f95e1dba8af' as Address
const ROUTER_CALLDATA = '0xdeadbeef' as Hex
const WRAPPED_CALLDATA = '0xfeedface' as Hex
const TX_HASH = `0x${'ab'.repeat(32)}` as Hex
const SIGNATURE = `0x${'11'.repeat(65)}` as Hex

const permit2Allowance = (): TypedData =>
  ({
    primaryType: 'PermitSingle',
    domain: { chainId: SOURCE_CHAIN, verifyingContract: PERMIT2 },
    types: {},
    message: { spender: UNIVERSAL_ROUTER },
  }) as unknown as TypedData

const signedPermit2Allowance = (): SignedTypedData =>
  ({
    ...permit2Allowance(),
    signature: SIGNATURE,
  }) as unknown as SignedTypedData

const signedNativePermit = (): SignedTypedData =>
  ({
    primaryType: 'Permit',
    domain: { chainId: SOURCE_CHAIN, verifyingContract: TOKEN_ADDRESS },
    types: {},
    message: {
      owner: FROM_ADDRESS,
      spender: PERMIT2_PROXY,
      value: '1000000',
      nonce: '0',
      deadline: String(Math.floor(Date.now() / 1000) + 3600),
    },
    signature: SIGNATURE,
  }) as unknown as SignedTypedData

const buildContext = (options?: {
  stepTypedData?: TypedData[]
  signedTypedData?: SignedTypedData[]
}): EthereumStepExecutorContext =>
  ({
    step: {
      type: 'lifi',
      id: 'step-1',
      tool: 'uniswap',
      action: {
        fromChainId: SOURCE_CHAIN,
        fromAddress: FROM_ADDRESS,
        fromAmount: '1000000',
        fromToken: { address: TOKEN_ADDRESS, chainId: SOURCE_CHAIN },
      },
      estimate: {
        approvalAddress: PERMIT2,
        gasCosts: [],
        feeCosts: [],
      },
      ...(options?.stepTypedData ? { typedData: options.stepTypedData } : {}),
    } as unknown as LiFiStep,
    client: {},
    fromChain: {
      id: SOURCE_CHAIN,
      permit2: PERMIT2,
      permit2Proxy: PERMIT2_PROXY,
      metamask: {
        chainName: 'Ethereum',
        blockExplorerUrls: ['https://etherscan.io/'],
        rpcUrls: ['https://eth.example'],
      },
    },
    isFromNativeToken: false,
    disableMessageSigning: false,
    isBridgeExecution: false,
    allowUserInteraction: true,
    statusManager: {
      findAction: vi.fn().mockReturnValue({ type: 'SWAP' }),
      updateAction: vi.fn(),
    },
    checkClient: vi.fn().mockResolvedValue({
      account: { address: FROM_ADDRESS },
    }),
    ethereumClient: { account: { address: FROM_ADDRESS } },
    transactionRequest: {
      chainId: SOURCE_CHAIN,
      from: FROM_ADDRESS,
      to: UNIVERSAL_ROUTER,
      data: ROUTER_CALLDATA,
    },
    signedTypedData: options?.signedTypedData ?? [],
  }) as unknown as EthereumStepExecutorContext

const task = new EthereumStandardSignAndExecuteTask()

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(sendTransaction).mockResolvedValue(TX_HASH)
  vi.mocked(resolveTransactionHash).mockResolvedValue(TX_HASH)
  vi.mocked(canAccountUsePermit2).mockResolvedValue(true)
  vi.mocked(signPermit2Message).mockResolvedValue({
    message: { nonce: 1n, deadline: 2n },
    signature: SIGNATURE,
  } as never)
  vi.mocked(verifyOwnerSignature).mockResolvedValue('accepted')
  vi.mocked(encodePermit2Data).mockReturnValue(WRAPPED_CALLDATA)
  vi.mocked(encodeNativePermitData).mockReturnValue(WRAPPED_CALLDATA)
  vi.mocked(estimateTransactionRequest).mockImplementation(
    async (_client, _viemClient, request) => request
  )
})

describe('EthereumStandardSignAndExecuteTask.run', () => {
  it('sends a Permit2 allowance transaction to the API target with the calldata untouched', async () => {
    const context = buildContext({
      stepTypedData: [permit2Allowance()],
      signedTypedData: [signedNativePermit(), signedPermit2Allowance()],
    })

    const result = await task.run(context)

    expect(result.status).toBe('COMPLETED')
    expect(sendTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        to: UNIVERSAL_ROUTER,
        data: ROUTER_CALLDATA,
      })
    )
    expect(encodeNativePermitData).not.toHaveBeenCalled()
    expect(encodePermit2Data).not.toHaveBeenCalled()
    expect(signPermit2Message).not.toHaveBeenCalled()
    expect(estimateTransactionRequest).not.toHaveBeenCalled()
    expect(canAccountUsePermit2).not.toHaveBeenCalled()
  })

  it('holds that guarantee when only the signed record still shows the Permit2 allowance', async () => {
    const context = buildContext({
      stepTypedData: [],
      signedTypedData: [signedNativePermit(), signedPermit2Allowance()],
    })

    await task.run(context)

    expect(sendTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        to: UNIVERSAL_ROUTER,
        data: ROUTER_CALLDATA,
      })
    )
    expect(encodeNativePermitData).not.toHaveBeenCalled()
    expect(encodePermit2Data).not.toHaveBeenCalled()
  })

  it('still wraps and retargets a native permit when no Permit2 allowance is in flight', async () => {
    const context = buildContext({
      signedTypedData: [signedNativePermit()],
    })

    await task.run(context)

    expect(encodeNativePermitData).toHaveBeenCalled()
    expect(estimateTransactionRequest).toHaveBeenCalled()
    expect(sendTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        to: PERMIT2_PROXY,
        data: WRAPPED_CALLDATA,
      })
    )
  })

  it('still signs and wraps a Permit2 message when no Permit2 allowance is in flight', async () => {
    const context = buildContext()

    await task.run(context)

    expect(signPermit2Message).toHaveBeenCalled()
    expect(encodePermit2Data).toHaveBeenCalled()
    expect(sendTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        to: PERMIT2_PROXY,
        data: WRAPPED_CALLDATA,
      })
    )
  })
})

describe('EthereumStandardSignAndExecuteTask.run send chain', () => {
  const sentChain = () =>
    (vi.mocked(sendTransaction).mock.calls[0][1] as { chain?: unknown }).chain

  it('sends on the step chain when the client chain is stale', async () => {
    const context = buildContext()
    vi.mocked(context.checkClient).mockResolvedValue({
      account: { address: FROM_ADDRESS },
      chain: { id: 137 },
    } as never)

    await task.run(context)

    expect(sentChain()).toMatchObject({ id: SOURCE_CHAIN })
  })

  it('keeps the client chain object when it is the step chain', async () => {
    const context = buildContext()
    const clientChain = { id: SOURCE_CHAIN, fees: { baseFeeMultiplier: 2 } }
    vi.mocked(context.checkClient).mockResolvedValue({
      account: { address: FROM_ADDRESS },
      chain: clientChain,
    } as never)

    await task.run(context)

    expect(sentChain()).toBe(clientChain)
  })
})

describe('EthereumStandardSignAndExecuteTask.run transaction fields', () => {
  it('clears the previous transaction fields when it writes the new hash', async () => {
    const context = buildContext({
      stepTypedData: [permit2Allowance()],
      signedTypedData: [signedNativePermit(), signedPermit2Allowance()],
    })
    // The action still holds the data of an earlier, final transaction.
    vi.mocked(context.statusManager.findAction).mockReturnValue({
      type: 'SWAP',
      status: 'FAILED',
      txHash: `0x${'01'.repeat(32)}`,
      txLink: 'https://etherscan.io/tx/old',
      txHex: '0x02',
      txFinal: true,
      taskId: `0x${'03'.repeat(32)}`,
    } as never)

    await task.run(context)

    const params = vi
      .mocked(context.statusManager.updateAction)
      .mock.calls.find(([, , status]) => status === 'PENDING')?.[3] as Record<
      string,
      unknown
    >
    expect(Object.keys(params ?? {})).toEqual(
      expect.arrayContaining(['txHash', 'txLink', 'txHex', 'txFinal', 'taskId'])
    )
    expect(params).toMatchObject({ txHash: TX_HASH, txType: 'standard' })
    // `toMatchObject` ignores `undefined` values, so the cleared keys are
    // checked one by one.
    expect('txHex' in params).toBe(true)
    expect(params.txHex).toBeUndefined()
    expect('txFinal' in params).toBe(true)
    expect(params.txFinal).toBeUndefined()
    expect('taskId' in params).toBe(true)
    expect(params.taskId).toBeUndefined()
  })
})

describe('EthereumStandardSignAndExecuteTask.run second pre-sign guard', () => {
  // An older run's late write can merge its transaction into this action
  // during any await before the wallet. The
  // gas estimate of a native permit is the last one.
  it('checks the action again right before sendTransaction and never calls it when a transaction merged meanwhile', async () => {
    const context = buildContext({ signedTypedData: [signedNativePermit()] })
    vi.mocked(estimateTransactionRequest).mockImplementationOnce(
      async (_client, _viemClient, request) => {
        vi.mocked(context.statusManager.findAction).mockReturnValue({
          type: 'SWAP',
          status: 'ACTION_REQUIRED',
          txHash: `0x${'01'.repeat(32)}`,
        } as never)
        return request
      }
    )

    await expect(task.run(context)).rejects.toMatchObject({
      code: LiFiErrorCode.TransactionConflict,
    })
    expect(estimateTransactionRequest).toHaveBeenCalledTimes(1)
    expect(sendTransaction).not.toHaveBeenCalled()
    expect(context.statusManager.updateAction).not.toHaveBeenCalled()
  })
})

describe('EthereumStandardSignAndExecuteTask.run Permit2 signature the owner rejects (JUMEMB-250)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('approves the regular spender and sends the call without the permit', async () => {
    vi.mocked(verifyOwnerSignature).mockResolvedValue('rejected')
    const allowanceRun = vi
      .spyOn(TaskPipeline.prototype, 'run')
      .mockResolvedValue({ status: 'COMPLETED' })
    const context = buildContext()

    await task.run(context)

    expect(allowanceRun).toHaveBeenCalledWith(context)
    expect(await context.permit2SignerSupported).toBe(false)
    expect(encodePermit2Data).not.toHaveBeenCalled()
    expect(estimateTransactionRequest).not.toHaveBeenCalled()
    expect(sendTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        to: UNIVERSAL_ROUTER,
        data: ROUTER_CALLDATA,
      })
    )
  })

  it('pauses without sending when the approval pauses', async () => {
    vi.mocked(verifyOwnerSignature).mockResolvedValue('rejected')
    vi.spyOn(TaskPipeline.prototype, 'run').mockResolvedValue({
      status: 'PAUSED',
    })
    const context = buildContext()

    const result = await task.run(context)

    expect(result.status).toBe('PAUSED')
    expect(sendTransaction).not.toHaveBeenCalled()
  })
})
