import {
  BaseStepExecutionTask,
  LiFiErrorCode,
  type TaskResult,
  TransactionError,
} from '@lifi/sdk'
import type { Address } from 'viem'
import { getAccountCode } from '../../actions/getAccountCode.js'
import { getAllowance } from '../../actions/getAllowance.js'
import { hasRejectedOwnerSignature } from '../../permits/verifyOwnerSignature.js'
import type { EthereumStepExecutorContext } from '../../types.js'
import { getRequiredAllowance } from './helpers/getApprovalAmount.js'
import { getEthereumExecutionStrategy } from './helpers/getEthereumExecutionStrategy.js'
import { resolveAllowanceSpender } from './helpers/resolveAllowanceSpender.js'

export class EthereumCheckAllowanceTask extends BaseStepExecutionTask {
  override async shouldRun(
    context: EthereumStepExecutorContext
  ): Promise<boolean> {
    return !context.hasMatchingPermit
  }

  async run(context: EthereumStepExecutorContext): Promise<TaskResult> {
    const { step, checkClient, client, statusManager, fromChain } = context

    // Start new allowance check
    const action = statusManager.initializeAction({
      step,
      type: 'CHECK_ALLOWANCE',
      chainId: step.action.fromChainId,
      status: 'STARTED',
    })

    const executionStrategy = await getEthereumExecutionStrategy(context)
    const { permit2Supported, spenderAddress } = await resolveAllowanceSpender(
      context,
      executionStrategy
    )

    const requiredAllowance = getRequiredAllowance(context, permit2Supported)

    const updatedClient = await checkClient(step)
    if (!updatedClient) {
      return { status: 'PAUSED' }
    }

    const allowance = await getAllowance(
      client,
      updatedClient,
      step.action.fromToken.address as Address,
      updatedClient.account!.address,
      spenderAddress,
      fromChain.id
    )

    // A relayed step can only spend through Permit2, which rejects this owner's
    // signature. Fail before the user pays for the approval.
    if (
      executionStrategy === 'relayed' &&
      permit2Supported &&
      allowance < requiredAllowance
    ) {
      const address = updatedClient.account!.address
      const code = await getAccountCode({
        client,
        chainId: fromChain.id,
        address,
      })
      if (code && hasRejectedOwnerSignature(fromChain.id, address, code)) {
        throw new TransactionError(
          LiFiErrorCode.TransactionUnprepared,
          'Unable to prepare transaction. The smart account code of this wallet rejects its own signatures, which a relayed step needs.'
        )
      }
    }

    statusManager.updateAction(step, action.type, 'DONE')

    return {
      status: 'COMPLETED',
      context: {
        hasAllowance: allowance > 0n,
        hasSufficientAllowance: BigInt(step.action.fromAmount) <= allowance,
        needsAllowanceTopUp: allowance < requiredAllowance,
        executionStrategy,
        allowanceSpender: spenderAddress,
      },
    }
  }
}
