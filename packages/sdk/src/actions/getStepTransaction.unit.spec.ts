import { findDefaultToken } from '@lifi/data-types'
import type { Action, Estimate, LiFiStep, StepTool, Token } from '@lifi/types'
import { ChainId, CoinKey, SVMPriorityFeeLevel } from '@lifi/types'
import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { createClient } from '../client/createClient.js'
import type { LiFiStepRequest } from '../types/actions.js'
import * as request from '../utils/request.js'
import { client, setupTestServer } from './actions.unit.handlers.js'
import { getStepTransaction } from './getStepTransaction.js'

const mockedFetch = vi.spyOn(request, 'request')

describe('getStepTransaction', () => {
  setupTestServer()

  const getAction = ({
    fromChainId = ChainId.BSC,
    fromAmount = '10000000000000',
    fromToken = findDefaultToken(CoinKey.USDC, ChainId.BSC),
    fromAddress = 'some from address', // we don't validate the format of addresses atm
    toChainId = ChainId.DAI,
    toToken = findDefaultToken(CoinKey.USDC, ChainId.DAI),
    toAddress = 'some to address',
    slippage = 0.03,
  }): Action => ({
    fromChainId,
    fromAmount,
    fromToken: fromToken as Token,
    fromAddress,
    toChainId,
    toToken: toToken as Token,
    toAddress,
    slippage,
  })

  const getEstimate = ({
    fromAmount = '10000000000000',
    toAmount = '10000000000000',
    toAmountMin = '999999999999',
    approvalAddress = 'some approval address', // we don't validate the format of addresses atm;
    executionDuration = 300,
    tool = '1inch',
  }): Estimate => ({
    fromAmount,
    toAmount,
    toAmountMin,
    approvalAddress,
    executionDuration,
    tool,
  })

  const getStep = ({
    id = 'some random id',
    type = 'lifi',
    tool = 'some swap tool',
    action = getAction({}),
    estimate = getEstimate({}),
  }: {
    id?: string
    type?: 'lifi'
    tool?: StepTool
    action?: Action
    estimate?: Estimate
  }): LiFiStep => ({
    id,
    type,
    tool,
    toolDetails: {
      key: tool,
      name: tool,
      logoURI: '',
    },
    action,
    estimate,
    includedSteps: [],
  })

  describe('with a swap step', () => {
    // While the validation fails for some users we should not enforce it
    describe.skip('user input is invalid', () => {
      it('should throw Error because of invalid id', async () => {
        const step = getStep({ id: null as unknown as string })

        await expect(getStepTransaction(client, step)).rejects.toThrow(
          'Invalid step.'
        )
        expect(mockedFetch).toHaveBeenCalledTimes(0)
      })

      it('should throw Error because of invalid type', async () => {
        const step = getStep({ type: 42 as unknown as 'lifi' })

        await expect(getStepTransaction(client, step)).rejects.toThrow(
          'Invalid Step'
        )
        expect(mockedFetch).toHaveBeenCalledTimes(0)
      })

      it('should throw Error because of invalid tool', async () => {
        const step = getStep({ tool: null as unknown as StepTool })

        await expect(getStepTransaction(client, step)).rejects.toThrow(
          'Invalid step.'
        )
        expect(mockedFetch).toHaveBeenCalledTimes(0)
      })

      // more indepth checks for the action type should be done once we have real schema validation
      it('should throw Error because of invalid action', async () => {
        const step = getStep({ action: 'xxx' as unknown as Action })

        await expect(getStepTransaction(client, step)).rejects.toThrow(
          'Invalid step.'
        )
        expect(mockedFetch).toHaveBeenCalledTimes(0)
      })

      // more indepth checks for the estimate type should be done once we have real schema validation
      it('should throw Error because of invalid estimate', async () => {
        const step = getStep({
          estimate: 'Is this really an estimate?' as unknown as Estimate,
        })

        await expect(getStepTransaction(client, step)).rejects.toThrow(
          'Invalid step.'
        )
        expect(mockedFetch).toHaveBeenCalledTimes(0)
      })
    })

    describe('user input is valid', () => {
      describe('and the backend call is successful', () => {
        it('call the server once', async () => {
          const step = getStep({})

          await getStepTransaction(client, step)
          expect(mockedFetch).toHaveBeenCalledTimes(1)
        })
      })
    })
  })

  describe('with a Solana step', () => {
    const getSolanaStep = (): LiFiStep =>
      getStep({ action: getAction({ fromChainId: ChainId.SOL }) })

    // `request` accepts `RequestInfo | URL`; every call site here passes a
    // string. Narrowing rather than coercing keeps the assertions below
    // meaningful — `String(new Request(...))` is '[object Request]', which
    // would quietly satisfy `not.toContain('svmPriorityFeeLevel')`.
    const requestedUrl = (): string => {
      const url = mockedFetch.mock.calls[0][1]
      if (typeof url !== 'string') {
        throw new TypeError(
          `expected request() to receive a string URL, received ${typeof url}`
        )
      }
      return url
    }

    it.each([
      SVMPriorityFeeLevel.NORMAL,
      SVMPriorityFeeLevel.FAST,
      SVMPriorityFeeLevel.ULTRA,
    ])(
      'forwards svmPriorityFeeLevel=%s from routeOptions as a query param',
      async (svmPriorityFeeLevel) => {
        const solanaClient = createClient({
          integrator: 'lifi-sdk',
          routeOptions: { svmPriorityFeeLevel },
        })

        await getStepTransaction(solanaClient, getSolanaStep())

        expect(requestedUrl()).toContain(
          `/advanced/stepTransaction?svmPriorityFeeLevel=${svmPriorityFeeLevel}`
        )
      }
    )

    it('omits svmPriorityFeeLevel when not configured', async () => {
      await getStepTransaction(client, getSolanaStep())

      expect(requestedUrl()).not.toContain('svmPriorityFeeLevel')
    })

    it('sends no query string when no Solana route options are set', async () => {
      await getStepTransaction(client, getSolanaStep())

      expect(requestedUrl()).toBe(
        `${client.config.apiUrl}/advanced/stepTransaction`
      )
    })

    // react-native-url-polyfill and similar polyfills do not implement
    // `URLSearchParams.size`.
    it('forwards query params when URLSearchParams has no size', async () => {
      class URLSearchParamsWithoutSize extends URLSearchParams {
        override get size(): number {
          return undefined as unknown as number
        }
      }
      vi.stubGlobal('URLSearchParams', URLSearchParamsWithoutSize)
      try {
        const solanaClient = createClient({
          integrator: 'lifi-sdk',
          routeOptions: {
            svmSponsor: 'sponsor-address',
            svmPriorityFeeLevel: SVMPriorityFeeLevel.FAST,
          },
        })

        await getStepTransaction(solanaClient, getSolanaStep())
      } finally {
        vi.unstubAllGlobals()
      }

      expect(requestedUrl()).toContain(
        `/advanced/stepTransaction?svmSponsor=sponsor-address&svmPriorityFeeLevel=${SVMPriorityFeeLevel.FAST}`
      )
    })

    it('omits svmPriorityFeeLevel for non-Solana steps', async () => {
      const solanaClient = createClient({
        integrator: 'lifi-sdk',
        routeOptions: { svmPriorityFeeLevel: SVMPriorityFeeLevel.FAST },
      })

      await getStepTransaction(solanaClient, getStep({}))

      expect(requestedUrl()).not.toContain('svmPriorityFeeLevel')
    })
  })

  describe('with optional limit-order fields', () => {
    const getOrderStep = (): LiFiStepRequest => ({
      ...getStep({}),
      action: {
        ...getAction({}),
        toAmount: '5000000000000',
        validUntil: 1750000000,
        partiallyFillable: true,
      },
    })

    it('calls the server once', async () => {
      await getStepTransaction(client, getOrderStep())
      expect(mockedFetch).toHaveBeenCalledTimes(1)
    })

    // A type check only: calling the action here would leave its request
    // open while the test server closes.
    it('resolves to the step shape', () => {
      expectTypeOf(getStepTransaction).returns.toEqualTypeOf<
        Promise<LiFiStep>
      >()
    })
  })
})
