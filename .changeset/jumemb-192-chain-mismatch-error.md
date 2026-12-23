---
"@lifi/sdk-provider-ethereum": patch
---

When the wallet refuses a send because it is on another chain (for example "Chain ID must match the dApp selected network" from MetaMask Connect, or viem's `ChainMismatchError`), the step now fails with `ChainSwitchError` and a clear message, not `UnknownError`.
