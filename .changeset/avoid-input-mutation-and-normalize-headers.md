---
'@lifi/sdk': patch
---

Avoid mutating caller `options` in `request()` and caller `params` in `getChains`, `getTokens`, `getTools`, and `getQuote`, and normalize `Headers` instances and tuple arrays when merging request headers.
