---
'@lifi/sdk': patch
---

Use explicit `!== undefined` checks for `fromTimestamp` and `toTimestamp` in `getTransactionHistory` so `0` is preserved in query parameters, and wrap `ValidationError` in `SDKError` to match sibling actions.
