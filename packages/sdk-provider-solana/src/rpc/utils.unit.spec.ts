import { afterEach, describe, expect, it, vi } from 'vitest'
import { callWithRetry } from './utils.js'

const hangs = (): Promise<never> => new Promise(() => {})

afterEach(() => {
  vi.useRealTimers()
})

describe('callWithRetry', () => {
  it('moves on from an RPC that does not answer within the timeout', async () => {
    vi.useFakeTimers()
    const fn = vi.fn((rpc: string) =>
      rpc === 'hung' ? hangs() : Promise.resolve(`ok from ${rpc}`)
    )

    const result = callWithRetry(['hung', 'next'], fn, { timeout: 5_000 })
    await vi.advanceTimersByTimeAsync(5_000)

    await expect(result).resolves.toBe('ok from next')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('aborts the request of an RPC that timed out', async () => {
    vi.useFakeTimers()
    const signals: AbortSignal[] = []
    const fn = vi.fn((rpc: string, signal: AbortSignal) => {
      signals.push(signal)
      return rpc === 'hung' ? hangs() : Promise.resolve('ok')
    })

    const result = callWithRetry(['hung', 'next'], fn, { timeout: 5_000 })
    await vi.advanceTimersByTimeAsync(5_000)

    await expect(result).resolves.toBe('ok')
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false])
  })

  it('reports every timed-out RPC when none answers', async () => {
    vi.useFakeTimers()
    const result = callWithRetry(['a', 'b'], hangs, { timeout: 5_000 })
    const settled = result.catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(10_000)

    const error = (await settled) as AggregateError
    expect(error).toBeInstanceOf(AggregateError)
    expect(error.errors.map((e: Error) => e.message)).toEqual([
      'RPC call timed out after 5000 ms.',
      'RPC call timed out after 5000 ms.',
    ])
  })

  it('waits for an RPC without a timeout', async () => {
    vi.useFakeTimers()
    const fn = vi.fn(
      () =>
        new Promise<string>((resolve) =>
          setTimeout(() => resolve('ok'), 60_000)
        )
    )

    const result = callWithRetry(['slow', 'next'], fn)
    await vi.advanceTimersByTimeAsync(60_000)

    await expect(result).resolves.toBe('ok')
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
