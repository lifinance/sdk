import { ChainId, LiFiErrorCode, ProviderError } from '@lifi/sdk'
import { Networks } from '@stellar/stellar-sdk'
import { describe, expect, it } from 'vitest'
import {
  getStellarChainId,
  getStellarNetworkPassphrase,
} from './stellarNetwork.js'

describe('getStellarNetworkPassphrase', () => {
  it.each([
    [ChainId.XLM, Networks.PUBLIC],
    [ChainId.XLMT, Networks.TESTNET],
  ])('maps chain %i to its network', (chainId, passphrase) => {
    expect(getStellarNetworkPassphrase(chainId)).toBe(passphrase)
  })

  // Falling back to a default network would sign envelopes for a chain the
  // route is not on.
  it('throws for a chain that is not a supported Stellar network', () => {
    let thrown: unknown
    try {
      getStellarNetworkPassphrase(ChainId.ETH)
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(ProviderError)
    expect((thrown as ProviderError).code).toBe(LiFiErrorCode.ConfigError)
  })
})

describe('getStellarChainId', () => {
  it.each([
    [Networks.PUBLIC, ChainId.XLM],
    [Networks.TESTNET, ChainId.XLMT],
  ])('maps %s to its chain', (passphrase, chainId) => {
    expect(getStellarChainId(passphrase)).toBe(chainId)
  })

  it('returns undefined for a network LI.FI does not support', () => {
    expect(getStellarChainId(Networks.FUTURENET)).toBeUndefined()
  })
})
