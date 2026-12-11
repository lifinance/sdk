import * as ecc from '@bitcoinerlab/secp256k1'
import {
  address,
  initEccLib,
  networks,
  opcodes,
  type Psbt,
} from 'bitcoinjs-lib'

function paymentScript(mainnetAddress: string): Uint8Array {
  const script = address.toOutputScript(mainnetAddress, networks.bitcoin)
  if (script[0] >= opcodes.OP_2 && script[0] <= opcodes.OP_16) {
    throw new Error('Unsupported Bitcoin witness version.')
  }
  return script
}

/**
 * Check the output plan before requesting the BTC wallet's signature. The
 * caller must independently verify the receiving wallet's intent and the
 * solver's on-chain payout lock, obtain the deposit address and exact sats
 * from that lock, and obtain the change address from the paying wallet.
 * This does not verify the lock, expiry, input ownership, or network fee.
 *
 * @experimental Maxy sell is disabled in the backend until rollout; this API may change.
 */
export function assertMaxySellOutputs(
  psbt: Pick<Psbt, 'txOutputs'>,
  deposit: { address: string; sats: bigint },
  changeAddress?: string
): void {
  initEccLib(ecc)
  const depositScript = paymentScript(deposit.address)
  const changeScript =
    changeAddress === undefined ? undefined : paymentScript(changeAddress)
  const matches = (left: Uint8Array, right: Uint8Array) =>
    left.length === right.length && left.every((byte, i) => byte === right[i])

  if (
    deposit.sats <= 0n ||
    (changeScript && matches(depositScript, changeScript))
  ) {
    throw new Error('Invalid Maxy deposit instructions.')
  }
  let paid = false
  for (const output of psbt.txOutputs) {
    if (matches(output.script, depositScript)) {
      if (paid || output.value !== deposit.sats) {
        throw new Error(
          'Maxy requires one output of exactly the agreed satoshis.'
        )
      }
      paid = true
    } else if (
      !changeScript ||
      output.value <= 0n ||
      !matches(output.script, changeScript)
    ) {
      throw new Error('Unexpected non-change output in Maxy sell payment.')
    }
  }
  if (!paid) {
    throw new Error('Missing Maxy deposit output.')
  }
}
