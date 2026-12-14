---
'@lifi/sdk': minor
'@lifi/sdk-provider-ethereum': minor
---

Send the remaining steps of a same-chain route in one EIP-5792 `wallet_sendCalls` when the wallet supports atomic batching and every step carries its own transaction. Providers can opt in through the new optional `SDKProvider.tryExecuteBatchedSteps`.
