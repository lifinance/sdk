---
"@lifi/sdk-provider-ethereum": patch
---

When a transaction reverts on chain because the price moved beyond the slippage tolerance (for example `Too little received`, `MinimalOutputBalanceViolation`, `V3TooLittleReceived`) or because the quote or signature expired (for example `SignatureExpired`, `ERC20Permit: expired deadline`, `TransactionDeadlinePassed`), the step now fails with `SlippageError` or `TransactionExpired` and a clear message, not the generic "Transaction was reverted.". The reason is read from the Tenderly details the SDK already fetches for a reverted transaction, including reasons nested in the route; other reverts are unchanged.
