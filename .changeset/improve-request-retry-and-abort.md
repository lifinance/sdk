---
'@lifi/sdk': patch
---

Retry transient `429`, `502`, `503`, and `504` responses in `request()` with `Retry-After`/exponential backoff and abort-aware sleep, and make `isAbortError()` inspect `error.cause` so wrapped `SDKError` aborts are detected.
