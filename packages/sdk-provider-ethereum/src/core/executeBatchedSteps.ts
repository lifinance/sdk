import {
  assertNoOpenTransaction,
  CLEARED_TRANSACTION_FIELDS,
  ExecuteStepRetryError,
  type ExecutionAction,
  type ExtendedChain,
  hasOpenTransaction,
  isFinalTransactionError,
  LiFiErrorCode,
  type LiFiStepExtended,
  type SDKClient,
  type StatusManager,
  type StepExecutor,
  TransactionError,
  WaitForTransactionStatusTask,
} from '@lifi/sdk'
import type { Address, Client, Hash, Hex } from 'viem'
import { getAddresses, sendCalls } from 'viem/actions'
import { getAction } from 'viem/utils'
import { isBatchingSupported } from '../actions/isBatchingSupported.js'
import { waitForBatchTransactionReceipt } from '../actions/waitForBatchTransactionReceipt.js'
import { parseEthereumErrors } from '../errors/parseEthereumErrors.js'
import type { Call, WalletCallReceipt } from '../types.js'
import { convertExtendedChain } from '../utils/convertExtendedChain.js'
import { getSendChain } from '../utils/getSendChain.js'
import { canBatchSteps } from './canBatchSteps.js'
import { switchChain } from './tasks/helpers/switchChain.js'
import { updateActionWithReceipt } from './tasks/helpers/updateActionWithReceipt.js'

export type ExecuteBatchedStepsOptions = {
  client: SDKClient
  steps: LiFiStepExtended[]
  stepExecutor: StepExecutor
  statusManager: StatusManager
  walletClient: Client
  switchChain?: (chainId: number) => Promise<Client | undefined>
  signal?: AbortSignal
}

const findSwapAction = (step: LiFiStepExtended): ExecutionAction | undefined =>
  step.execution?.actions?.find((action) => action.type === 'SWAP')

/**
 * The task id of the one batch that every step follows: each step's SWAP
 * action is open, batched, and has the same task id. Otherwise undefined.
 */
const getSharedOpenBatch = (steps: LiFiStepExtended[]): Hash | undefined => {
  const taskId = findSwapAction(steps[0]!)?.taskId
  if (!taskId) {
    return undefined
  }
  const shared = steps.every((step) => {
    const action = findSwapAction(step)
    return (
      hasOpenTransaction(action) &&
      action?.txType === 'batched' &&
      action.taskId === taskId
    )
  })
  return shared ? (taskId as Hash) : undefined
}

/**
 * Runs the steps in one EIP-5792 `wallet_sendCalls`, in order, when the
 * wallet supports atomic batching and `canBatchSteps` accepts them. Mutates
 * `steps` in place.
 *
 * The bundle is atomic: once it lands, every call in it succeeded. The steps
 * before the last are then DONE; the last step waits for `/status` like any
 * same-chain step.
 *
 * Resume follows the rules in `@lifi/sdk` `transactionState.ts`. If every
 * step follows one open batch, the batch is only waited for and never signed
 * again. Any other open transaction falls back to per-step execution, whose
 * pipeline resumes each step on its own.
 *
 * @returns `true` when the batch path handled the steps (success, pause, or
 *   failure that marked the unfinished steps FAILED). `false` to fall back to
 *   per-step execution.
 * @throws {ExecuteStepRetryError} When the wallet rejected the EIP-7702
 *   upgrade. Nothing was sent and the steps are reset: the caller runs them
 *   per step with `atomicityNotReady`.
 */
