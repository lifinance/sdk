import { LiFiErrorCode, type LiFiStep, type Route } from '@lifi/sdk'
import {
  type Address,
  encodeFunctionData,
  numberToHex,
  parseAbi,
  toHex,
} from 'viem'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  API_URL,
  buildNetworkRoute,
  buildNetworkStep,
  createFakeNetwork,
  DIAMOND_ADDRESS,
  type FakeNetwork,
  type NetworkPage,
  openNetworkPage,
  POL,
  SOURCE_CHAIN_ID,
  USDC,
  USDC_POLYGON,
  USDT,
} from './network.mock.js'

const FROM_AMOUNT = '1500000'
/** The native source of the multi-swap: only the `value` of the swap names it. */
const NATIVE_AMOUNT = 5n * 10n ** 18n

const abi = parseAbi([
  'function approve(address spender, uint256 amount) returns (bool)',
  'function swap(bytes32 quoteId, address fromToken, uint256 fromAmount, address toToken) payable',
])

let network: FakeNetwork
/** What a balance read answers for the native token. */
let nativeBalance: bigint
/** Runs when the API is asked for the transaction of a step. */
let onStepTransaction: (step: LiFiStep) => void

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
  })

/**
 * The multi-swap API: `/stepTransaction` returns the transaction it was sent,
 * and a mined transaction is `DONE`. Everything else is the shared fake.
 */
const fetchMultiSwap: typeof fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input)
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
  if (url.startsWith(`${API_URL}/advanced/stepTransaction`)) {
    onStepTransaction(body)
    return json(body)
  }
  if (url.startsWith(`${API_URL}/status`)) {
    const txHash = new URL(url).searchParams.get('txHash')
    const side = { txHash, chainId: SOURCE_CHAIN_ID, amount: FROM_AMOUNT }
    return json({
      status: 'DONE',
      substatus: 'COMPLETED',
      sending: { ...side, token: USDC },
      receiving: { ...side, token: USDT },
    })
  }
  const response = await network.fetch(input, init)
  // viem can batch a balance read with other requests.
  const requests: { id: number; method?: string }[] = [body].flat()
  const balanceIds = requests
    .filter(({ method }) => method === 'eth_getBalance')
    .map(({ id }) => id)
  if (balanceIds.length === 0) {
    return response
  }
  const answers = await response.json()
  for (const answer of [answers].flat()) {
    if (balanceIds.includes(answer.id)) {
      answer.result = numberToHex(nativeBalance)
    }
  }
  return json(answers)
}

const withTransaction = (
  step: LiFiStep,
  to: string,
  data: string,
  value: bigint
): LiFiStep => ({
  ...step,
  transactionRequest: {
    chainId: SOURCE_CHAIN_ID,
    to,
    data,
    value: numberToHex(value),
  },
})

const approval = (): LiFiStep => {
  const step = buildNetworkStep({
    id: 'approval',
    fromToken: USDC,
    toToken: USDC,
    fromAmount: FROM_AMOUNT,
    toAmount: FROM_AMOUNT,
    tool: 'jmp-compose',
  })
  step.estimate.skipApproval = true
  return withTransaction(
    step,
    USDC_POLYGON,
    encodeFunctionData({
      abi,
      functionName: 'approve',
      args: [DIAMOND_ADDRESS, BigInt(FROM_AMOUNT)],
    }),
    0n
  )
}

const swap = (): LiFiStep =>
  withTransaction(
    buildNetworkStep({
      id: 'swap',
      fromToken: USDC,
      toToken: USDT,
      fromAmount: FROM_AMOUNT,
      toAmount: FROM_AMOUNT,
      tool: 'jmp-compose',
    }),
    DIAMOND_ADDRESS,
    encodeFunctionData({
      abi,
      functionName: 'swap',
      args: [
        toHex(1, { size: 32 }),
        USDC_POLYGON,
        BigInt(FROM_AMOUNT),
        USDT.address as Address,
      ],
    }),
    NATIVE_AMOUNT
  )

