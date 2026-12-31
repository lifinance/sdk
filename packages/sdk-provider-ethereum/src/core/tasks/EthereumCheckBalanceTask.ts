import { type CheckBalanceOptions, CheckBalanceTask } from '@lifi/sdk'
import type { EthereumStepExecutorContext } from '../../types.js'
import { getCheckBalanceOptions } from './helpers/getCheckBalanceOptions.js'

/** The balance check of one step, with the EVM rules for who pays its gas. */
export class EthereumCheckBalanceTask extends CheckBalanceTask {
  protected override getCheckBalanceOptions(
    context: EthereumStepExecutorContext
  ): Promise<CheckBalanceOptions> {
    return getCheckBalanceOptions(context)
  }
}
