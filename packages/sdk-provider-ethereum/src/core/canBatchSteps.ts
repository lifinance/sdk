import { isGaslessStep, type LiFiStepExtended } from '@lifi/sdk'
import { isZeroAddress } from '../utils/isZeroAddress.js'

/**
 * True when the per-step pipeline would add nothing to the step before it
 * sends `transactionRequest`: no allowance for the SDK to set, no relayed
 * lane, and no transaction to fetch.
 *
 * An approval that the route needs must be a step of its own. A step whose
 * allowance the SDK would set (`estimate.approvalAddress` without
 * `skipApproval`) is excluded, because a batch without that approval would
 * revert.
 */
const isSelfContainedStep = (step: LiFiStepExtended): boolean =>
  Boolean(step.transactionRequest?.data) &&
  Boolean(step.transactionRequest?.to) &&
  !isGaslessStep(step) &&
  step.executionType !== 'message' &&
  !step.typedData?.length &&
  (isZeroAddress(step.action.fromToken.address) ||
    !step.estimate.approvalAddress ||
    Boolean(step.estimate.skipApproval))

/**
 * True when `steps` can share one EIP-5792 `wallet_sendCalls`: two or more
 * steps on one chain, none of them DONE, each self-contained (see
 * `isSelfContainedStep`). A mixed resume falls back to per-step execution.
 */
export function canBatchSteps(steps: LiFiStepExtended[]): boolean {
  if (steps.length < 2) {
    return false
  }

  const chainId = steps[0]?.action.fromChainId
  if (chainId === undefined) {
    return false
  }

  return steps.every(
    (step) =>
      step.action.fromChainId === chainId &&
      step.action.toChainId === chainId &&
      step.execution?.status !== 'DONE' &&
      isSelfContainedStep(step)
  )
}
