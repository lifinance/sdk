---
"@lifi/sdk-provider-ethereum": patch
---

Name a reverted transaction only from the calls that made it revert. An error that the route recovered from, for example an expired permit in a `try/catch`, no longer decides between `SlippageError` and `TransactionExpired`.
