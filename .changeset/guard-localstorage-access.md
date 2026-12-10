---
'@lifi/sdk': patch
---

Guard `window.localStorage` access in `createDefaultStorage` and `LocalStorageAdapter` against `SecurityError` and `QuotaExceededError`, falling back to `InMemoryStorage`.
