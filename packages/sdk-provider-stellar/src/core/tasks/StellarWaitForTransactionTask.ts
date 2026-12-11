import {
  BaseError,
  BaseStepExecutionTask,
  LiFiErrorCode,
  type TaskResult,
  TransactionError,
} from '@lifi/sdk'
import type { StellarStepExecutorContext } from '../../types.js'
import { classifySubmitFailure } from './helpers/classifySubmitFailure.js'
import { deriveTransactionHash } from './helpers/deriveTransactionHash.js'
import { probeStellarTransaction } from './helpers/probeStellarTransaction.js'
import { submitStellarTransaction } from './helpers/submitStellarTransaction.js'
import { waitForStellarTransaction } from './helpers/waitForStellarTransaction.js'

export class StellarWaitForTransactionTask extends BaseStepExecutionTask {
  async run(context: StellarStepExecutorContext): Promise<TaskResult> {
    const {
      step,
      client,
      statusManager,
      isBridgeExecution,
      networkPassphrase,
      pollingIntervalMs,
      transactionHash,
    } = context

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

    // On a resumed route the signing task didn't run, so fall back to the hash
    // and envelope it persisted on the action. This is the entry point
    // StellarStepExecutor.createPipeline resumes to when a step was signed but
    // never confirmed.
    const hash = transactionHash ?? action.txHash

    if (!hash) {
      throw new TransactionError(
        LiFiErrorCode.TransactionUnprepared,
        'Unable to wait for transaction. Transaction hash is not found.'
      )
    }

    // Resuming: the hash is persisted before submission, so the envelope may
    // never have reached the network — but it may equally have been applied
    // already, in which case its sequence number is spent and re-submitting can
    // only fail. Ask the network first, and let the poll below decide the
    // outcome either way.
    //
    // A stored envelope that hashes to another value than the stored hash
    // (damaged storage) proves nothing about that transaction, and it may have
    // been sent. Then the SDK neither submits nor classifies a failure; it only
    // polls by the hash, and the outcome stays unknown.
    let resubmitError: unknown
    if (
      !transactionHash &&
      action.txHex &&
      !isOtherTransaction(action.txHex, networkPassphrase, hash)
    ) {
      const probe = await probeStellarTransaction(
        client,
        step.action.fromChainId,
        hash
      )
      if (probe !== 'landed') {
        try {
          await submitStellarTransaction(
            client,
            step.action.fromChainId,
            action.txHex
          )
        } catch (error) {
          // Keep it only when the probe was definite. After a failed probe this
          // may be a txBAD_SEQ from a swap that in fact settled.
          resubmitError = probe === 'not-found' ? error : undefined
        }
      }
    }

    try {
      await waitForStellarTransaction(
        client,
        step.action.fromChainId,
        hash,
        pollingIntervalMs
      )
    } catch (error) {
      // The envelope never reached the network, and the poll can only report
      // that as a timeout. The submission error says why. It becomes final only
      // with a chain proof that the envelope was never applied and when the
      // LI.FI status API does not know the hash.
      if (
        resubmitError &&
        action.txHex &&
        error instanceof BaseError &&
        error.code === LiFiErrorCode.Timeout
      ) {
        throw await classifySubmitFailure(
          {
            client,
            step,
            transactionHash: hash,
            signedTxXdr: action.txHex,
          },
          resubmitError
        )
      }
      throw error
    }

    if (isBridgeExecution) {
      statusManager.updateAction(step, action.type, 'DONE')
    }

    return { status: 'COMPLETED' }
  }
}

/**
 * True when the stored envelope decodes to a transaction other than `hash`.
 * An envelope that does not decode has no hash to compare, and it can never
 * be submitted either.
 */
function isOtherTransaction(
  signedTxXdr: string,
  networkPassphrase: string,
  hash: string
): boolean {
  let derived: string
  try {
    derived = deriveTransactionHash(signedTxXdr, networkPassphrase)
  } catch {
    return false
  }
  return derived !== hash
}
