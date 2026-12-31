import {
  assertNoOpenTransaction,
  checkTokenRequirements,
  CLEARED_TRANSACTION_FIELDS,
  ExecuteStepRetryError,
  type ExecutionAction,
  type ExecutionOptions,
  type ExtendedChain,
  hasOpenTransaction,
  isFinalTransactionError,
  LiFiErrorCode,
  type LiFiStepExtended,
  type SDKClient,
  type SDKError,
  type StatusManager,
  stepComparison,
  type StepExecutor,
  TransactionError,
  type TransactionParameters,
  WaitForTransactionStatusTask,
} from '@lifi/sdk'
import type { Address, Client, Hash, Hex } from 'viem'
import { getAddresses, sendCalls } from 'viem/actions'
import { getAction } from 'viem/utils'
import { isBatchingSupported } from '../actions/isBatchingSupported.js'
import { waitForBatchTransactionReceipt } from '../actions/waitForBatchTransactionReceipt.js'
import { parseEthereumErrors } from '../errors/parseEthereumErrors.js'
import type { Call, WalletCallReceipt, WalletPaysGas } from '../types.js'
import { convertExtendedChain } from '../utils/convertExtendedChain.js'
import { getSendChain } from '../utils/getSendChain.js'
import { canBatchSteps, mayBatchSteps } from './canBatchSteps.js'
import { getBatchRequirements } from './getBatchRequirements.js'
import { getUpdatedStep } from './tasks/helpers/getUpdatedStep.js'
import { switchChain } from './tasks/helpers/switchChain.js'
import { updateActionWithReceipt } from './tasks/helpers/updateActionWithReceipt.js'

