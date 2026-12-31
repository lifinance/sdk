---
"@lifi/sdk": patch
"@lifi/sdk-provider-ethereum": patch
---

A multi-swap with a native source (for example USDC and ETH to WETH) that runs step by step now checks the native balance for the whole route before the first approval, and stops with "The balance is too low." Before, the user could pay gas for approvals of a swap they could not fund. The balance check of a single step now also counts a native amount that only the transaction's `value` names.
