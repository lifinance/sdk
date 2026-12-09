---
"@lifi/sdk-provider-stellar": minor
---

Support Stellar Testnet (`ChainId.XLMT`): RPCs, balances and signing now follow the chain of the route or token, and a wallet on another network is refused with `ChainSwitchError`. The `networkPassphrase` option is deprecated and ignored.
