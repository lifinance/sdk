---
"@lifi/sdk-provider-ethereum": patch
---

Read `permitNonces(owner)` for native permits when the token exposes it, so a second permit still signs the nonce the token checks.
