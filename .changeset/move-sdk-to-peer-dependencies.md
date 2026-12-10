---
'@lifi/sdk-provider-bitcoin': major
'@lifi/sdk-provider-ethereum': major
'@lifi/sdk-provider-solana': major
'@lifi/sdk-provider-stellar': major
'@lifi/sdk-provider-sui': major
'@lifi/sdk-provider-tron': major
'@lifi/sdk-provider-zcash': major
---

Move `@lifi/sdk` from `dependencies` to `peerDependencies` across all provider packages to avoid duplicate `@lifi/sdk` installations in the dependency tree. Consumers must explicitly install `@lifi/sdk` alongside provider packages (breaking for package managers that do not auto-install peer dependencies).
