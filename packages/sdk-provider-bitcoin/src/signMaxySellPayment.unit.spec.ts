import { type Client, signPsbt } from '@bigmi/core'
import * as ecc from '@bitcoinerlab/secp256k1'
import { address, initEccLib, payments, Psbt, Transaction } from 'bitcoinjs-lib'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { signMaxySellPayment } from './signMaxySellPayment.js'

vi.mock('@bigmi/core', async (original) => ({
  ...(await original<typeof import('@bigmi/core')>()),
  signPsbt: vi.fn(),
}))
const key = new Uint8Array(32).fill(1)
const publicKey = ecc.pointFromScalar(key, true)!
const owner = payments.p2wpkh({ pubkey: publicKey })
const depositAddress = address.toBech32(new Uint8Array(20).fill(5), 0, 'bc')
const taprootDepositAddress = address.toBech32(publicKey.slice(1), 1, 'bc')
const nowSeconds = () => Math.floor(Date.now() / 1000)

function makeFundingTx(script: Uint8Array, value: bigint) {
  const prev = new Transaction()
  prev.addInput(new Uint8Array(32), 0xffffffff)
  prev.addOutput(script, value)
  return prev
}

function setup() {
  const prev = makeFundingTx(owner.output!, 60000n)
  const height = 900000
  return {
    authorization: {
      sats: 50000n,
      payerAddress: owner.address!,
      verifyPayoutLock: vi.fn(
        async (_script: Uint8Array, _height: number) => {}
      ),
    },
    wallet: { account: { address: owner.address } } as Client,
    bitcoin: {
      getBlockCount: vi.fn(async () => height),
      getBlockStats: vi.fn(async ({ blockNumber }) => ({
        height: blockNumber,
        time: nowSeconds() - 60,
      })),
    },
    funding: [{ transactionHex: prev.toHex(), vout: 0 }],
    depositAddress,
    feeSats: 500n,
    maxFeeSats: 800n,
  }
}

