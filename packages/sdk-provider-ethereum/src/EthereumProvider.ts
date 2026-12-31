import {
  type BatchedStepsExecutionOptions,
  ChainType,
  StatusManager,
  type StepExecutorOptions,
} from '@lifi/sdk'
import { isAddress } from 'viem'
import { getEthereumBalance } from './actions/getEthereumBalance.js'
import { resolveEthereumAddress } from './actions/resolveEthereumAddress.js'
import { mayBatchSteps } from './core/canBatchSteps.js'
import { EthereumStepExecutor } from './core/EthereumStepExecutor.js'
import { executeBatchedSteps } from './core/executeBatchedSteps.js'
import type { EthereumProviderOptions, EthereumSDKProvider } from './types.js'

/** The wallet format without the checksum: a pasted address keeps its case. */
function isEthereumTokenAddress(address: string): boolean {
  return isAddress(address, { strict: false })
}

/** viem reads a second argument as options, so a chain ID must not reach it. */
function isEthereumAddress(address: string): boolean {
  return isAddress(address)
}

export function EthereumProvider(
  options?: EthereumProviderOptions
): EthereumSDKProvider {
  const _options: EthereumProviderOptions = options ?? {}
  return {
    get type() {
      return ChainType.EVM
    },
    get options() {
      return _options
    },
    isAddress: isEthereumAddress,
    isTokenAddress: isEthereumTokenAddress,
    resolveAddress: resolveEthereumAddress,
    getBalance: getEthereumBalance,
    getWalletClient: _options.getWalletClient,
    async getStepExecutor(
      options: StepExecutorOptions
    ): Promise<EthereumStepExecutor> {
      if (!_options.getWalletClient) {
        throw new Error('Client is not provided.')
      }

      const walletClient = await _options.getWalletClient()

      const executor = new EthereumStepExecutor({
        client: walletClient,
        switchChain: _options.switchChain,
        disableMessageSigning: _options.disableMessageSigning,
        walletPaysGas: _options.walletPaysGas,
        routeId: options.routeId,
        executionOptions: {
          ...options.executionOptions,
        },
      })

      return executor
    },
    async tryExecuteBatchedSteps(
      options: BatchedStepsExecutionOptions
    ): Promise<boolean> {
      if (!mayBatchSteps(options.steps)) {
        return false
      }
      if (!_options.getWalletClient) {
        return false
      }

      const walletClient = await _options.getWalletClient()
      const statusManager = new StatusManager(options.routeId)

      return executeBatchedSteps({
        client: options.client,
        steps: options.steps,
        stepExecutor: options.stepExecutor,
        statusManager,
        walletClient,
        switchChain: _options.switchChain,
        walletPaysGas: _options.walletPaysGas,
        executionOptions: options.executionOptions,
        signal: options.signal,
      })
    },
    setOptions(options: EthereumProviderOptions) {
      Object.assign(_options, options)
    },
  }
}
