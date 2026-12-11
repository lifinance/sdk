---
"@lifi/sdk-provider-ethereum": patch
---

A wallet error with only the text "User rejected the request" now gets the code `SignatureRejected` (1012), not `UnknownError` (1000). The SDK already uses this code when the wallet rejects with EIP-1193 code 4001.