export type ExecuteBatchedStepsOptions = {
  client: SDKClient
  steps: LiFiStepExtended[]
  stepExecutor: StepExecutor
  statusManager: StatusManager
  walletClient: Client
  switchChain?: (chainId: number) => Promise<Client | undefined>
  walletPaysGas?: WalletPaysGas
  executionOptions?: ExecutionOptions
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
 * Before it asks the wallet for anything, it checks that the wallet holds
 * what the whole bundle needs (`getBatchRequirements`). A shortfall fails
 * every step with `BalanceError`. Steps that cannot be bundled but all have
 * their transaction get the same check before the first one runs, so the user
 * does not pay for an approval of a swap they cannot fund.
 *
 * Resume follows the rules in `@lifi/sdk` `transactionState.ts`. If every
 * step follows one open batch, the batch is only waited for and never signed
 * again. Any other open transaction falls back to per-step execution, whose
 * pipeline resumes each step on its own.
 *
 * A restart (`prepareRestart`) keeps only the transactions that came with the
 * route. The steps without one are fetched again (`/stepTransaction` and `stepComparison`, as
 * per step) and judged by `canBatchSteps`: if they pass, the restart signs a
 * new bundle; if not, they are reset and run per step.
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
    walletPaysGas,
    executionOptions,
    signal,
  } = options
  let { walletClient } = options

  if (!mayBatchSteps(steps)) {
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

  // A restart (`prepareRestart`) drops the transactions the SDK fetched; they
  // are fetched again below, before the steps are judged. When every step has
  // its transaction, they are judged now, before anything is fetched or
  // prompted.
  const needsTransactions = steps.some((step) => !step.transactionRequest)
  // Only a restart of steps that ran before is fetched: `prepareRestart`
  // keeps each step's execution, and the batch path initializes every step.
  // A first run without prebuilt calldata runs per step: there, each step
  // is fetched after the previous one landed, with its received amount.
  const isRestart = steps.every((step) => step.execution)
  if (!openBatchId && needsTransactions && !isRestart) {
    return false
  }

  // A resume waits for the batch the wallet already has, so it does not
  // check the capability again.
  if (!openBatchId) {
    const canBundle =
      (needsTransactions || canBatchSteps(steps)) &&
      (await isBatchingSupported(client, { client: walletClient, chainId }))
    if (!canBundle) {
      // Without its transaction, a step does not show all it needs.
      return needsTransactions ? false : checkBeforeFirstStep(options)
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
    if (!openBatchId && needsTransactions) {
      await fetchStepTransactions({
        client,
        steps,
        statusManager,
        allowUserInteraction: stepExecutor.allowUserInteraction,
        executionOptions,
      })
      if (!canBatchSteps(steps)) {
        // Nothing was sent. Reset the steps so that per-step execution
        // starts them clean.
        for (const step of steps) {
          step.execution = undefined
          statusManager.updateStepInRoute(step)
        }
        return false
      }
    }

    // The bundle of a resume was checked before it was sent.
    if (!openBatchId) {
      try {
        await checkTokenRequirements(
          client,
          fromAddress,
          chainId,
          await getBatchRequirements({
            client,
            steps,
            fromChain,
            walletPaysGas,
          })
        )
      } catch (error) {
        // Stopped during the check: this run must not write to the route.
        if (!stepExecutor.allowExecution) {
          return true
        }
        throw error
      }
      // The check can take seconds. A route stopped or moved to the
      // background in the meantime must not open the wallet.
      if (!stepExecutor.allowExecution || !stepExecutor.allowUserInteraction) {
        return true
      }
    }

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
      (await sendBatch({
        steps,
        statusManager,
        walletClient,
        fromChain,
        executionOptions,
      }))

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

    const failure = getFailure(parsed)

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

const getFailure = (
  error: Pick<SDKError, 'message' | 'code'> & { cause?: Error }
): Pick<ExecutionAction, 'error'> => ({
  error: {
    message: error.cause?.message ?? error.message,
    code: error.code,
  },
})

/**
 * Checks that the wallet holds what `steps` need when they run one by one. A
 * shortfall fails the first step, as its own balance check would.
 *
 * @returns `true` when the route was stopped during the check, otherwise
 *   `false`: the first step is marked as started and the steps run per step.
 */
async function checkBeforeFirstStep({
  client,
  steps,
  stepExecutor,
  statusManager,
  walletPaysGas,
}: ExecuteBatchedStepsOptions): Promise<boolean> {
  const step = steps[0]!
  const chainId = step.action.fromChainId
  // A low balance is read again for seconds: show that the step started. It
  // stays started, as `executeStep` begins with the same call.
  statusManager.initializeExecution(step)
  try {
    await checkTokenRequirements(
      client,
      step.action.fromAddress!,
      chainId,
      await getBatchRequirements({
        client,
        steps,
        fromChain: await client.getChainById(chainId),
        walletPaysGas,
        oneByOne: true,
      })
    )
  } catch (error: any) {
    // Stopped during the check: this run must not write to the route.
    if (!stepExecutor.allowExecution) {
      return true
    }
    const action = statusManager.initializeAction({
      step,
      type: 'SWAP',
      chainId,
      status: 'STARTED',
    })
    const parsed = await parseEthereumErrors(error, step, action)
    statusManager.updateAction(step, 'SWAP', 'FAILED', getFailure(parsed))
    throw parsed
  }
  return !stepExecutor.allowExecution
}

/**
 * Fetches a transaction for every step that has none, as
 * `EthereumPrepareTransactionTask` does for one step: `/stepTransaction`,
 * then `stepComparison`, which asks `acceptExchangeRateUpdateHook` when the
 * new quote moved beyond slippage. The steps run in order, so the user
 * answers any prompts in route order.
 */
async function fetchStepTransactions({
  client,
  steps,
  statusManager,
  allowUserInteraction,
  executionOptions,
}: {
  client: SDKClient
  steps: LiFiStepExtended[]
  statusManager: StatusManager
  allowUserInteraction: boolean
  executionOptions?: ExecutionOptions
}): Promise<void> {
  for (const step of steps) {
    if (step.transactionRequest) {
      continue
    }
    const updatedStep = await getUpdatedStep(client, step, executionOptions)
    const comparedStep = await stepComparison(
      statusManager,
      step,
      updatedStep,
      allowUserInteraction,
      executionOptions
    )
    Object.assign(step, { ...comparedStep, execution: step.execution })
  }
}

/**
 * The step's prebuilt transaction, passed through
 * `updateTransactionRequestHook` as the per-step pipeline does in
 * `EthereumPrepareTransactionTask`, so the integrator can still change each
 * call (for example append a builder code to its calldata).
 */
async function getCallTransactionRequest(
  step: LiFiStepExtended,
  executionOptions: ExecutionOptions | undefined
): Promise<TransactionParameters> {
  const tx = step.transactionRequest!
  const transactionRequest: TransactionParameters = {
    chainId: tx.chainId,
    to: tx.to,
    from: tx.from,
    data: tx.data,
    value: tx.value === undefined ? undefined : BigInt(tx.value),
  }
  if (!executionOptions?.updateTransactionRequestHook) {
    return transactionRequest
  }
  const customized = await executionOptions.updateTransactionRequestHook({
    requestType: 'transaction',
    ...transactionRequest,
  })
  return { ...transactionRequest, ...customized }
}

async function sendBatch({
  steps,
  statusManager,
  walletClient,
  fromChain,
  executionOptions,
}: {
  steps: LiFiStepExtended[]
  statusManager: StatusManager
  walletClient: Client
  fromChain: ExtendedChain
  executionOptions?: ExecutionOptions
}): Promise<Hash> {
  const calls: Call[] = []
  for (const step of steps) {
    const tx = await getCallTransactionRequest(step, executionOptions)
    calls.push({
      chainId: fromChain.id,
      to: tx.to as Address,
      data: tx.data as Hex,
      value: tx.value,
    })
  }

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