const open = (route: Route): NetworkPage => openNetworkPage({ network, route })

/** Runs `promise` with fake timers, so the balance retries take no time. */
const settle = async <T>(promise: Promise<T>): Promise<T> => {
  let settled = false
  const done = promise.finally(() => {
    settled = true
  })
  done.catch(() => undefined)
  while (!settled) {
    await vi.advanceTimersByTimeAsync(50)
  }
  return done
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  nativeBalance = NATIVE_AMOUNT - 1n
  onStepTransaction = () => undefined
  network = createFakeNetwork({
    allowances: [{ token: USDC_POLYGON, amount: 0n }],
  })
  vi.stubGlobal('fetch', fetchMultiSwap)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  expect(network.unknown).toEqual([])
})

describe('a multi-swap with a native source, run step by step (JUM-2137)', () => {
  it('stops before the approval when the native balance is too low', async () => {
    const page = open(buildNetworkRoute([approval(), swap()]))

    await expect(settle(page.runExpectingFailure())).resolves.toMatchObject({
      code: LiFiErrorCode.BalanceError,
    })

    expect(network.signed).toEqual([])
    const [first, second] = page.latest().steps
    expect(first.execution?.status).toBe('FAILED')
    expect(second.execution).toBeUndefined()
  })

  it('runs on "Try again" once the wallet holds enough', async () => {
    const page = open(buildNetworkRoute([approval(), swap()]))
    await settle(page.runExpectingFailure())

    nativeBalance = NATIVE_AMOUNT
    const route = await settle(page.retry())

    expect(route.steps.map((step) => step.execution?.status)).toEqual([
      'DONE',
      'DONE',
    ])
    expect(network.signed.map(({ to, value }) => ({ to, value }))).toEqual([
      { to: USDC_POLYGON, value: 0n },
      { to: DIAMOND_ADDRESS, value: NATIVE_AMOUNT },
    ])
  })

  it('stops the swap when the native balance drops after the approval, also on "Try again"', async () => {
    nativeBalance = NATIVE_AMOUNT
    onStepTransaction = (step) => {
      if (step.id === 'approval') {
        nativeBalance = NATIVE_AMOUNT - 1n
      }
    }
    const page = open(buildNetworkRoute([approval(), swap()]))
    const tooLow = { code: LiFiErrorCode.BalanceError }

    await expect(settle(page.runExpectingFailure())).resolves.toMatchObject(
      tooLow
    )
    expect(page.latest().steps[0].execution?.status).toBe('DONE')
    await expect(settle(page.retry())).rejects.toMatchObject(tooLow)
    expect(network.signed.map(({ to }) => to)).toEqual([USDC_POLYGON])

    nativeBalance = NATIVE_AMOUNT
    await settle(page.retry())
    expect(network.signed.map(({ to }) => to)).toEqual([
      USDC_POLYGON,
      DIAMOND_ADDRESS,
    ])
  })

  it('runs a step whose value is only its native fee with exactly that balance', async () => {
    network = createFakeNetwork({
      allowances: [{ token: USDC_POLYGON, amount: BigInt(FROM_AMOUNT) }],
    })
    const step = swap()
    step.estimate.feeCosts = [
      {
        name: 'Message fee',
        description: '',
        percentage: '0',
        amount: NATIVE_AMOUNT.toString(),
        amountUSD: '1',
        included: false,
        token: POL,
      },
    ]
    nativeBalance = NATIVE_AMOUNT

    await settle(open(buildNetworkRoute([step])).run())

    expect(network.signed.map(({ value }) => value)).toEqual([NATIVE_AMOUNT])
  })

  it('stops a route that is only the swap, because the token is already approved', async () => {
    network = createFakeNetwork({
      allowances: [{ token: USDC_POLYGON, amount: BigInt(FROM_AMOUNT) }],
    })
    const page = open(buildNetworkRoute([swap()]))

    await expect(settle(page.runExpectingFailure())).resolves.toMatchObject({
      code: LiFiErrorCode.BalanceError,
    })

    expect(network.signed).toEqual([])
  })
})
