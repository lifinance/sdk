import { ChainId, LiFiErrorCode, ProviderError } from '@lifi/sdk'
import { Networks } from '@stellar/stellar-sdk'

// The passphrase is part of every signed transaction hash, so it comes from the
// chain id and never from configuration: an envelope built for one network can
// then never be valid on another.
const networkPassphrases = new Map<number, string>([
  [ChainId.XLM, Networks.PUBLIC],
  [ChainId.XLMT, Networks.TESTNET],
])

export const getStellarNetworkPassphrase = (chainId: number): string => {
  const networkPassphrase = networkPassphrases.get(chainId)
  if (!networkPassphrase) {
    throw new ProviderError(
      LiFiErrorCode.ConfigError,
      `Chain ${chainId} is not a supported Stellar network.`
    )
  }
  return networkPassphrase
}

/** The LI.FI chain id of a Stellar network, or `undefined` for one LI.FI does not support. */
export const getStellarChainId = (
  networkPassphrase: string
): number | undefined => {
  for (const [chainId, passphrase] of networkPassphrases) {
    if (passphrase === networkPassphrase) {
      return chainId
    }
  }
  return undefined
}
