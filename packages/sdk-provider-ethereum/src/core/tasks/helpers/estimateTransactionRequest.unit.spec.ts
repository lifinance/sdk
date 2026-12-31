import {
  LiFiErrorCode,
  type SDKClient,
  type TransactionParameters,
} from '@lifi/sdk'
import {
  type Client,
  EstimateGasExecutionError,
  ExecutionRevertedError,
  RpcRequestError,
} from 'viem'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../utils/getActionWithFallback.js', () => ({
  getActionWithFallback: vi.fn(),
}))

import { getActionWithFallback } from '../../../utils/getActionWithFallback.js'
import { estimateTransactionRequest } from './estimateTransactionRequest.js'

const viemClient = {
  account: { address: '0xaaaa000000000000000000000000000000000001' },
} as unknown as Client

const request = (): TransactionParameters => ({
  to: '0xdddd000000000000000000000000000000000004',
  data: '0xdeadbeef',
  gas: 100_000n,
})

const estimateGasError = (cause: Error) =>
  new EstimateGasExecutionError(cause as never, {})

const estimate = () =>
  estimateTransactionRequest({} as SDKClient, viemClient, request(), 42161)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('estimateTransactionRequest', () => {
  it('adds the buffer to the estimate', async () => {
    vi.mocked(getActionWithFallback).mockResolvedValue(200_000n)

    expect((await estimate()).gas).toBe(500_000n)
  })

  it('does not send a transaction whose estimate reverts (JUMEMB-250)', async () => {
    vi.mocked(getActionWithFallback).mockRejectedValue(
      estimateGasError(
        new ExecutionRevertedError({
          message: 'execution reverted: EIP2612: invalid signature',
        })
      )
    )

    await expect(estimate()).rejects.toMatchObject({
      code: LiFiErrorCode.TransactionSimulationFailed,
    })
  })

  it('keeps the buffered gas limit when the RPC fails', async () => {
    vi.mocked(getActionWithFallback).mockRejectedValue(
      new RpcRequestError({
        body: {},
        url: 'https://rpc.example',
        error: { code: -32603, message: 'internal error' },
      })
    )

    expect((await estimate()).gas).toBe(400_000n)
  })

  it('keeps the buffered gas limit for "gas required exceeds allowance", which is not a revert', async () => {
    vi.mocked(getActionWithFallback).mockRejectedValue(
      estimateGasError(
        new ExecutionRevertedError({
          message: 'gas required exceeds allowance (21000)',
        })
      )
    )

    expect((await estimate()).gas).toBe(400_000n)
  })
})
