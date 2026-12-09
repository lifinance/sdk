import { ChainId, type Token } from '@lifi/sdk'
import {
  Keypair,
  nativeToScVal,
  Networks,
  StrKey,
  type Transaction,
} from '@stellar/stellar-sdk'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const simulateTransaction = vi.fn()
const rpcChainIds: number[] = []

vi.mock('../client/getStellarRpc.js', () => ({
  callStellarRpcsWithRetry: async (
    _client: unknown,
    chainId: number,
    fn: (server: unknown) => Promise<unknown>
  ) => {
    rpcChainIds.push(chainId)
    return fn({ simulateTransaction })
  },
}))

const { getStellarBalance } = await import('./getStellarBalance.js')

const WALLET = Keypair.random().publicKey()

const token = (fill: number, chainId: number = ChainId.XLM): Token => ({
  address: StrKey.encodeContract(Buffer.alloc(32, fill)),
  chainId,
  decimals: 7,
  symbol: 'TKN',
  name: 'Token',
  priceUSD: '1',
})

const balanceOf = (amount: bigint) => ({
  transactionData: {},
  latestLedger: 99,
  result: { retval: nativeToScVal(amount, { type: 'i128' }) },
})

describe('getStellarBalance', () => {
  beforeEach(() => {
    simulateTransaction.mockReset()
    rpcChainIds.length = 0
  })

  it('returns amounts and the ledger each read ran against', async () => {
    simulateTransaction.mockResolvedValue(balanceOf(500n))

    const [balance] = await getStellarBalance({} as never, WALLET, [token(4)])

    expect(balance.amount).toBe(500n)
    expect(balance.blockNumber).toBe(99n)
  })

  // Consumers read a missing blockNumber as an unsettled balance and poll
  // forever, so a wholly failed batch has to surface as a failure.
  it('throws when every read fails', async () => {
    simulateTransaction.mockRejectedValue(
      new Error('RPC URL not found for chainId: 1500')
    )

    await expect(
      getStellarBalance({} as never, WALLET, [token(4), token(5)])
    ).rejects.toThrow(/RPC URL not found/)
  })

  it('lets a failed read borrow the batch ledger when another read succeeded', async () => {
    simulateTransaction
      .mockRejectedValueOnce(new Error('contract not found'))
      .mockResolvedValue(balanceOf(700n))

    const [failed, ok] = await getStellarBalance({} as never, WALLET, [
      token(4),
      token(5),
    ])

    expect(failed.amount).toBeUndefined()
    expect(failed.blockNumber).toBe(99n)
    expect(ok.amount).toBe(700n)
  })

  it('reads each token on the RPC and network of its own chain', async () => {
    simulateTransaction.mockResolvedValue(balanceOf(1n))

    await getStellarBalance({} as never, WALLET, [
      token(4, ChainId.XLM),
      token(4, ChainId.XLMT),
    ])

    expect(rpcChainIds).toEqual([ChainId.XLM, ChainId.XLMT])
    const passphrases = simulateTransaction.mock.calls.map(
      (call) => (call[0] as Transaction).networkPassphrase
    )
    expect(passphrases).toEqual([Networks.PUBLIC, Networks.TESTNET])
  })
})
