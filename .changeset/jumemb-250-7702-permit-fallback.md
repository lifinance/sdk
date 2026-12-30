---
"@lifi/sdk-provider-ethereum": patch
---

Check a native permit or Permit2 signature with the owner's ERC-1271 `isValidSignature` before using it, and fall back to an approval when an EIP-7702 delegate rejects it. Stop before sending a permit transaction whose gas estimate reverts.
