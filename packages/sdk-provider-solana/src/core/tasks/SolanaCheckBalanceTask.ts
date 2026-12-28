import {
  type CheckBalanceOptions,
  CheckBalanceTask,
  type StepExecutorContext,
} from '@lifi/sdk'

/**
 * Skips the SOL the wallet does not pay when the route is sponsored
 * (`routeOptions.svmSponsor`). The sponsor is the fee payer and pays rent
 * for new accounts, yet the step still lists that SOL as `gasCosts` and as
 * non-included fees. The source amount and non-SOL fees are still verified.
 *
 * Reads the same config value `getStepTransaction` sends, so the check and
 * the transaction agree on who pays. A wrong skip is caught when the
 * transaction is simulated or signed; a wrong enforce blocks a transaction
 * that would have succeeded.
 */
export class SolanaCheckBalanceTask extends CheckBalanceTask {
  protected override getCheckBalanceOptions(
    context: StepExecutorContext
  ): Promise<CheckBalanceOptions> {
    if (context.client.config.routeOptions?.svmSponsor) {
      return Promise.resolve({
        walletPaysGas: false,
        walletPaysNativeFees: false,
      })
    }
    return Promise.resolve({})
  }
}
