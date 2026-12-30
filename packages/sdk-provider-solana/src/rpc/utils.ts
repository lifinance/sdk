import { type SDKClient, withTimeout } from '@lifi/sdk'
import { getJitoRpcs, getSolanaRpcs } from './registry.js'
import type { JitoRpcType, SolanaRpcType } from './types.js'

export type RetryOptions = {
  /** Time in ms each RPC gets before the next one is tried. */
  timeout?: number
}

/** `signal` aborts when the RPC timed out and the next one is tried. */
type RetryCall<Rpc, R> = (rpc: Rpc, signal: AbortSignal) => Promise<R>

type RetryFn<Rpc> = <R>(
  client: SDKClient,
  fn: RetryCall<Rpc, R>,
  options?: RetryOptions
) => Promise<R>

/**
 * Calls a function on RPC instances with retry logic.
 * Tries each RPC in sequence until one succeeds.
 *
 * @typeParam T - The type of the RPC instance.
 * @typeParam R - The return type of the function.
 * @param rpcs - An array of RPC instances to try.
 * @param fn - The async function to execute on each RPC until one succeeds.
 * It receives a signal to pass to the request, aborted when the RPC fails.
 * @param options - `timeout` moves on from an RPC that does not answer in time.
 * @returns The result from the first successful RPC call.
 * @throws {Error} If no RPCs are available.
 * @throws {AggregateError} If all RPCs fail, containing all individual errors.
 *
 * @example
 * ```ts
 * const rpcs = await getSolanaRpcs(client)
 * const result = await callWithRetry(rpcs, (rpc, abortSignal) =>
 *   rpc.getBalance(address).send({ abortSignal })
 * )
 * ```
 */
export async function callWithRetry<T, R>(
  rpcs: T[],
  fn: RetryCall<T, R>,
  { timeout }: RetryOptions = {}
): Promise<R> {
  if (rpcs.length === 0) {
    throw new Error('No RPCs available')
  }

  const errors: Error[] = []
  for (const rpc of rpcs) {
    const controller = new AbortController()
    try {
      return timeout
        ? await withTimeout(() => fn(rpc, controller.signal), {
            timeout,
            errorInstance: new Error(`RPC call timed out after ${timeout} ms.`),
          })
        : await fn(rpc, controller.signal)
    } catch (error) {
      // Cancel the request a timeout left running before trying the next RPC.
      controller.abort()
      errors.push(error instanceof Error ? error : new Error(String(error)))
    }
  }

  throw new AggregateError(errors, `All ${rpcs.length} RPCs failed`)
}

/**
 * Creates a retry function for a specific RPC type.
 * @internal
 */
const createRetryFn =
  <T>(getRpcs: (client: SDKClient) => Promise<T[]>) =>
  async <R>(
    client: SDKClient,
    fn: RetryCall<T, R>,
    options?: RetryOptions
  ): Promise<R> => {
    const rpcs = await getRpcs(client)
    return callWithRetry(rpcs, fn, options)
  }

/**
 * Calls a function on Solana RPC instances with retry logic.
 * Automatically fetches available Solana RPCs and tries each in sequence.
 *
 * @typeParam R - The return type of the function.
 * @param client - The SDK client used to fetch RPC URLs.
 * @param fn - The async function to execute on each RPC until one succeeds.
 * @returns The result from the first successful RPC call.
 * @throws {Error} If no Solana RPCs are available.
 * @throws {AggregateError} If all RPCs fail.
 *
 * @example
 * ```ts
 * const balance = await callSolanaRpcsWithRetry(client, (rpc) =>
 *   rpc.getBalance(address).send()
 * )
 * ```
 */
export const callSolanaRpcsWithRetry: RetryFn<SolanaRpcType> =
  createRetryFn(getSolanaRpcs)

/**
 * Calls a function on Jito RPC instances with retry logic.
 * Automatically fetches available Jito RPCs and tries each in sequence.
 *
 * @typeParam R - The return type of the function.
 * @param client - The SDK client used to fetch RPC URLs.
 * @param fn - The async function to execute on each RPC until one succeeds.
 * @returns The result from the first successful RPC call.
 * @throws {Error} If no Jito RPCs are available.
 * @throws {AggregateError} If all RPCs fail.
 *
 * @example
 * ```ts
 * const tipAccounts = await callJitoRpcsWithRetry(client, (rpc) =>
 *   rpc.getTipAccounts().send()
 * )
 * ```
 */
export const callJitoRpcsWithRetry: RetryFn<JitoRpcType> = createRetryFn(
  // The probe diagnosis `getJitoRpcs` reports alongside the list is for the
  // bundle path's error message; a sequential retry only needs the list.
  async (client) => (await getJitoRpcs(client)).rpcs
)
