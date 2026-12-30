import {
  BaseStepExecutionTask,
  type SignedTypedData,
  type TaskResult,
} from '@lifi/sdk'
import type { Address } from 'viem'
import { signTypedData } from 'viem/actions'
import { getAction } from 'viem/utils'
import { getNativePermit } from '../../permits/getNativePermit.js'
import { isNativePermitValid } from '../../permits/isNativePermitValid.js'
import { verifyNativePermit } from '../../permits/verifyNativePermit.js'
import { verifyOwnerSignature } from '../../permits/verifyOwnerSignature.js'
import type { EthereumStepExecutorContext } from '../../types.js'
import { getActionWithFallback } from '../../utils/getActionWithFallback.js'
import { isPermit2AllowanceLane } from '../../utils/getTypedDataLane.js'
import { isValidSignature } from '../../utils/isValidSignature.js'
import { EthereumCheckAllowanceTask } from './EthereumCheckAllowanceTask.js'
import { getEthereumExecutionStrategy } from './helpers/getEthereumExecutionStrategy.js'
import { resolvePermit2Support } from './helpers/resolvePermit2Support.js'

export class EthereumNativePermitTask extends BaseStepExecutionTask {
  override async shouldRun(
    context: EthereumStepExecutorContext
  ): Promise<boolean> {
    const {
      step,
      fromChain,
      hasMatchingPermit,
      hasSufficientAllowance,
      disableMessageSigning,
    } = context

    if (hasMatchingPermit || hasSufficientAllowance) {
      return false
    }

    if (isPermit2AllowanceLane(step, fromChain)) {
      return false
    }

    const executionStrategy = await getEthereumExecutionStrategy(context)
    const batchingSupported = executionStrategy === 'batched'
    // Check if proxy contract is available and message signing is not disabled, also not available for atomic batch
    const isNativePermitAvailable =
      !!fromChain.permit2Proxy &&
      !batchingSupported &&
      !disableMessageSigning &&
      !step.estimate.skipPermit
    return isNativePermitAvailable
  }

  async run(context: EthereumStepExecutorContext): Promise<TaskResult> {
    const {
      step,
      client,
      fromChain,
      statusManager,
      allowUserInteraction,
      checkClient,
      signedTypedData: currentSignedTypedData,
    } = context

    const action = statusManager.initializeAction({
      step,
      type: 'NATIVE_PERMIT',
      chainId: step.action.fromChainId,
      status: 'STARTED',
    })

    const updatedClient = await checkClient(step)
    if (!updatedClient) {
      return { status: 'PAUSED' }
    }

    const fromAmount = BigInt(step.action.fromAmount)

    const nativePermitData = await getActionWithFallback(
      client,
      updatedClient,
      getNativePermit,
      'getNativePermit',
      {
        client,
        viemClient: updatedClient,
        chainId: fromChain.id,
        tokenAddress: step.action.fromToken.address as Address,
        spenderAddress: fromChain.permit2Proxy as Address,
        amount: fromAmount,
        ownerAddress: updatedClient.account!.address,
      },
      fromChain.id
    )

    if (!nativePermitData) {
      statusManager.updateAction(step, action.type, 'DONE')
      return { status: 'COMPLETED' }
    }

    const signedTypedData = [...currentSignedTypedData]

    // Check if we already have a valid permit for this chain and requirements
    const signedTypedDataForChain = signedTypedData.find((signedTypedData) =>
      isNativePermitValid(signedTypedData, nativePermitData)
    )

    if (!signedTypedDataForChain) {
      statusManager.updateAction(step, action.type, 'ACTION_REQUIRED')

      if (!allowUserInteraction) {
        return { status: 'PAUSED' }
      }

      // Sign the permit
      const signature = await getAction(
        updatedClient,
        signTypedData,
        'signTypedData'
      )({
        account: updatedClient.account!,
        domain: nativePermitData.domain,
        types: nativePermitData.types,
        primaryType: nativePermitData.primaryType,
        message: nativePermitData.message,
      })

      // Some wallets resolve signTypedData with a nullish or empty value
      // instead of rejecting — skip the permit and fall back to the
      // Permit2/standard approval flow
      if (!isValidSignature(signature)) {
        statusManager.updateAction(step, action.type, 'DONE')
        return { status: 'COMPLETED' }
      }

      // Add the new permit to the signed permits array
      const signedPermit: SignedTypedData = {
        ...nativePermitData,
        signature,
      }

      // A relayed step also signs a Permit2 message, so an owner that Permit2
      // would reject cannot use it, even if the token accepts this permit.
      const executionStrategy = await getEthereumExecutionStrategy(context)
      const needsPermit2 =
        executionStrategy === 'relayed' &&
        (await resolvePermit2Support(context, executionStrategy))
      const owner = {
        chainId: fromChain.id,
        address: updatedClient.account!.address,
      }
      const signatureVerdict = needsPermit2
        ? await verifyOwnerSignature(client, {
            ...owner,
            typedData: signedPermit,
          })
        : await verifyNativePermit(client, {
            ...owner,
            tokenAddress: step.action.fromToken.address as Address,
            permit: signedPermit,
          })
      if (signatureVerdict === 'rejected') {
        // Permit2 checks the same ERC-1271 call, so approve the regular spender.
        // A relayed step has no other spender: the allowance check fails it.
        context.permit2SignerSupported = Promise.resolve(false)
        statusManager.updateAction(step, action.type, 'DONE')
        return new EthereumCheckAllowanceTask().run(context)
      }

      signedTypedData.push(signedPermit)
    }

    statusManager.updateAction(step, action.type, 'DONE')

    return {
      status: 'COMPLETED',
      context: { signedTypedData, hasMatchingPermit: true },
    }
  }
}
