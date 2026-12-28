import {
  type CheckBalanceOptions,
  CheckBalanceTask,
  isGaslessStep,
} from '@lifi/sdk'
import type { Address } from 'viem'
import { getAccountCode } from '../../actions/getAccountCode.js'
import { isSmartContractWalletCode } from '../../actions/isSmartContractWallet.js'
import type { EthereumStepExecutorContext } from '../../types.js'
import { isPermit2AllowanceLane } from '../../utils/getTypedDataLane.js'

/**
 * Skips the outer-tx gas check for steps where the wallet doesn't fund it:
 * smart-contract wallets (Safe Apps, 4337, 7579, …) where the
 * executor / bundler / paymaster pays, and typed-data steps the user does not
 * fund, and steps where the integrator's `walletPaysGas` option says a third
 * party pays. Source amount and non-included native fees are still verified.
 *
 * Skip-bias is intentional: a wrong skip is caught by the wallet rejecting
 * the tx; a wrong enforce blocks a tx that would have succeeded.
 */
export class EthereumCheckBalanceTask extends CheckBalanceTask {
  protected override async getCheckBalanceOptions(
    context: EthereumStepExecutorContext
  ): Promise<CheckBalanceOptions> {
    const { client, step, fromChain, walletPaysGas } = context

    // The relayer pays the gas of a gasless step. Before prepare the step has
    // no typed data yet, so the relay fee is the only signal.
    if (isGaslessStep(step)) {
      return { walletPaysGas: false }
    }

    const userFundsTransaction = isPermit2AllowanceLane(step, fromChain)
    if (step.typedData?.length && !userFundsTransaction) {
      return { walletPaysGas: false }
    }

    // The integrator says a third party (paymaster, relayer) pays gas, which
    // the account code can't show, e.g. for an EIP-7702 delegated EOA.
    // `true` falls through: it doesn't force the check on a smart-contract
    // wallet.
    const integratorWalletPaysGas =
      typeof walletPaysGas === 'function'
        ? await walletPaysGas(step)
        : walletPaysGas
    if (integratorWalletPaysGas === false) {
      return { walletPaysGas: false }
    }

    // Funding wallet (NOT signer) — for Safe Apps these usually match, but
    // the balance question is about the funder. Compare with
    // `canAccountUseNativePermits`, which uses the signer.
    const fromAddress = step.action.fromAddress as Address | undefined
    if (!fromAddress) {
      return {}
    }

    // `step.action.fromChainId` (NOT wallet's connected chain) so cross-
    // chain / post-chain-switch flows query the chain that executes the step.
    const code = await getAccountCode({
      client,
      chainId: step.action.fromChainId,
      address: fromAddress,
    })

    // `code === undefined` on RPC failure → falls through to "treat as EOA"
    // since `isSmartContractWalletCode(undefined)` is `false` (conservative:
    // strict gas check stays on, today's behavior).
    return { walletPaysGas: !isSmartContractWalletCode(code) }
  }
}
