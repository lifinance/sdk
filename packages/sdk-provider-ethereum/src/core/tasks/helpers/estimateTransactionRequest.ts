import {
  LiFiErrorCode,
  type SDKClient,
  TransactionError,
  type TransactionParameters,
} from '@lifi/sdk'
import {
  type Address,
  BaseError,
  type Client,
  ExecutionRevertedError,
  type Hex,
} from 'viem'
import { estimateGas } from 'viem/actions'
import { getActionWithFallback } from '../../../utils/getActionWithFallback.js'

const GAS_ESTIMATION_BUFFER = 300_000n

// viem also maps geth's "gas required exceeds allowance" (low balance) to ExecutionRevertedError.
const isExecutionReverted = (error: unknown): boolean =>
  error instanceof BaseError &&
  !!error.walk(
    (cause) =>
      cause instanceof ExecutionRevertedError &&
      !/gas required exceeds allowance/i.test(cause.message)
  )

export const estimateTransactionRequest = async (
  client: SDKClient,
  viemClient: Client,
  transactionRequest: TransactionParameters,
  chainId: number | undefined
): Promise<TransactionParameters> => {
  try {
    // Try to re-estimate the gas due to additional Permit data
    const estimatedGas = await getActionWithFallback(
      client,
      viemClient,
      estimateGas,
      'estimateGas',
      {
        account: viemClient.account!,
        to: transactionRequest.to as Address,
        data: transactionRequest.data as Hex,
        value: transactionRequest.value,
      },
      chainId
    )
    // Use the higher of estimated vs original, then add buffer
    const baseGas =
      transactionRequest.gas && transactionRequest.gas > estimatedGas
        ? transactionRequest.gas
        : estimatedGas

    transactionRequest.gas = baseGas + GAS_ESTIMATION_BUFFER
  } catch (error) {
    if (isExecutionReverted(error)) {
      throw new TransactionError(
        LiFiErrorCode.TransactionSimulationFailed,
        'The transaction would revert, so it was not sent.',
        error as Error
      )
    }
    // If estimation fails, add buffer to existing gas limit
    if (transactionRequest.gas) {
      transactionRequest.gas = transactionRequest.gas + GAS_ESTIMATION_BUFFER
    }
  }

  return transactionRequest
}
