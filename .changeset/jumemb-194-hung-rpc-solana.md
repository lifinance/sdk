---
"@lifi/sdk-provider-solana": patch
---

Balance reads now move on to the next RPC URL after 5 s. Before, a URL that never answered blocked the read until the balance check gave up.
