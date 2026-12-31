import {
  BaseError,
  ErrorMessage,
  ExecuteStepRetryError,
  type ExecuteStepRetryParams,
  type ExecutionAction,
  fetchTxErrorDetails,
  LiFiErrorCode,
  type LiFiStep,
  ProviderError,
  SDKError,
  TransactionError,
  UnknownError,
} from '@lifi/sdk'
import { AtomicReadyWalletRejectedUpgradeError } from 'viem'
import { classifyRevert } from './classifyRevert.js'

export const parseEthereumErrors = async (
  e: Error,
  step?: LiFiStep,
  action?: ExecutionAction,
  retryParams?: ExecuteStepRetryParams
): Promise<SDKError | ExecuteStepRetryError> => {
  // A task raised it to request a replay; it is not an error to classify.
  if (e instanceof ExecuteStepRetryError) {
    return e
  }

  // `executeRoute` replays a step only once, so only the first attempt asks for
  // this retry.
  if (isAtomicReadyWalletRejectedUpgradeError(e) && !retryParams) {
    return new ExecuteStepRetryError(
      'Wallet rejected 7702 upgrade based on the EIP-5792 capabilities; retry with atomicityNotReady',
      { atomicityNotReady: true },
      e
    )
  }

  if (e instanceof SDKError) {
    e.step = e.step ?? step
    e.action = e.action ?? action
    return e
  }

  const baseError = await handleSpecificErrors(e, step, action)

  return new SDKError(baseError, step, action)
}

const handleSpecificErrors = async (
  e: any,
  step?: LiFiStep,
  action?: ExecutionAction
): Promise<BaseError> => {
  if (
    e.name === 'UserRejectedRequestError' ||
    e.cause?.name === 'UserRejectedRequestError' ||
    // A raw EIP-1193 rejection, for example from a hook that calls the provider directly.
    e.code === 4001 ||
    e.cause?.code === 4001
  ) {
    return new TransactionError(LiFiErrorCode.SignatureRejected, e.message, e)
  }
  /**
   * The wallet has no record of an EIP-5792 bundle (5730), so the outcome is unknown: the bundle may still land.
   * No call reaches this branch today, because `waitForBatchTransactionReceipt` handles 5730 first. A later call that reaches it gets the unknown outcome.
   * Only the error itself matches: an error of the batched wait carries it as a cause and keeps its own code.
   * @see https://github.com/MetaMask/core/blob/main/packages/eip-5792-middleware/src/hooks/getCallsStatus.ts
   */
  if (e.name === 'UnknownBundleIdError') {
    return new TransactionError(LiFiErrorCode.CallBundleNotFound, e.message, e)
  }
  /**
   * Safe Wallet via WalletConnect returns -32000 code when user rejects the signature
   * {
   *   code: -32000,
   *   message: 'User rejected transaction',
   * }
   */
  if (
    e.cause?.code === -32000 ||
    // Safe doesn't return proper code, but the error details includes 'rejected'
    (e.name === 'TransactionExecutionError' &&
      e.cause?.details?.includes('rejected'))
  ) {
    return new TransactionError(LiFiErrorCode.SignatureRejected, e.message, e)
  }
  /**
   * Some wallets reject transactions sometimes with this code because of internal and JSON-RPC errors, e.g.:
   * {
   *     "code": -32603,
   *     "message": "Pop up window failed to open",
   *     "docUrl": "https://docs.cloud.coinbase.com/wallet-sdk/docs/errors"
   * }
   */
  if (e.cause?.code === -32603) {
    return new TransactionError(LiFiErrorCode.TransactionRejected, e.message, e)
  }
  // wagmi connectors throw it for a failed switch that is not a rejection,
  // for example for a chain that the wallet does not support.
  if (e.name === 'SwitchChainError') {
    return new ProviderError(LiFiErrorCode.ChainSwitchError, e.message, e)
  }
  // The wallet refused the send because it is on another chain, for example
  // a connector with a stale chain after the switch (JUMEMB-192).
  if (isChainMismatchError(e)) {
    const chainId = step?.action.fromChainId
    return new ProviderError(
      LiFiErrorCode.ChainSwitchError,
      `The wallet is not on the chain of this step${chainId ? ` (chain id ${chainId})` : ''}. Switch the wallet to that chain and try again.`,
      e
    )
  }

  /**
   * This error is specific to Smart Accounts and thrown when the user doesn't have enough gas to pay for the transaction.
   */
  if (
    e.name === 'InsufficientPrefundError' ||
    e.cause?.name === 'InsufficientPrefundError' ||
    e.cause?.cause?.name === 'InsufficientPrefundError'
  ) {
    return new TransactionError(LiFiErrorCode.InsufficientGas, e.message, e)
  }

  if (
    step &&
    action?.txHash &&
    e.code === LiFiErrorCode.TransactionFailed &&
    e.message === ErrorMessage.TransactionReverted
  ) {
    const response = await fetchTxErrorDetails(
      action.txHash,
      step.action.fromChainId
    )

    const errorMessage = (response as Record<string, string>)?.error_message

    if (errorMessage?.toLowerCase().includes('out of gas')) {
      return new TransactionError(
        LiFiErrorCode.GasLimitError,
        ErrorMessage.GasLimitLow,
        e
      )
    }

    switch (classifyRevert(response)) {
      case 'slippage':
        return new TransactionError(
          LiFiErrorCode.SlippageError,
          'The price moved beyond your slippage tolerance before the transaction was mined.',
          e,
          { final: true }
        )
      case 'expired':
        return new TransactionError(
          LiFiErrorCode.TransactionExpired,
          'The quote or signature expired before the transaction was mined.',
          e,
          { final: true }
        )
    }
  }

  if (e instanceof BaseError) {
    return e
  }

  // A wallet can reject with only this text and no EIP-1193 code. The whole
  // message must match, so a longer error that contains these words does not count.
  if (
    typeof e.message === 'string' &&
    e.message.trim() === 'User rejected the request'
  ) {
    return new TransactionError(LiFiErrorCode.SignatureRejected, e.message, e)
  }

  return new UnknownError(e.message || ErrorMessage.UnknownError, e)
}

