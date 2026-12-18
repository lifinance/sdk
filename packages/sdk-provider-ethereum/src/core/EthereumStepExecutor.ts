import {
  BaseStepExecutor,
  createDefaultStorage,
  type ExecuteStepRetryError,
  type ExecuteStepRetryParams,
  type ExecutionAction,
  hasOpenTransaction,
  LiFiErrorCode,
  type LiFiStepExtended,
  type SDKClient,
  type SDKError,
  type SDKStorage,
  type StepExecutorBaseContext,
  type StepExecutorOptions,
  TaskPipeline,
  TransactionError,
} from '@lifi/sdk'
import type { Client, GetAddressesReturnType } from 'viem'
import { getAddresses } from 'viem/actions'
import { getAction } from 'viem/utils'
import { parseEthereumErrors } from '../errors/parseEthereumErrors.js'
import type { EthereumStepExecutorContext, WalletPaysGas } from '../types.js'
import { isZeroAddress } from '../utils/isZeroAddress.js'
import { EthereumCheckAllowanceAfterPrepareTask } from './tasks/EthereumCheckAllowanceAfterPrepareTask.js'
import { EthereumCheckAllowanceTask } from './tasks/EthereumCheckAllowanceTask.js'
import { EthereumCheckBalanceTask } from './tasks/EthereumCheckBalanceTask.js'
import { EthereumCheckPermitsTask } from './tasks/EthereumCheckPermitsTask.js'
import { EthereumNativePermitTask } from './tasks/EthereumNativePermitTask.js'
import { EthereumPermit2AllowanceTask } from './tasks/EthereumPermit2AllowanceTask.js'
import { EthereumPrepareTransactionTask } from './tasks/EthereumPrepareTransactionTask.js'
import { EthereumResetAllowanceTask } from './tasks/EthereumResetAllowanceTask.js'
import { EthereumSetAllowanceTask } from './tasks/EthereumSetAllowanceTask.js'
import { EthereumSignAndExecuteTask } from './tasks/EthereumSignAndExecuteTask.js'
import { EthereumWaitForTransactionStatusTask } from './tasks/EthereumWaitForTransactionStatusTask.js'
import { EthereumWaitForTransactionTask } from './tasks/EthereumWaitForTransactionTask.js'
import { shouldCheckForAllowance } from './tasks/helpers/shouldCheckForAllowance.js'
import { switchChain } from './tasks/helpers/switchChain.js'

interface EthereumStepExecutorOptions extends StepExecutorOptions {
  client: Client
  switchChain?: (chainId: number) => Promise<Client | undefined>
  disableMessageSigning?: boolean
  walletPaysGas?: WalletPaysGas
}

export class EthereumStepExecutor extends BaseStepExecutor {
  private client: Client
  private switchChain?: (chainId: number) => Promise<Client | undefined>
  private storage?: SDKStorage
  private disableMessageSigning?: boolean
  private walletPaysGas?: WalletPaysGas

  constructor(options: EthereumStepExecutorOptions) {
    super(options)
    this.client = options.client
    this.switchChain = options.switchChain
    this.disableMessageSigning = options.disableMessageSigning
    this.walletPaysGas = options.walletPaysGas
  }

  private getStorage = (client: SDKClient): SDKStorage => {
    if (!this.storage) {
      this.storage = client.config.storage ?? createDefaultStorage()
    }
    return this.storage
  }

  override parseErrors = (
    error: Error,
    step?: LiFiStepExtended,
    action?: ExecutionAction,
    retryParams?: ExecuteStepRetryParams
  ): Promise<SDKError | ExecuteStepRetryError> =>
    parseEthereumErrors(error, step, action, retryParams)

