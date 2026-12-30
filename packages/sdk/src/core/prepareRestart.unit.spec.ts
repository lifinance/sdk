import { ChainType } from '@lifi/types'
import { describe, expect, it } from 'vitest'
import type {
  ExecutionAction,
  RouteExtended,
  SDKClient,
} from '../types/core.js'
import { prepareRestart } from './prepareRestart.js'

const clientOf = (type: ChainType): SDKClient =>
  ({
    providers: [
      { type: ChainType.MVM, isAddress: () => false },
      { type, isAddress: () => true },
    ],
  }) as unknown as SDKClient
const evmClient = clientOf(ChainType.EVM)

const routeWith = (actions: ExecutionAction[]): RouteExtended =>
  ({
    id: 'route-1',
    steps: [
      {
        id: 'step-1',
        transactionRequest: { data: '0xdata' },
        execution: { startedAt: 0, status: 'FAILED', actions },
      },
    ],
  }) as unknown as RouteExtended

const actionsOf = (route: RouteExtended): ExecutionAction[] =>
  route.steps[0].execution!.actions

describe('prepareRestart', () => {
  it('keeps a FAILED tx action with an unknown outcome and sets it to PENDING', () => {
    const route = routeWith([
      { type: 'SET_ALLOWANCE', status: 'DONE', txHash: '0xapprove' },
      {
        type: 'SWAP',
        status: 'FAILED',
        txHash: '0xswap',
        message: 'Swap failed',
        error: { code: 1003, message: 'Transaction confirmation timeout.' },
      },
    ])

    prepareRestart(route, evmClient)

    const [allowance, swap] = actionsOf(route)
    expect(allowance.status).toBe('DONE')
    expect(swap.status).toBe('PENDING')
    expect(swap.txHash).toBe('0xswap')
    expect(swap.error).toBeUndefined()
    expect(swap.message).toBe('Waiting for swap transaction')
    expect(route.steps[0].transactionRequest).toBeUndefined()
  })

  it('keeps an action that has only stored signed bytes', () => {
    const route = routeWith([{ type: 'SWAP', status: 'FAILED', txHex: 'AQID' }])

    prepareRestart(route, evmClient)

    expect(actionsOf(route)).toHaveLength(1)
    expect(actionsOf(route)[0].status).toBe('PENDING')
  })

  it('drops a FAILED tx action with a final outcome', () => {
    const route = routeWith([
      {
        type: 'SWAP',
        status: 'FAILED',
        txHash: '0xswap',
        txFinal: true,
      },
    ])

    prepareRestart(route, evmClient)

    expect(actionsOf(route)).toEqual([])
  })

  it('drops everything when no action has transaction data', () => {
    const route = routeWith([
      { type: 'CHECK_ALLOWANCE', status: 'DONE' },
      { type: 'SWAP', status: 'FAILED' },
    ])

    prepareRestart(route, evmClient)

    expect(actionsOf(route)).toEqual([])
  })

  it('treats every step of a multi-step route on its own', () => {
    const route = {
      id: 'route-2',
      steps: [
        {
          id: 'step-1',
          execution: {
            startedAt: 0,
            status: 'DONE',
            actions: [{ type: 'SWAP', status: 'DONE', txHash: '0xfirst' }],
          },
        },
        {
          id: 'step-2',
          execution: {
            startedAt: 0,
            status: 'FAILED',
            actions: [
              { type: 'CROSS_CHAIN', status: 'FAILED', txHash: '0xsecond' },
            ],
          },
        },
      ],
    } as unknown as RouteExtended

    prepareRestart(route, evmClient)

    expect(route.steps[0].execution!.actions[0]).toMatchObject({
      status: 'DONE',
      txHash: '0xfirst',
    })
    expect(route.steps[1].execution!.actions[0]).toMatchObject({
      status: 'PENDING',
      txHash: '0xsecond',
    })
  })

  it('keeps a DONE bridge action and drops a failed RECEIVING_CHAIN without a hash', () => {
    const route = routeWith([
      { type: 'CROSS_CHAIN', status: 'DONE', txHash: '0xsource' },
      { type: 'RECEIVING_CHAIN', status: 'FAILED' },
    ])

    prepareRestart(route, evmClient)

    expect(actionsOf(route).map((a) => a.type)).toEqual(['CROSS_CHAIN'])
    expect(actionsOf(route)[0].status).toBe('DONE')
  })

  describe('the transaction of a step', () => {
    /** A failed route of two steps that both have a transaction. */
    const restart = (
      stepIdsWithFetchedTransaction: string[] | undefined,
      client = evmClient
    ): unknown[] => {
      const route = {
        id: 'route-1',
        steps: ['step-1', 'step-2'].map((id) => ({
          id,
          action: { fromAddress: '0xabc' },
          transactionRequest: { data: `0x${id}` },
          execution: { startedAt: 0, status: 'FAILED', actions: [] },
        })),
        stepIdsWithFetchedTransaction,
      } as unknown as RouteExtended
      prepareRestart(route, client)
      return route.steps.map((step) => step.transactionRequest?.data)
    }

    it('stays when it came with the route', () => {
      expect(restart([])).toEqual(['0xstep-1', '0xstep-2'])
    })

    it('is dropped when the SDK fetched it', () => {
      expect(restart(['step-2'])).toEqual(['0xstep-1', undefined])
    })

    it('is dropped when an older SDK version ran the route', () => {
      expect(restart(undefined)).toEqual([undefined, undefined])
    })

    // These providers can sign a transaction without asking the API again.
    it.each([ChainType.SVM, ChainType.UTXO, ChainType.MVM, ChainType.TVM])(
      'is dropped on %s',
      (type) => {
        expect(restart([], clientOf(type))).toEqual([undefined, undefined])
      }
    )

    it('is dropped when no provider serves the address', () => {
      const client = { providers: [] } as unknown as SDKClient
      expect(restart([], client)).toEqual([undefined, undefined])
    })
  })
})
