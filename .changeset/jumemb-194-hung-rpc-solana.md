---
"@lifi/sdk-provider-solana": patch
---

Balance reads now move on to the next RPC URL after 10 s and cancel the request to the hung URL. Before, a URL that never answered blocked the read until the balance check gave up.
