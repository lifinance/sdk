import * as helpers from '@lifi/sdk'
import {
  BaseError,
  ErrorMessage,
  ErrorName,
  ExecuteStepRetryError,
  type ExecutionAction,
  isFinalTransactionError,
  LiFiErrorCode,
  type LiFiStep,
  SDKError,
  TransactionError,
  UnknownError,
} from '@lifi/sdk'
import {
  AtomicReadyWalletRejectedUpgradeError,
  ChainMismatchError,
  InvalidParamsRpcError,
  SwitchChainError,
  TransactionExecutionError,
  UnknownBundleIdError,
  UserRejectedRequestError,
} from 'viem'
import { describe, expect, it, vi } from 'vitest'
import { buildStepObject } from '../core/tasks/helpers/switchChain.unit.mock.js'
import { parseEthereumErrors } from './parseEthereumErrors.js'

function assertSDKError(
  e: SDKError | ExecuteStepRetryError
): asserts e is SDKError {
  if (!(e instanceof SDKError)) {
    throw new Error('Expected SDKError')
  }
}

describe('parseEVMStepErrors', () => {
  describe('when an ExecuteStepRetryError is passed', () => {
    it('should return it unchanged so the step is replayed', async () => {
      // Wrapped in an SDKError, the replay request would become a failure.
      const error = new ExecuteStepRetryError('replay the step', {
        strategyAfterPrepare: 'relayed',
      })
      const step = buildStepObject({ includingExecution: true })

      const parsedError = await parseEthereumErrors(
        error,
        step,
        step.execution!.actions[0]
      )

      expect(parsedError).toBe(error)
      expect(parsedError).toBeInstanceOf(ExecuteStepRetryError)
    })
  })

  describe('when the wallet rejects the EIP-7702 upgrade', () => {
    const rejection = () => {
      const error = new Error('Wallet declined the 7702 upgrade.')
      Object.defineProperty(error, 'cause', {
        value: new AtomicReadyWalletRejectedUpgradeError(new Error('rejected')),
      })
      return error
    }

    it('asks for an unbatched retry on the first attempt', async () => {
      const parsedError = await parseEthereumErrors(rejection())

      expect(parsedError).toBeInstanceOf(ExecuteStepRetryError)
      expect((parsedError as ExecuteStepRetryError).retryParams).toEqual({
        atomicityNotReady: true,
      })
    })

    it('asks for no second retry once the step was replayed for another reason', async () => {
      // `executeRoute` replays a step once; a second request would escape it.
      const parsedError = await parseEthereumErrors(
        rejection(),
        undefined,
        undefined,
        {
          strategyAfterPrepare: 'relayed',
        }
      )

      expect(parsedError).toBeInstanceOf(SDKError)
    })
  })

  describe('when a SDKError is passed', async () => {
    it('should return the original error', async () => {
      const error = new SDKError(
        new BaseError(
          ErrorName.UnknownError,
          LiFiErrorCode.InternalError,
          'there was an error'
        )
      )

      const parsedError = await parseEthereumErrors(error)

      expect(parsedError).toBe(error)
      assertSDKError(parsedError)
      expect(parsedError.step).toBeUndefined()
      expect(parsedError.action).toBeUndefined()
    })
  })

  describe('when step and action is passed', () => {
    it('should return the original error with step and action added', async () => {
      const error = new SDKError(
        new BaseError(
          ErrorName.UnknownError,
          LiFiErrorCode.InternalError,
          'there was an error'
        )
      )

      const step = buildStepObject({ includingExecution: true })
      const action = step.execution!.actions[0]

      const parsedError = await parseEthereumErrors(error, step, action)

      expect(parsedError).toBe(error)
      assertSDKError(parsedError)
      expect(parsedError.step).toBe(step)
      expect(parsedError.action).toBe(action)
    })
  })

  describe('when the SDKError already has a step and action', () => {
    it('should return the original error with the existing step and action specified', async () => {
      const expectedStep = buildStepObject({ includingExecution: true })
      const expectedAction = expectedStep.execution!.actions[0]

      const error = new SDKError(
        new BaseError(
          ErrorName.UnknownError,
          LiFiErrorCode.InternalError,
          'there was an error'
        ),
        expectedStep,
        expectedAction
      )

      const step = buildStepObject({ includingExecution: true })
      const action = step.execution!.actions[0]

      const parsedError = await parseEthereumErrors(error, step, action)

      expect(parsedError).toBe(error)
      assertSDKError(parsedError)
      expect(parsedError.step).toBe(expectedStep)
      expect(parsedError.action).toBe(expectedAction)
    })
  })

  describe('when a BaseError is passed', () => {
    it('should return the BaseError as the cause on a SDKError', async () => {
      const error = new BaseError(
        ErrorName.BalanceError,
        LiFiErrorCode.BalanceError,
        'there was an error'
      )

      const parsedError = await parseEthereumErrors(error)

      expect(parsedError).toBeInstanceOf(SDKError)
      assertSDKError(parsedError)
      expect(parsedError.step).toBeUndefined()
      expect(parsedError.action).toBeUndefined()
      expect(parsedError.cause).toBe(error)
    })

    describe('when step and action is passed', () => {
      it('should return the SDKError with step and action added', async () => {
        const error = new BaseError(
          ErrorName.BalanceError,
          LiFiErrorCode.BalanceError,
          'there was an error'
        )

        const step = buildStepObject({ includingExecution: true })
        const action = step.execution!.actions[0]

        const parsedError = await parseEthereumErrors(error, step, action)

        expect(parsedError).toBeInstanceOf(SDKError)
        assertSDKError(parsedError)
        expect(parsedError.step).toBe(step)
        expect(parsedError.action).toBe(action)
        expect(parsedError.cause).toBe(error)
      })
    })
  })

  describe('when a generic Error is passed', () => {
    it('should return the Error as the cause on a BaseError which is wrapped in an SDKError', async () => {
      const error = new Error('Somethings fishy')

      const parsedError = await parseEthereumErrors(error)
      expect(parsedError).toBeInstanceOf(SDKError)
      assertSDKError(parsedError)
      expect(parsedError.step).toBeUndefined()
      expect(parsedError.action).toBeUndefined()

      const baseError = parsedError.cause
      expect(baseError).toBeInstanceOf(BaseError)

      const causeError = baseError!.cause
      expect(causeError).toBe(error)
    })

    describe('when step and action is passed', () => {
      it('should return an SDKError with step and action added', async () => {
        const error = new Error('Somethings fishy')

        const step = buildStepObject({ includingExecution: true })
        const action = step.execution?.actions[0]

        const parsedError = await parseEthereumErrors(error, step, action)
        expect(parsedError).toBeInstanceOf(SDKError)
        assertSDKError(parsedError)
        expect(parsedError.step).toBe(step)
        expect(parsedError.action).toBe(action)
      })
    })
  })

  describe('when specific Errors are passed', () => {
    describe('when the error is the viem UserRejectedRequestError error', () => {
      it('should return the BaseError with the SignatureRejected code as the cause on a SDKError', async () => {
        const mockViemError = new Error()
        const UserRejectedRequestError = new Error()
        UserRejectedRequestError.name = 'UserRejectedRequestError'
        mockViemError.cause = UserRejectedRequestError

        const parsedError = await parseEthereumErrors(mockViemError)

        expect(parsedError).toBeInstanceOf(SDKError)
        assertSDKError(parsedError)

        const baseError = parsedError.cause
        expect(baseError).toBeInstanceOf(TransactionError)
        expect(baseError.code).toEqual(LiFiErrorCode.SignatureRejected)

        expect(baseError.cause?.cause).toBe(UserRejectedRequestError)
      })
    })

    describe('when the error is a raw EIP-1193 4001 rejection', () => {
      it('should return the SignatureRejected code', async () => {
        const rejection = Object.assign(
          new Error('User rejected the request.'),
          { code: 4001 }
        )

        const parsedError = await parseEthereumErrors(rejection)

        assertSDKError(parsedError)
        expect(parsedError.code).toBe(LiFiErrorCode.SignatureRejected)
        expect(parsedError.cause?.cause).toBe(rejection)
      })

      it('should return the SignatureRejected code when the rejection is the cause', async () => {
        const rejection = Object.assign(
          new Error('User rejected the request.'),
          { code: 4001 }
        )
        const error = new Error('Switch failed.', { cause: rejection })

        const parsedError = await parseEthereumErrors(error)

        assertSDKError(parsedError)
        expect(parsedError.code).toBe(LiFiErrorCode.SignatureRejected)
        expect(parsedError.cause?.cause).toBe(error)
      })
    })

    describe('when the message is only "User rejected the request"', () => {
      it('maps it to SignatureRejected', async () => {
        const rejection = new Error('User rejected the request')

        const parsedError = await parseEthereumErrors(rejection)

        assertSDKError(parsedError)
        expect(parsedError.cause).toBeInstanceOf(TransactionError)
        expect(parsedError.code).toBe(LiFiErrorCode.SignatureRejected)
        expect(parsedError.cause.cause).toBe(rejection)
      })

      it('does not treat a longer message that contains that text as a rejection', async () => {
        const error = new Error(
          'User rejected the request: the node refused the call'
        )

        const parsedError = await parseEthereumErrors(error)

        assertSDKError(parsedError)
        expect(parsedError.cause).toBeInstanceOf(UnknownError)
      })
    })
  })

  // The batched wait handles an unknown bundle first. Its errors carry the
  // viem error as a cause, and the parser must keep their codes.
  describe('when the batched wait reports a bundle the wallet does not know', () => {
    const unknownBundle = (): UnknownBundleIdError =>
      new UnknownBundleIdError(new Error('No matching bundle found'))

    it.each([
      {
        outcome: 'a bundle never sent',
        error: () =>
          new TransactionError(
            LiFiErrorCode.SignatureRejected,
            'The wallet has no record of the call bundle. The SDK treats it as never sent.',
            unknownBundle(),
            { final: true }
          ),
      },
      {
        outcome: 'an unknown bundle',
        error: () =>
          new TransactionError(
            LiFiErrorCode.CallBundleNotFound,
            'The wallet has no record of the call bundle.',
            unknownBundle()
          ),
      },
    ])('keeps the code of $outcome', async ({ error }) => {
      const transactionError = error()

      const parsedError = await parseEthereumErrors(transactionError)

      assertSDKError(parsedError)
      expect(parsedError.cause).toBe(transactionError)
      expect(parsedError.code).toBe(transactionError.code)
      expect(isFinalTransactionError(parsedError)).toBe(transactionError.final)
    })

    // The batched wait handles 5730 first, so no call reaches the parser
    // with it today. If one does, the bundle may still land.
    it('maps a raw UnknownBundleIdError to CallBundleNotFound, which is not final', async () => {
      const error = unknownBundle()

      const parsedError = await parseEthereumErrors(error)

      assertSDKError(parsedError)
      expect(parsedError.code).toBe(LiFiErrorCode.CallBundleNotFound)
      expect(parsedError.cause).toBeInstanceOf(TransactionError)
      expect(parsedError.cause?.cause).toBe(error)
      expect(isFinalTransactionError(parsedError)).toBe(false)
    })
  })

  describe('when the error is a Transaction reverted error caused by low gas', () => {
    it('should return the TransactionError with the GasLimitError code and GasLimitLow message', async () => {
      vi.spyOn(helpers, 'fetchTxErrorDetails').mockResolvedValue({
        error_message: 'out of gas',
      })

      const mockTransactionError = new TransactionError(
        LiFiErrorCode.TransactionFailed,
        ErrorMessage.TransactionReverted
      )

      const mockStep = {
        action: {
          fromChainId: 10,
        },
      } as LiFiStep

      const mockAction = {
        txHash:
          '0x5c73f72a72a75d8b716ed42cd620042f53b958f028d0c9ad772908b7791c017b',
      } as ExecutionAction

      const parsedError = await parseEthereumErrors(
        mockTransactionError,
        mockStep,
        mockAction
      )

      expect(parsedError).toBeInstanceOf(SDKError)
      assertSDKError(parsedError)

      const baseError = parsedError.cause
      expect(baseError).toBeInstanceOf(TransactionError)
      expect(baseError.code).toEqual(LiFiErrorCode.GasLimitError)
      expect(baseError.message).toEqual(ErrorMessage.GasLimitLow)
      expect(baseError.cause).toBe(mockTransactionError)

      vi.clearAllMocks()
    })
  })

  describe('when the transaction reverted on chain', () => {
    const step = { action: { fromChainId: 42161 } } as LiFiStep
    const action = {
      txHash:
        '0x1a6b84d8d7cbcc72e76be7c40a40a70158e52292907959ac67e904a5488d9d29',
    } as ExecutionAction
    const revertedError = () =>
      new TransactionError(
        LiFiErrorCode.TransactionFailed,
        ErrorMessage.TransactionReverted,
        undefined,
        { final: true }
      )
    const tenderlyTx = (frame: Record<string, unknown>) => ({
      error_message: 'execution reverted',
      error_info: { error_message: 'execution reverted' },
      call_trace: [
        { call_type: 'CALL', error: 'execution reverted', ...frame },
      ],
    })

    it.each([
      {
        kind: 'a slippage revert',
        details: tenderlyTx({ output: '0x39d35496' }),
        code: LiFiErrorCode.SlippageError,
        message:
          'The price moved beyond your slippage tolerance before the transaction was mined.',
      },
      {
        kind: 'an expired signature',
        details: tenderlyTx({ output: '0x0819bdcd' }),
        code: LiFiErrorCode.TransactionExpired,
        message:
          'The quote or signature expired before the transaction was mined.',
      },
    ])(
      'names $kind and keeps the revert as the cause',
      async ({ details, code, message }) => {
        vi.spyOn(helpers, 'fetchTxErrorDetails').mockResolvedValue(details)
        const error = revertedError()

        const parsedError = await parseEthereumErrors(error, step, action)

        assertSDKError(parsedError)
        expect(parsedError.code).toBe(code)
        expect(parsedError.cause).toBeInstanceOf(TransactionError)
        expect(parsedError.cause.message).toBe(message)
        expect(parsedError.cause.cause).toBe(error)
        expect(parsedError.action).toBe(action)
        expect(isFinalTransactionError(parsedError)).toBe(true)
        expect(helpers.fetchTxErrorDetails).toHaveBeenCalledWith(
          action.txHash,
          step.action.fromChainId
        )
      }
    )

    it.each([
      {
        kind: 'an unknown revert',
        details: tenderlyTx({ output: '0x82b42900' }),
      },
      { kind: 'no Tenderly details', details: undefined },
    ])('keeps the reverted error for $kind', async ({ details }) => {
      vi.spyOn(helpers, 'fetchTxErrorDetails').mockResolvedValue(details)
      const error = revertedError()

      const parsedError = await parseEthereumErrors(error, step, action)

      assertSDKError(parsedError)
      expect(parsedError.cause).toBe(error)
      expect(parsedError.code).toBe(LiFiErrorCode.TransactionFailed)
      expect(isFinalTransactionError(parsedError)).toBe(true)
    })

    it('reports out of gas first, even with a slippage reason in the trace', async () => {
      vi.spyOn(helpers, 'fetchTxErrorDetails').mockResolvedValue({
        ...tenderlyTx({ errorMessage: 'Too little received' }),
        error_message: 'out of gas',
      })

      const parsedError = await parseEthereumErrors(
        revertedError(),
        step,
        action
      )

      assertSDKError(parsedError)
      expect(parsedError.code).toBe(LiFiErrorCode.GasLimitError)
    })
  })

  describe('when the chain switch fails', () => {
    it.each([
      {
        kind: 'a SwitchChainError',
        error: new SwitchChainError(new Error('Unknown Network: eip155:130')),
        code: LiFiErrorCode.ChainSwitchError,
      },
      {
        kind: 'a SwitchChainError caused by an unknown chain (4902)',
        error: new SwitchChainError(
          Object.assign(new Error('Unrecognized chain ID'), { code: 4902 })
        ),
        code: LiFiErrorCode.ChainSwitchError,
      },
      {
        kind: 'a UserRejectedRequestError',
        error: new UserRejectedRequestError(new Error('User rejected.')),
        code: LiFiErrorCode.SignatureRejected,
      },
      {
        kind: 'a SwitchChainError caused by a UserRejectedRequestError',
        error: new SwitchChainError(
          new UserRejectedRequestError(new Error('User rejected.'))
        ),
        code: LiFiErrorCode.SignatureRejected,
      },
      {
        kind: 'a SwitchChainError caused by a Safe -32000 rejection',
        error: new SwitchChainError(
          Object.assign(new Error('User rejected transaction'), {
            code: -32000,
          })
        ),
        code: LiFiErrorCode.SignatureRejected,
      },
      {
        kind: 'a SwitchChainError caused by a -32603 error',
        error: new SwitchChainError(
          Object.assign(new Error('Pop up window failed to open'), {
            code: -32603,
          })
        ),
        code: LiFiErrorCode.TransactionRejected,
      },
    ])('should give the matching code for $kind', async ({ error, code }) => {
      const step = buildStepObject({ includingExecution: true })

      const parsedError = await parseEthereumErrors(error, step)

      assertSDKError(parsedError)
      expect(parsedError.code).toBe(code)
      expect(parsedError.cause?.cause).toBe(error)
    })
  })

  describe('when the wallet refuses the send because it is on another chain', () => {
    // The cause chain Sentry shows for JUMPER-FRONT-8Z.
    const metaMaskConnectError = () =>
      new TransactionExecutionError(
        new InvalidParamsRpcError(
          new Error(
            'Chain ID must match the dApp selected network: Got 0x1, expected 0xa4b1'
          )
        ),
        {} as any
      )

    it.each([
      {
        kind: 'the MetaMask Connect error inside a TransactionExecutionError',
        error: metaMaskConnectError(),
      },
      {
        kind: 'the raw MetaMask Connect error',
        error: new Error(
          'Chain ID must match the dApp selected network: Got 0x1, expected 0xa4b1'
        ),
      },
      {
        kind: 'a viem ChainMismatchError',
        error: new ChainMismatchError({
          chain: { id: 5042, name: 'Arc' } as any,
          currentChainId: 4663,
        }),
      },
    ])(
      'should give ChainSwitchError with a clear message for $kind',
      async ({ error }) => {
        const step = buildStepObject({ includingExecution: true })

        const parsedError = await parseEthereumErrors(error, step)

        assertSDKError(parsedError)
        expect(parsedError.code).toBe(LiFiErrorCode.ChainSwitchError)
        expect(parsedError.cause?.message).toContain(
          `The wallet is not on the chain of this step (chain id ${step.action.fromChainId})`
        )
        expect(parsedError.cause?.cause).toBe(error)
      }
    )

    it.each([
      {
        kind: 'a 4001 rejection',
        error: Object.assign(
          new Error('Chain ID must match the dApp selected network'),
          { code: 4001 }
        ),
      },
      {
        kind: 'a Safe -32000 rejection',
        error: Object.assign(new Error('User rejected transaction'), {
          cause: Object.assign(
            new Error('Chain ID must match the dApp selected network'),
            { code: -32000 }
          ),
        }),
      },
    ])('should still give SignatureRejected for $kind', async ({ error }) => {
      const step = buildStepObject({ includingExecution: true })

      const parsedError = await parseEthereumErrors(error, step)

      assertSDKError(parsedError)
      expect(parsedError.code).toBe(LiFiErrorCode.SignatureRejected)
    })

    it('should not match an unrelated error', async () => {
      const parsedError = await parseEthereumErrors(
        new Error('execution reverted')
      )

      assertSDKError(parsedError)
      expect(parsedError.code).not.toBe(LiFiErrorCode.ChainSwitchError)
    })
  })
})
