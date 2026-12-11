import { type Client, signPsbt } from '@bigmi/core'
import * as ecc from '@bitcoinerlab/secp256k1'
import { address, initEccLib, networks, Psbt, Transaction } from 'bitcoinjs-lib'
import type { PublicClient } from './client/publicClient.js'
import { assertMaxySellOutputs } from './utils/assertMaxySellOutputs.js'

/** Returned by the destination provider after the recipient has signed the sell intent. */
export interface MaxySellAuthorization {
  readonly sats: bigint
  readonly payerAddress: string
  verifyPayoutLock(
    depositScript: Uint8Array,
    bitcoinHeight: number
  ): Promise<void>
}

const MAX_BITCOIN_TIP_AGE_SECONDS = 2 * 60 * 60
const MAX_BITCOIN_TIP_FUTURE_SKEW_SECONDS = 2 * 60 * 60
const BIP125_RBF_SEQUENCE = 0xfffffffd

async function readFreshBitcoinHeight(
  bitcoin: Pick<PublicClient, 'getBlockCount' | 'getBlockStats'>
): Promise<number> {
  const height = await bitcoin.getBlockCount()
  if (!Number.isSafeInteger(height) || height <= 0) {
    throw new Error('Invalid Bitcoin block height.')
  }
  const stats = await bitcoin.getBlockStats({
    blockNumber: height,
    stats: ['height', 'time'],
  })
  const tipTime = stats?.time
  if (
    !stats ||
    !Number.isSafeInteger(stats.height) ||
    stats.height !== height ||
    typeof tipTime !== 'number' ||
    !Number.isSafeInteger(tipTime) ||
    tipTime <= 0
  ) {
    throw new Error('Invalid Bitcoin tip metadata.')
  }
  const nowSeconds = Math.floor(Date.now() / 1000)
  if (nowSeconds - tipTime > MAX_BITCOIN_TIP_AGE_SECONDS) {
    throw new Error('Stale Bitcoin tip.')
  }
  if (tipTime - nowSeconds > MAX_BITCOIN_TIP_FUTURE_SKEW_SECONDS) {
    throw new Error('Implausible future Bitcoin tip.')
  }
  return height
}

function extractP2wpkhPartialSig(
  input: Psbt['data']['inputs'][number]
): [{ pubkey: Uint8Array; signature: Uint8Array }] {
  if (input.finalScriptSig?.length) {
    throw new Error('Missing SIGHASH_ALL payment signature.')
  }
  if (input.partialSig?.length) {
    if (
      input.partialSig.length !== 1 ||
      input.partialSig[0].signature.at(-1) !== Transaction.SIGHASH_ALL
    ) {
      throw new Error('Missing SIGHASH_ALL payment signature.')
    }
    return [input.partialSig[0]]
  }
  const witness = input.finalScriptWitness
  if (!witness || witness.length < 4 || witness[0] !== 2) {
    throw new Error('Missing SIGHASH_ALL payment signature.')
  }
  const sigLen = witness[1]
  if (sigLen < 2 || sigLen > 73 || 2 + sigLen >= witness.length) {
    throw new Error('Missing SIGHASH_ALL payment signature.')
  }
  const signature = witness.slice(2, 2 + sigLen)
  const pubOffset = 2 + sigLen
  const pubLen = witness[pubOffset]
  if (
    pubLen !== 33 ||
    pubOffset + 1 + pubLen !== witness.length ||
    signature.at(-1) !== Transaction.SIGHASH_ALL
  ) {
    throw new Error('Missing SIGHASH_ALL payment signature.')
  }
  const pubkey = witness.slice(pubOffset + 1, pubOffset + 1 + pubLen)
  return [{ pubkey, signature }]
}

