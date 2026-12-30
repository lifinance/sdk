import { BaseError, ExecutionRevertedError } from 'viem'

// viem also maps geth's "gas required exceeds allowance" (low balance) to ExecutionRevertedError.
export const isExecutionReverted = (error: unknown): boolean =>
  error instanceof BaseError &&
  !!error.walk(
    (cause) =>
      cause instanceof ExecutionRevertedError &&
      !/gas required exceeds allowance/i.test(cause.message)
  )
