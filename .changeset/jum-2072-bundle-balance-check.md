---
"@lifi/sdk": minor
"@lifi/sdk-provider-ethereum": patch
---

A route sent as one `wallet_sendCalls` now checks the balance for the whole bundle first, and stops with "The balance is too low." before any wallet request. `@lifi/sdk` exports `checkTokenRequirements` for this check.
