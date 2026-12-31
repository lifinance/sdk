import type { ExtendedChain, LiFiStepExtended } from '@lifi/sdk'
import { isZeroAddress } from '../../../utils/isZeroAddress.js'

/**
 * The native amount that the step's transaction sends in `value` on top of the
 * step's source amount and non-included fees. A multi-swap step names one
 * source token, so its native source can appear only in `value`.
 *
 * Returns 0 on chains with non-standard native decimals: there `value` does
 * not align with wallet balances.
 */
export const getExtraNativeAmount = (
  step: LiFiStepExtended,
  fromChain: ExtendedChain
): bigint => {
  let extra = BigInt(step.transactionRequest?.value ?? 0)
  if (extra === 0n || fromChain.nonStandardNativeDecimals) {
    return 0n
  }

  const nativeAddress = fromChain.nativeToken.address.toLowerCase()
  const isNative = (address: string): boolean =>
    isZeroAddress(address) || address.toLowerCase() === nativeAddress

  if (isNative(step.action.fromToken.address)) {
    extra -= BigInt(step.action.fromAmount)
  }
  for (const fee of step.estimate.feeCosts ?? []) {
    if (
      !fee.included &&
      fee.token.chainId === fromChain.id &&
      isNative(fee.token.address)
    ) {
      extra -= BigInt(fee.amount)
    }
  }
  return extra > 0n ? extra : 0n
}
