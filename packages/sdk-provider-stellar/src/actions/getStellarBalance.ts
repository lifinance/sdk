import {
  type SDKClient,
  type Token,
  type TokenAmount,
  withDedupe,
} from '@lifi/sdk'
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  scValToNative,
  TransactionBuilder,
} from '@stellar/stellar-sdk'
import { Api } from '@stellar/stellar-sdk/rpc'
import { callStellarRpcsWithRetry } from '../client/getStellarRpc.js'
import { getStellarNetworkPassphrase } from '../client/stellarNetwork.js'

type SacBalanceResult = {
  /** Absent when the balance could not be read. */
  amount: bigint | undefined
  /** Ledger the simulation was evaluated against. */
  latestLedger: bigint
}

/**
 * Fetches Stellar token balances for a wallet.
 *
 * Every LI.FI Stellar token — including native XLM — is addressed by its Soroban
 * Stellar-Asset-Contract (SAC) `C`-address (see backend EXBE-245). We therefore
 * read each balance uniformly by simulating the SAC `balance(account)` call over
 * Stellar RPC, which works for native XLM, wrapped classic assets, and
 * Soroban-native tokens alike. Each token is read on its own chain's network.
 */
export const getStellarBalance = async (
  client: SDKClient,
  walletAddress: string,
  tokens: Token[]
): Promise<TokenAmount[]> => {
  if (tokens.length === 0) {
    return []
  }

  const results = await Promise.all(
    tokens.map((token) =>
      withDedupe(() => getSacBalance(client, walletAddress, token), {
        id: `${getStellarBalance.name}.${token.chainId}.${walletAddress}.${token.address}`,
      }).then(
        (value) => ({ value, error: undefined as Error | undefined }),
        (error) => ({
          value: undefined,
          error: error instanceof Error ? error : new Error(String(error)),
        })
      )
    )
  )

  // Every read failed — the RPC list is unreachable, or the chain is not served
  // at all. Returning tokens with neither an amount nor a blockNumber reads to
  // consumers as a balance that has yet to settle, so they would poll forever
  // instead of seeing the failure.
  const firstError = results.find((result) => result.error)?.error
  if (firstError && results.every((result) => !result.value)) {
    throw firstError
  }

  // Consumers treat a missing blockNumber as an unsettled read and keep
  // polling, so every token must carry one. The ledger rides along on the
  // simulation response; a token whose read threw borrows the batch's newest.
  const fallbackBlockNumber = results.reduce<bigint | undefined>(
    (latest, result) =>
      result.value &&
      (latest === undefined || result.value.latestLedger > latest)
        ? result.value.latestLedger
        : latest,
    undefined
  )

  return tokens.map((token, index) => {
    const result = results[index].value
    const blockNumber = result?.latestLedger ?? fallbackBlockNumber
    return result?.amount !== undefined
      ? { ...token, amount: result.amount, blockNumber }
      : { ...token, blockNumber }
  })
}

/**
 * Simulates a read-only `balance(account)` call on the token's SAC and decodes
 * the returned i128 into a bigint. The amount is `undefined` when the balance
 * cannot be read (e.g. contract not found, account not funded); the ledger the
 * simulation ran against is reported either way.
 */
const getSacBalance = async (
  client: SDKClient,
  walletAddress: string,
  token: Token
): Promise<SacBalanceResult> => {
  return callStellarRpcsWithRetry(client, token.chainId, async (server) => {
    // A zero-sequence account is sufficient for read-only simulation.
    const source = new Account(walletAddress, '0')
    const contract = new Contract(token.address)
    const transaction = new TransactionBuilder(source, {
      fee: BASE_FEE,
      networkPassphrase: getStellarNetworkPassphrase(token.chainId),
    })
      .addOperation(
        contract.call('balance', Address.fromString(walletAddress).toScVal())
      )
      .setTimeout(30)
      .build()

    const simulation = await server.simulateTransaction(transaction)
    const latestLedger = BigInt(simulation.latestLedger)
    if (!Api.isSimulationSuccess(simulation) || !simulation.result) {
      return { amount: undefined, latestLedger }
    }
    const value = scValToNative(simulation.result.retval)
    return {
      amount: value != null ? BigInt(value) : undefined,
      latestLedger,
    }
  })
}
