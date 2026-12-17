import { isGaslessStep, type LiFiStepExtended } from '@lifi/sdk'
import { decodeFunctionData, type Hex, isAddressEqual } from 'viem'
import { approveAbi } from '../utils/abi.js'
import { isZeroAddress } from '../utils/isZeroAddress.js'

/**
 * True when `approval` is an ERC-20 `approve` of at least `step.fromAmount`
 * of the step's source token to its `estimate.approvalAddress`.
 */
const approvesStep = (
  approval: LiFiStepExtended,
  step: LiFiStepExtended
): boolean => {
  const to = approval.transactionRequest?.to
  const data = approval.transactionRequest?.data
  const spender = step.estimate.approvalAddress
  if (!to || !data || !spender) {
    return false
  }
  try {
    const { functionName, args } = decodeFunctionData({
      abi: approveAbi,
      data: data as Hex,
    })
    const [approvedSpender, amount] = args as [Hex, bigint]
    return (
      functionName === 'approve' &&
      isAddressEqual(to as Hex, step.action.fromToken.address as Hex) &&
      isAddressEqual(approvedSpender, spender as Hex) &&
      amount >= BigInt(step.action.fromAmount)
    )
  } catch {
    return false
  }
}

/**
 * True when the step needs no allowance, or when the route already covers
 * it: `skipApproval`, or an earlier step of the same batch that approves
 * the step's source token to its `approvalAddress`.
 */
const hasAllowance = (
  step: LiFiStepExtended,
  earlierSteps: LiFiStepExtended[]
): boolean =>
  isZeroAddress(step.action.fromToken.address) ||
  !step.estimate.approvalAddress ||
  Boolean(step.estimate.skipApproval) ||
  earlierSteps.some((earlier) => approvesStep(earlier, step))

/**
 * True when the per-step pipeline would add nothing to the step before it
 * sends `transactionRequest`: no allowance for the SDK to set and no
 * relayed lane.
 *
 * A step whose allowance the SDK would set, and that no earlier `approve`
 * in the batch covers, is excluded: the batch would revert without it.
 */
const isSelfContainedStep = (
  step: LiFiStepExtended,
  earlierSteps: LiFiStepExtended[]
): boolean =>
  Boolean(step.transactionRequest?.data) &&
  Boolean(step.transactionRequest?.to) &&
  hasAllowance(step, earlierSteps)

/**
 * True when `steps` may share one EIP-5792 `wallet_sendCalls`, judged
 * without their transactions: two or more steps on one chain, none of them
 * DONE, none on a relayed or gasless lane.
 *
 * A restart (`prepareRestart`) drops every `transactionRequest`, so this is
 * the check made before the steps are fetched again. `canBatchSteps`
 * decides once they have their transactions.
 */
export function mayBatchSteps(steps: LiFiStepExtended[]): boolean {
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
      !isGaslessStep(step) &&
      step.executionType !== 'message' &&
      !step.typedData?.length
  )
}

/**
 * True when `steps` can share one EIP-5792 `wallet_sendCalls`: they pass
 * `mayBatchSteps`, and each is self-contained (see `isSelfContainedStep`).
 * A mixed resume falls back to per-step execution.
 */
export function canBatchSteps(steps: LiFiStepExtended[]): boolean {
  return (
    mayBatchSteps(steps) &&
    steps.every((step, index) =>
      isSelfContainedStep(step, steps.slice(0, index))
    )
  )
}