export const isAtomicReadyWalletRejectedUpgradeError = (e: any): boolean => {
  if (e.cause?.code === AtomicReadyWalletRejectedUpgradeError.code) {
    return true
  }

  const details = e.cause?.details?.toLowerCase()
  const isTransactionError =
    e.name === 'TransactionExecutionError' ||
    e.cause?.name === 'TransactionExecutionError'
  const hasRejectedUpgrade =
    details?.includes('rejected') && details?.includes('upgrade')
  const has7702ErrorCode = details?.includes('7702')

  return isTransactionError && (hasRejectedUpgrade || has7702ErrorCode)
}

const CHAIN_MISMATCH_MESSAGES = [
  // MetaMask Connect: "Chain ID must match the dApp selected network: Got 0x1, expected 0xa4b1"
  'chain id must match',
  // viem ChainMismatchError: "The current chain of the wallet (id: 1) does not match the target chain for the transaction (id: 42161 – Arbitrum One)."
  'does not match the target chain',
]

/**
 * Whether the wallet refused a send because it is on another chain. Looks at
 * the error and its causes: viem wraps the wallet error, for example
 * `TransactionExecutionError` → `InvalidParamsRpcError` → `Error`.
 */
export const isChainMismatchError = (e: any): boolean => {
  let current = e
  for (let depth = 0; current && depth < 5; depth++) {
    if (current.name === 'ChainMismatchError') {
      return true
    }
    const text =
      `${current.message ?? ''} ${current.details ?? ''}`.toLowerCase()
    if (CHAIN_MISMATCH_MESSAGES.some((message) => text.includes(message))) {
      return true
    }
    current = current.cause
  }
  return false
}
