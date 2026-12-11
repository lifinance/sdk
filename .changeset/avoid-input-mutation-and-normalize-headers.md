---
'@lifi/sdk': patch
---

Avoid mutating caller `options` in `request()` and caller `params` in `getChains`, `getTokens`, `getTools`, `getQuote`, `getRoutes`, and `getContractCallsQuote`, and normalize `Headers` instances and tuple arrays when merging request headers. Because headers now go through `new Headers()`, `requestInterceptor` receives them as a plain object with lower-cased names.
