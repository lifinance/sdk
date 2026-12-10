---
'@lifi/sdk-provider-bitcoin': minor
'@lifi/sdk-provider-ethereum': minor
'@lifi/sdk-provider-solana': minor
'@lifi/sdk-provider-stellar': minor
'@lifi/sdk-provider-sui': minor
'@lifi/sdk-provider-tron': minor
'@lifi/sdk-provider-zcash': minor
---

Move `@lifi/sdk` from `dependencies` to `peerDependencies` across all provider packages so consumers share a single `@lifi/sdk` instance.
