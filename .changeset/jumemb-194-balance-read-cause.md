---
"@lifi/sdk": patch
---

When the balance check cannot read the wallet balance, the `BalanceError` cause now names the chain and tokens, and an RPC error stays the cause when a later read times out.
