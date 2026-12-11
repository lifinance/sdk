---
'@lifi/sdk-provider-ethereum': patch
---

Support versionless EIP-712 domains (`EIP712Domain(string name,uint256 chainId,address verifyingContract)`) in native permit domain separator validation, and build native permit domains from the EIP-5267 fields bitmap. A domain from `eip712Domain()` without a name, a verifying contract, or a chainId or salt is rejected and the `DOMAIN_SEPARATOR` check is used instead.