beforeEach(() => {
  vi.mocked(signPsbt)
    .mockReset()
    .mockImplementation(async (_, { psbt }) => {
      const parsed = Psbt.fromHex(psbt)
      parsed.signAllInputs({ publicKey, sign: (hash) => ecc.sign(hash, key) })
      return parsed.toHex()
    })
})
describe('direct Maxy sale: paying wallet', () => {
  it('signs the exact deposit and wallet change only between two successful lock checks', async () => {
    const p = setup()
    const signed = Psbt.fromHex(await signMaxySellPayment(p))
    expect(signed.txInputs[0].sequence).toBe(0xfffffffd)
    expect(
      signed.txOutputs.map(({ address, value }) => [address, value])
    ).toEqual([
      [depositAddress, 50000n],
      [owner.address, 9500n],
    ])
    expect(
      signed.validateSignaturesOfAllInputs((pub, hash, sig) =>
        ecc.verify(hash, pub, sig)
      )
    ).toBe(true)
    const [before, after] =
      p.authorization.verifyPayoutLock.mock.invocationCallOrder
    expect(before).toBeLessThan(vi.mocked(signPsbt).mock.invocationCallOrder[0])
    expect(after).toBeGreaterThan(
      vi.mocked(signPsbt).mock.invocationCallOrder[0]
    )
    expect(p.bitcoin.getBlockCount).toHaveBeenCalledTimes(2)
    expect(p.bitcoin.getBlockStats).toHaveBeenCalledTimes(2)
    expect(p.bitcoin.getBlockStats).toHaveBeenCalledWith({
      blockNumber: 900000,
      stats: ['height', 'time'],
    })
  })
  it('initializes ECC for Taproot deposit addresses and accepts wallet-finalized P2WPKH witnesses', async () => {
    initEccLib(undefined)
    const p = setup()
    p.depositAddress = taprootDepositAddress
    vi.mocked(signPsbt).mockImplementationOnce(async (_, { psbt }) => {
      const parsed = Psbt.fromHex(psbt)
      parsed.signAllInputs({ publicKey, sign: (hash) => ecc.sign(hash, key) })
      parsed.finalizeAllInputs()
      return parsed.toHex()
    })
    const signed = Psbt.fromHex(await signMaxySellPayment(p))
    expect(
      signed.validateSignaturesOfAllInputs((pub, hash, sig) =>
        ecc.verify(hash, pub, sig)
      )
    ).toBe(true)
    expect(signed.txOutputs[0].address).toBe(taprootDepositAddress)
  })
  it('supports exact-spend without change and rejects dust change or insufficient funds', async () => {
    const p = setup()
    const exact = makeFundingTx(owner.output!, 50500n)
    const signed = Psbt.fromHex(
      await signMaxySellPayment({
        ...p,
        funding: [{ transactionHex: exact.toHex(), vout: 0 }],
      })
    )
    expect(signed.txOutputs).toHaveLength(1)
    const dust = makeFundingTx(owner.output!, 50793n)
    await expect(
      signMaxySellPayment({
        ...p,
        funding: [{ transactionHex: dust.toHex(), vout: 0 }],
      })
    ).rejects.toThrow('dust change')
    const short = makeFundingTx(owner.output!, 50499n)
    await expect(
      signMaxySellPayment({
        ...p,
        funding: [{ transactionHex: short.toHex(), vout: 0 }],
      })
    ).rejects.toThrow('Insufficient funds')
  })
  it('does not open the BTC wallet if the lock is not payable; does not release a late signature', async () => {
    const p = setup()
    p.authorization.verifyPayoutLock.mockRejectedValueOnce(new Error('no lock'))
    await expect(signMaxySellPayment(p)).rejects.toThrow('no lock')
    expect(signPsbt).not.toHaveBeenCalled()
    p.authorization.verifyPayoutLock
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('expired'))
    await expect(signMaxySellPayment(p)).rejects.toThrow('expired')
    expect(signPsbt).toHaveBeenCalledTimes(1)
  })
  it('rejects excessive/non-bigint fees, bad prevouts, non-P2WPKH payers, and account switches', async () => {
    const p = setup()
    await expect(signMaxySellPayment({ ...p, feeSats: 801n })).rejects.toThrow(
      'miner fee'
    )
    await expect(
      signMaxySellPayment({ ...p, feeSats: 500 as unknown as bigint })
    ).rejects.toThrow('miner fee')
    await expect(
      signMaxySellPayment({ ...p, maxFeeSats: 800 as unknown as bigint })
    ).rejects.toThrow('miner fee')
    await expect(
      signMaxySellPayment({ ...p, funding: [{ ...p.funding[0], vout: 1 }] })
    ).rejects.toThrow('Funding output')
    await expect(
      signMaxySellPayment({ ...p, funding: [p.funding[0], p.funding[0]] })
    ).rejects.toThrow('Duplicate Maxy funding outpoint')
    await expect(
      signMaxySellPayment({
        ...p,
        authorization: {
          ...p.authorization,
          payerAddress: taprootDepositAddress,
        },
        wallet: { account: { address: taprootDepositAddress } } as Client,
      })
    ).rejects.toThrow('mainnet P2WPKH')
    const account = { address: owner.address! }
    const switched = { ...p, wallet: { account } as Client }
    switched.authorization.verifyPayoutLock.mockImplementationOnce(async () => {
      account.address = depositAddress
    })
    await expect(signMaxySellPayment(switched)).rejects.toThrow(
      'account changed'
    )
    expect(signPsbt).not.toHaveBeenCalled()
  })
  it('rejects wallet-mutated PSBTs, missing/non-SIGHASH_ALL signatures, and invalid ECDSA signatures', async () => {
    const p = setup()
    vi.mocked(signPsbt).mockImplementationOnce(async (_, { psbt }) => psbt)
    await expect(signMaxySellPayment(p)).rejects.toThrow('Missing SIGHASH_ALL')

    vi.mocked(signPsbt).mockImplementationOnce(async (_, { psbt }) => {
      const parsed = Psbt.fromHex(psbt)
      parsed.addOutput({ address: owner.address!, value: 1000n })
      return parsed.toHex()
    })
    await expect(signMaxySellPayment(p)).rejects.toThrow('Wallet changed')

    vi.mocked(signPsbt).mockImplementationOnce(async (_, { psbt }) => {
      const parsed = Psbt.fromHex(psbt)
      parsed.data.inputs[0].sighashType = Transaction.SIGHASH_NONE
      parsed.signInput(0, { publicKey, sign: (hash) => ecc.sign(hash, key) }, [
        Transaction.SIGHASH_NONE,
      ])
      return parsed.toHex()
    })
    await expect(signMaxySellPayment(p)).rejects.toThrow('Missing SIGHASH_ALL')

    vi.mocked(signPsbt).mockImplementationOnce(async (_, { psbt }) => {
      const parsed = Psbt.fromHex(psbt)
      parsed.data.inputs[0].sighashType = Transaction.SIGHASH_NONE
      parsed.signInput(0, { publicKey, sign: (hash) => ecc.sign(hash, key) }, [
        Transaction.SIGHASH_NONE,
      ])
      parsed.finalizeAllInputs()
      return parsed.toHex()
    })
    await expect(signMaxySellPayment(p)).rejects.toThrow('Missing SIGHASH_ALL')

    vi.mocked(signPsbt).mockImplementationOnce(async (_, { psbt }) => {
      const parsed = Psbt.fromHex(psbt)
      parsed.signAllInputs({
        publicKey,
        sign: () => new Uint8Array(64).fill(1),
      })
      return parsed.toHex()
    })
    await expect(signMaxySellPayment(p)).rejects.toThrow(
      'Invalid Maxy payment signature'
    )
  })
  it('rejects stale, implausibly future, mismatched, or nonfinite Bitcoin tip metadata', async () => {
    const p = setup()
    p.bitcoin.getBlockStats.mockResolvedValueOnce({
      height: 900000,
      time: nowSeconds() - 2 * 60 * 60 - 1,
    })
    await expect(signMaxySellPayment(p)).rejects.toThrow('Stale Bitcoin tip')

    p.bitcoin.getBlockStats.mockResolvedValueOnce({
      height: 900000,
      time: nowSeconds() + 2 * 60 * 60 + 60,
    })
    await expect(signMaxySellPayment(p)).rejects.toThrow(
      'Implausible future Bitcoin tip'
    )

    p.bitcoin.getBlockStats.mockResolvedValueOnce({
      height: 899999,
      time: nowSeconds() - 30,
    })
    await expect(signMaxySellPayment(p)).rejects.toThrow(
      'Invalid Bitcoin tip metadata'
    )

    p.bitcoin.getBlockStats.mockResolvedValueOnce({
      height: 900000,
      time: Number.NaN,
    })
    await expect(signMaxySellPayment(p)).rejects.toThrow(
      'Invalid Bitcoin tip metadata'
    )

    p.bitcoin.getBlockCount.mockResolvedValueOnce(Number.POSITIVE_INFINITY)
    await expect(signMaxySellPayment(p)).rejects.toThrow(
      'Invalid Bitcoin block height'
    )
    expect(signPsbt).not.toHaveBeenCalled()
  })

  it('rejects uppercase Bech32 payerAddress matching authorizeMaxySell', async () => {
    const p = setup()
    const upper = owner.address!.toUpperCase()
    p.authorization.payerAddress = upper
    p.wallet = { account: { address: upper } } as Client
    await expect(signMaxySellPayment(p)).rejects.toThrow(
      'A mainnet P2WPKH funding wallet is required.'
    )
    expect(signPsbt).not.toHaveBeenCalled()
  })

  it('accepts a wallet-finalized P2WPKH witness even if partialSig is an empty array', async () => {
    const p = setup()
    vi.mocked(signPsbt).mockImplementationOnce(async (_, { psbt }) => {
      const parsed = Psbt.fromHex(psbt)
      parsed.signAllInputs({ publicKey, sign: (hash) => ecc.sign(hash, key) })
      parsed.finalizeAllInputs()
      parsed.data.inputs[0].partialSig = []
      return parsed.toHex()
    })
    const signed = Psbt.fromHex(await signMaxySellPayment(p))
    expect(
      signed.validateSignaturesOfAllInputs((pub, hash, sig) =>
        ecc.verify(hash, pub, sig)
      )
    ).toBe(true)
  })
})
