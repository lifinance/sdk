import {
  assertNoOpenTransaction,
  BaseStepExecutionTask,
  CLEARED_TRANSACTION_FIELDS,
  LiFiErrorCode,
  TaskPipeline,
  type TaskResult,
  TransactionError,
} from '@lifi/sdk'
import type { Address, Hex, SendTransactionParameters } from 'viem'
import { sendTransaction } from 'viem/actions'
import { getAction } from 'viem/utils'
import { resolveTransactionHash } from '../../actions/resolveTransactionHash.js'
import { encodeNativePermitData } from '../../permits/encodeNativePermitData.js'
import { encodePermit2Data } from '../../permits/encodePermit2Data.js'
import { signPermit2Message } from '../../permits/signPermit2Message.js'
import { verifyOwnerSignature } from '../../permits/verifyOwnerSignature.js'
import type { EthereumStepExecutorContext } from '../../types.js'
import { convertExtendedChain } from '../../utils/convertExtendedChain.js'
import { getSendChain } from '../../utils/getSendChain.js'
import { EthereumCheckAllowanceTask } from './EthereumCheckAllowanceTask.js'
import { EthereumResetAllowanceTask } from './EthereumResetAllowanceTask.js'
import { EthereumSetAllowanceTask } from './EthereumSetAllowanceTask.js'
import { estimateTransactionRequest } from './helpers/estimateTransactionRequest.js'
import { findSignedNativePermit } from './helpers/findSignedNativePermit.js'
import { getTxLink } from './helpers/getTxLink.js'
import { resolvePermit2Support } from './helpers/resolvePermit2Support.js'

export class EthereumStandardSignAndExecuteTask extends BaseStepExecutionTask {
  private readonly allowancePipeline = new TaskPipeline([
    new EthereumCheckAllowanceTask(),
    new EthereumResetAllowanceTask(),
    new EthereumSetAllowanceTask(),
  ])

  async run(context: EthereumStepExecutorContext): Promise<TaskResult> {
    const {
      step,
      client,
      fromChain,
      statusManager,
      checkClient,
      transactionRequest,
      allowUserInteraction,
      isBridgeExecution,
    } = context

    if (!transactionRequest) {
      throw new TransactionError(
        LiFiErrorCode.TransactionUnprepared,
        'Unable to prepare transaction. Transaction request is not found.'
      )
    }

    const action = statusManager.findAction(
      step,
      isBridgeExecution ? 'CROSS_CHAIN' : 'SWAP'
    )
    if (!action) {
      throw new TransactionError(
        LiFiErrorCode.TransactionUnprepared,
        'Unable to prepare transaction. Action not found.'
      )
    }

    // Make sure that the chain is still correct
    const updatedClient = await checkClient(step)
    if (!updatedClient) {
      return { status: 'PAUSED' }
    }

    const signedNativePermitTypedData = findSignedNativePermit(context)
    // Resolved *after* the native-permit lookup, and short-circuited when one
    // is found: a matching permit always wins, so resolving the gate first
    // would spend an `eth_getCode` on a verdict this task never reads. The
    // ternary also makes the two routes explicitly exclusive.
    let permit2Supported = signedNativePermitTypedData
      ? false
      : await resolvePermit2Support(context, 'standard')
    if (signedNativePermitTypedData) {
      transactionRequest.data = encodeNativePermitData(
        step.action.fromToken.address as Address,
        BigInt(step.action.fromAmount),
        signedNativePermitTypedData.message.deadline,
        signedNativePermitTypedData.signature,
        transactionRequest.data as Hex
      )
    } else if (permit2Supported) {
      statusManager.updateAction(step, action.type, 'MESSAGE_REQUIRED')
      if (!allowUserInteraction) {
        return { status: 'PAUSED' }
      }
      const permit2Signature = await signPermit2Message(client, {
        client: updatedClient,
        chain: fromChain,
        tokenAddress: step.action.fromToken.address as Address,
        amount: BigInt(step.action.fromAmount),
        data: transactionRequest.data as Hex,
      })
      const signatureVerdict = await verifyOwnerSignature(client, {
        chainId: fromChain.id,
        address: updatedClient.account!.address,
        typedData: permit2Signature,
      })
      if (signatureVerdict !== 'rejected') {
        transactionRequest.data = encodePermit2Data(
          step.action.fromToken.address as Address,
          BigInt(step.action.fromAmount),
          permit2Signature.message.nonce,
          permit2Signature.message.deadline,
          transactionRequest.data as Hex,
          permit2Signature.signature
        )
      } else {
        // Permit2 would revert: approve the regular spender and send the call directly.
        permit2Supported = false
        context.permit2SignerSupported = Promise.resolve(false)
        const allowanceResult = await this.allowancePipeline.run(context)
        if (allowanceResult.status === 'PAUSED') {
          return { status: 'PAUSED' }
        }
      }
      statusManager.updateAction(step, action.type, 'ACTION_REQUIRED')
      if (!allowUserInteraction) {
        return { status: 'PAUSED' }
      }
    }

    let finalTransactionRequest = transactionRequest
    if (signedNativePermitTypedData || permit2Supported) {
      // Target address should be the Permit2 proxy contract in case of native permit or Permit2
      finalTransactionRequest = {
        ...transactionRequest,
        to: fromChain.permit2Proxy as Address,
      }
      finalTransactionRequest = await estimateTransactionRequest(
        client,
        updatedClient,
        finalTransactionRequest,
        fromChain.id
      )
    }

    // Checked again right before the wallet: a late write of an older run
    // can merge its transaction into this action during the awaits above
    // (strategy, chain switch, permit prompt, gas estimate).
    assertNoOpenTransaction(statusManager.findAction(step, action.type))

    const txHash = await getAction(
      updatedClient,
      sendTransaction,
      'sendTransaction'
    )({
      to: finalTransactionRequest.to as Address,
      account: updatedClient.account!,
      data: finalTransactionRequest.data as Hex,
      value: finalTransactionRequest.value,
      gas: finalTransactionRequest.gas,
      gasPrice: finalTransactionRequest.gasPrice,
      maxFeePerGas: finalTransactionRequest.maxFeePerGas,
      maxPriorityFeePerGas: finalTransactionRequest.maxPriorityFeePerGas,
      chain: getSendChain(updatedClient, convertExtendedChain(fromChain)),
    } as SendTransactionParameters)

    const resolvedTxHash = await resolveTransactionHash(
      client,
      updatedClient,
      txHash,
      fromChain.id
    )

    statusManager.updateAction(step, action.type, 'PENDING', {
      // A new transaction: nothing of the previous one may survive, least of
      // all its `txFinal` verdict.
      ...CLEARED_TRANSACTION_FIELDS,
      txHash: resolvedTxHash,
      txLink: getTxLink(fromChain, resolvedTxHash),
      txType: 'standard',
      signedAt: Date.now(),
    })

    return {
      status: 'COMPLETED',
      context: {
        transactionRequest: finalTransactionRequest,
      },
    }
  }
}
