import { type CheckBalanceOptions, CheckBalanceTask } from '@lifi/sdk'
import type { EthereumStepExecutorContext } from '../../types.js'
import { getCheckBalanceOptions } from './helpers/getCheckBalanceOptions.js'
import { getExtraNativeAmount } from './helpers/getExtraNativeAmount.js'

/**
 * The balance check of one step, with the EVM rules for who pays its gas and
 * the native amount that only the transaction names.
 */
export class EthereumCheckBalanceTask extends CheckBalanceTask {
  protected override async getCheckBalanceOptions(
    context: EthereumStepExecutorContext
  ): Promise<CheckBalanceOptions> {
    const options = await getCheckBalanceOptions(context)
    const extraNativeAmount = getExtraNativeAmount(
      context.step,
      context.fromChain
    )
    return extraNativeAmount > 0n ? { ...options, extraNativeAmount } : options
  }
}
