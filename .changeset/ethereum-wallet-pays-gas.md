---
'@lifi/sdk-provider-ethereum': minor
---

Add a `walletPaysGas` provider option (a boolean or a per-step function). Set it to `false` when a third-party paymaster pays gas, for example for an EIP-7702 delegated EOA, so the balance check skips gas costs.
