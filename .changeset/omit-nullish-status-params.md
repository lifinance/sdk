---
'@lifi/sdk': patch
---

Omit `undefined` and `null` query parameters in `getStatus` and `getRelayedTransactionStatus` instead of serializing them as `"undefined"` or `"null"`.