export async function executeBatchedSteps(
  options: ExecuteBatchedStepsOptions
): Promise<boolean> {
  const {
    client,
    steps,
    stepExecutor,
    statusManager,
    switchChain: switchChainCallback,
    signal,
  } = options
  let { walletClient } = options

  if (!canBatchSteps(steps)) {
    return false
  }

  const chainId = steps[0]!.action.fromChainId
  const fromAddress = steps[0]!.action.fromAddress
  if (!fromAddress) {
    return false
  }

  const openBatchId = getSharedOpenBatch(steps)
  if (
    !openBatchId &&
    steps.some((step) => hasOpenTransaction(findSwapAction(step)))
  ) {
    // A transaction of another shape may still land: a per-step send, or a
    // batch that not every step follows. Only the per-step pipeline knows how
    // to wait for each one.
    return false
  }

  // A resume waits for the batch the wallet already has, so it does not
  // check the capability again.
  if (!openBatchId) {
    const batchingSupported = await isBatchingSupported(client, {
      client: walletClient,
      chainId,
    })
    if (!batchingSupported) {
      return false
    }
  }

  // Initialize every step before the wallet prompt so the UI can collapse
  // them into one pending batch.
  for (const step of steps) {
    statusManager.initializeExecution(step)
    statusManager.initializeAction({
      step,
      type: 'SWAP',
      chainId: step.action.fromChainId,
      status: 'PENDING',
    })
    if (!openBatchId) {
      // `createAction` does not flip execution.status; update does.
      statusManager.updateAction(step, 'SWAP', 'ACTION_REQUIRED')
    }
  }

  // Signing needs the user. Waiting for an open batch does not, so a
  // background resume still follows it.
  if (!openBatchId && !stepExecutor.allowUserInteraction) {
    return true
  }

  if (!stepExecutor.allowExecution) {
    return true
  }

  const fromChain = await client.getChainById(chainId)
  const toChain = await client.getChainById(steps.at(-1)!.action.toChainId)

  try {
    const switched = await switchChain(
      walletClient,
      chainId,
      stepExecutor.allowUserInteraction,
      switchChainCallback
    )
    if (!switched) {
      return true
    }
    walletClient = switched

    let accountAddress = walletClient.account?.address
    if (!accountAddress) {
      const accountAddresses = (await getAction(
        walletClient,
        getAddresses,
        'getAddresses'
      )(undefined)) as Address[] | undefined
      accountAddress = accountAddresses?.[0]
    }
    if (accountAddress?.toLowerCase() !== fromAddress.toLowerCase()) {
      throw new TransactionError(
        LiFiErrorCode.WalletChangedDuringExecution,
        'The wallet address that requested the quote does not match the wallet address attempting to sign the transaction.'
      )
    }

    const taskId =
      openBatchId ??
      (await sendBatch({ steps, statusManager, walletClient, fromChain }))

    await waitForBatch({
      client,
      steps,
      stepExecutor,
      statusManager,
      walletClient,
      fromChain,
      toChain,
      taskId,
      signal,
    })

    return true
  } catch (error: any) {
    const action = findSwapAction(steps[0]!)
    // Read before parsing: parsers may rebuild the error and drop the marker.
    const isFinal = isFinalTransactionError(error)
    const parsed = await parseEthereumErrors(error, steps[0], action)

    if (parsed instanceof ExecuteStepRetryError) {
      // The wallet rejected the 7702 upgrade before it sent anything. Reset
      // the steps so that per-step execution starts them clean.
      for (const step of steps) {
        step.execution = undefined
        statusManager.updateStepInRoute(step)
      }
      throw parsed
    }

    const failure = {
      error: {
        message: parsed.cause?.message ?? parsed.message,
        code: parsed.code,
      },
    }

    // Atomic wallet batch: steps that have not finished fail together.
    // Steps already marked DONE after a mined receipt stay DONE.
    for (const step of steps) {
      if (step.execution?.status === 'DONE') {
        continue
      }
      if (findSwapAction(step)) {
        statusManager.updateAction(step, 'SWAP', 'FAILED', {
          ...failure,
          ...(isFinal && { txFinal: true }),
        })
      } else if (step.execution) {
        statusManager.updateExecution(step, { status: 'FAILED', ...failure })
      }
    }

    throw parsed
  }
}

async function sendBatch({
  steps,
  statusManager,
  walletClient,
  fromChain,
}: {
  steps: LiFiStepExtended[]
  statusManager: StatusManager
  walletClient: Client
  fromChain: ExtendedChain
}): Promise<Hash> {
  const calls: Call[] = steps.map((step) => {
    const tx = step.transactionRequest!
    return {
      chainId: fromChain.id,
      to: tx.to as Address,
      data: tx.data as Hex,
      value: tx.value === undefined ? undefined : BigInt(tx.value),
    }
  })

  // Checked right before the wallet call: a late write of an older run can
  // merge its transaction into an action during the awaits above.
  for (const step of steps) {
    assertNoOpenTransaction(findSwapAction(step))
  }

  const { id } = await getAction(
    walletClient,
    sendCalls,
    'sendCalls'
  )({
    account: walletClient.account!,
    calls,
    // Without it `sendCalls` uses `client.chain`, which can be stale.
    chain: getSendChain(walletClient, convertExtendedChain(fromChain)),
  })

  const signedAt = Date.now()
  for (const step of steps) {
    statusManager.updateAction(step, 'SWAP', 'PENDING', {
      // A new transaction: nothing of the previous one may survive, least of
      // all its `txFinal` verdict.
      ...CLEARED_TRANSACTION_FIELDS,
      taskId: id as Hash,
      txType: 'batched',
      callCount: calls.length,
      signedAt,
    })
  }
  return id as Hash
}

async function waitForBatch({
  client,
  steps,
  stepExecutor,
  statusManager,
  walletClient,
  fromChain,
  toChain,
  taskId,
  signal,
}: {
  client: SDKClient
  steps: LiFiStepExtended[]
  stepExecutor: StepExecutor
  statusManager: StatusManager
  walletClient: Client
  fromChain: ExtendedChain
  toChain: ExtendedChain
  taskId: Hash
  signal?: AbortSignal
}): Promise<void> {
  const updateAllWithReceipt = (
    receipt: WalletCallReceipt | undefined
  ): void => {
    for (const step of steps) {
      const action = findSwapAction(step)
      if (action) {
        updateActionWithReceipt(statusManager, step, fromChain, receipt, action)
      }
    }
  }

  const transactionReceipt = await waitForBatchTransactionReceipt(
    walletClient,
    taskId,
    {
      onFailed: (result) => {
        updateAllWithReceipt(
          result.receipts?.find((r) => r.status === 'reverted') as
            | WalletCallReceipt
            | undefined
        )
      },
      signedAt: steps[0]!.execution?.signedAt,
      callCount: findSwapAction(steps[0]!)?.callCount,
    }
  )

  updateAllWithReceipt(transactionReceipt)

  // The atomic bundle landed, so every call before the last one succeeded.
  for (const step of steps.slice(0, -1)) {
    statusManager.updateAction(step, 'SWAP', 'DONE')
    statusManager.updateExecution(step, { status: 'DONE' })
  }

  // The last step waits for /status like a normal same-chain step.
  // PAUSED (a stop during the status poll) still counts as handled: the
  // batch was sent.
  await new WaitForTransactionStatusTask('SWAP').run({
    client,
    step: steps.at(-1)!,
    fromChain,
    toChain,
    isBridgeExecution: false,
    statusManager,
    signal,
    allowUserInteraction: stepExecutor.allowUserInteraction,
  })
}