/**
 * Build locally from wallet-selected funding transactions. Never accept a prepared partner PSBT or broadcast.
 *
 * One payment per intent: the settler fills an intent once, so a second payment to the same
 * deposit for the same `intentHash` is not credited. This function cannot see payments signed
 * elsewhere (another tab, device, or an earlier attempt) and does not enforce this. Callers must
 * keep the first signed transaction per `intentHash` and, on retry, rebroadcast or fee-bump
 * (RBF, same inputs) that transaction instead of calling this again with different funding.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
export async function signMaxySellPayment({
  authorization,
  depositAddress,
  funding,
  feeSats,
  maxFeeSats,
  wallet,
  bitcoin,
}: {
  authorization: MaxySellAuthorization
  depositAddress: string
  funding: readonly { transactionHex: string; vout: number }[]
  feeSats: bigint
  /** Independent user-approved absolute fee cap, not a quote field. */
  maxFeeSats: bigint
  wallet: Client
  bitcoin: Pick<PublicClient, 'getBlockCount' | 'getBlockStats'>
}): Promise<string> {
  initEccLib(ecc)
  const sats = authorization.sats
  const payerAddress = authorization.payerAddress
  if (
    typeof payerAddress !== 'string' ||
    typeof depositAddress !== 'string' ||
    typeof sats !== 'bigint' ||
    typeof feeSats !== 'bigint' ||
    typeof maxFeeSats !== 'bigint' ||
    wallet.account?.address !== payerAddress ||
    !funding.length ||
    feeSats <= 0n ||
    maxFeeSats <= 0n ||
    feeSats > maxFeeSats ||
    sats <= 0n
  ) {
    throw new Error('Invalid Maxy funding account, amount, or miner fee.')
  }
  // The initial wallet lane uses native P2WPKH inputs. Do not silently sign other scripts.
  if (payerAddress !== payerAddress.toLowerCase()) {
    throw new Error('A mainnet P2WPKH funding wallet is required.')
  }
  const payer = address.toOutputScript(payerAddress, networks.bitcoin)
  if (payer.length !== 22 || payer[0] !== 0 || payer[1] !== 20) {
    throw new Error('A mainnet P2WPKH funding wallet is required.')
  }
  const psbt = new Psbt({ network: networks.bitcoin })
  let total = 0n
  const outpoints = new Set<string>()
  for (const { transactionHex, vout } of funding) {
    if (!Number.isSafeInteger(vout) || vout < 0) {
      throw new Error('Funding output does not belong to the paying wallet.')
    }
    const previous = Transaction.fromHex(transactionHex)
    const outpoint = `${previous.getId()}:${vout}`
    if (outpoints.has(outpoint)) {
      throw new Error('Duplicate Maxy funding outpoint.')
    }
    outpoints.add(outpoint)
    const output = previous.outs[vout]
    if (
      !output ||
      payer.length !== output.script.length ||
      !payer.every((b, i) => b === output.script[i])
    ) {
      throw new Error('Funding output does not belong to the paying wallet.')
    }
    psbt.addInput({
      hash: previous.getHash(),
      index: vout,
      sequence: BIP125_RBF_SEQUENCE,
      nonWitnessUtxo: previous.toBuffer(),
      witnessUtxo: output,
      sighashType: Transaction.SIGHASH_ALL,
    })
    total += output.value
  }
  const change = total - sats - feeSats
  if (change < 0n || (change > 0n && change < 294n)) {
    throw new Error('Insufficient funds or dust change.')
  }
  psbt.addOutput({ address: depositAddress, value: sats })
  if (change) {
    psbt.addOutput({ script: payer, value: change })
  }
  assertMaxySellOutputs(psbt, { address: depositAddress, sats }, payerAddress)
  const script = psbt.txOutputs[0].script
  const verify = async () =>
    authorization.verifyPayoutLock(
      script.slice(),
      await readFreshBitcoinHeight(bitcoin)
    )
  await verify()
  if (wallet.account?.address !== payerAddress) {
    throw new Error('Bitcoin account changed.')
  }
  const signedHex = await signPsbt(wallet, {
    psbt: psbt.toHex(),
    inputsToSign: [
      {
        address: payerAddress,
        signingIndexes: Array.from({ length: psbt.inputCount }, (_, i) => i),
        sigHash: Transaction.SIGHASH_ALL,
      },
    ],
    finalize: false,
  })
  const signed = Psbt.fromHex(signedHex)
  const original = psbt.data.globalMap.unsignedTx.toBuffer()
  const returned = signed.data.globalMap.unsignedTx.toBuffer()
  if (
    original.length !== returned.length ||
    !original.every((byte, i) => byte === returned[i]) ||
    signed.data.inputs.length !== psbt.inputCount
  ) {
    throw new Error('Wallet changed the Maxy payment.')
  }
  for (const [index, input] of signed.data.inputs.entries()) {
    psbt.updateInput(index, { partialSig: extractP2wpkhPartialSig(input) })
  }
  if (
    !psbt.validateSignaturesOfAllInputs((pubkey, hash, signature) =>
      ecc.verify(hash, pubkey, signature)
    )
  ) {
    throw new Error('Invalid Maxy payment signature.')
  }
  // A slow wallet prompt can outlive the lock. Never release the signed PSBT without rechecking.
  await verify()
  return psbt.toHex()
}
