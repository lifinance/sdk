---
'@lifi/sdk': patch
---

Guard `window.localStorage` access in `createDefaultStorage` and `LocalStorageAdapter` against `SecurityError` and `QuotaExceededError`, falling back to `InMemoryStorage`. `LocalStorageAdapter.set` no longer throws on `QuotaExceededError`: the write falls back to memory and a one-time warning is logged.
