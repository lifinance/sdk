---
"@lifi/sdk-provider-ethereum": patch
---

Check a native permit or Permit2 signature before using it, and fall back to an approval when an EIP-7702 delegate makes the token or Permit2 reject it. A relayed step, which has no such fallback, fails before the approval. Stop before sending a permit transaction whose gas estimate reverts.