  // Ensure that we are using the right chain and wallet when executing transactions.
  checkClient = async (
    step: LiFiStepExtended,
    targetChainId?: number
  ): Promise<Client | undefined> => {
    const updatedClient = await switchChain(
      this.client,
      targetChainId ?? step.action.fromChainId,
      this.allowUserInteraction,
      this.switchChain
    )
    if (updatedClient) {
      this.client = updatedClient
    }

    // Prevent execution of the quote by wallet different from the one which requested the quote
    let accountAddress = this.client.account?.address
    if (!accountAddress) {
      const accountAddresses = (await getAction(
        this.client,
        getAddresses,
        'getAddresses'
      )(undefined)) as GetAddressesReturnType
      accountAddress = accountAddresses?.[0]
    }
    if (
      accountAddress?.toLowerCase() !== step.action.fromAddress?.toLowerCase()
    ) {
      throw new TransactionError(
        LiFiErrorCode.WalletChangedDuringExecution,
        'The wallet address that requested the quote does not match the wallet address attempting to sign the transaction.'
      )
    }
    return updatedClient
  }

  override createContext = async (
    baseContext: StepExecutorBaseContext
  ): Promise<EthereumStepExecutorContext> => {
    const { step, fromChain } = baseContext

    const isFromNativeToken =
      fromChain.nativeToken.address === step.action.fromToken.address &&
      isZeroAddress(step.action.fromToken.address)

    // Check if message signing is disabled - useful for smart contract wallets
    // We also disable message signing for custom steps
    const disableMessageSigning =
      !!this.disableMessageSigning || step.type !== 'lifi'

    return {
      ...baseContext,
      isFromNativeToken,
      disableMessageSigning,
      walletPaysGas: this.walletPaysGas,
      ethereumClient: this.client,
      checkClient: this.checkClient,
      getStorage: this.getStorage,
      // Signed typed data for native permits and other messages
      signedTypedData: [],
      // Calls for atomic batch transactions (EIP-5792)
      calls: [],
    }
  }

  override createPipeline = (
    context: EthereumStepExecutorContext
  ): TaskPipeline => {
    const { step, isBridgeExecution, isFromNativeToken } = context

    const tasks = [
      new EthereumCheckPermitsTask(),
      new EthereumCheckAllowanceTask(),
      new EthereumNativePermitTask(),
      new EthereumResetAllowanceTask(),
      new EthereumSetAllowanceTask(),
      new EthereumCheckBalanceTask(),
      new EthereumPermit2AllowanceTask(),
      new EthereumPrepareTransactionTask(),
      new EthereumCheckAllowanceAfterPrepareTask(),
      new EthereumSignAndExecuteTask(),
      new EthereumWaitForTransactionTask(),
      new EthereumWaitForTransactionStatusTask(),
    ]

    const doCheckAllowance = shouldCheckForAllowance(
      step,
      isBridgeExecution,
      isFromNativeToken,
      this.statusManager
    )

    let firstTask:
      | typeof EthereumCheckPermitsTask
      | typeof EthereumCheckBalanceTask
      | typeof EthereumWaitForTransactionTask
      | typeof EthereumWaitForTransactionStatusTask
    if (doCheckAllowance) {
      firstTask = EthereumCheckPermitsTask
    } else {
      const swapOrBridgeAction = this.statusManager.findAction(
        step,
        isBridgeExecution ? 'CROSS_CHAIN' : 'SWAP'
      )
      // Same predicate as the pre-sign guard: an open transaction is waited
      // for, a FAILED action with a final outcome signs again.
      firstTask = hasOpenTransaction(swapOrBridgeAction)
        ? swapOrBridgeAction?.status === 'DONE'
          ? EthereumWaitForTransactionStatusTask
          : EthereumWaitForTransactionTask
        : EthereumCheckBalanceTask
    }

    // Compare classes, not names: a minifier can give two task classes the
    // same name.
    const firstTaskIndex = tasks.findIndex(
      (task) => task.constructor === firstTask
    )
    if (firstTaskIndex === -1) {
      throw new TransactionError(
        LiFiErrorCode.InternalError,
        'EthereumStepExecutor.createPipeline: first task not found'
      )
    }

    const tasksToRun = tasks.slice(firstTaskIndex)

    return new TaskPipeline(tasksToRun)
  }
}
