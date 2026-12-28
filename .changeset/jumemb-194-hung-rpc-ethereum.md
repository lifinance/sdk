---
"@lifi/sdk-provider-ethereum": patch
---

Balance reads now move on to the next RPC URL after 5 s instead of 10 s, so a hung URL no longer uses up the balance check's time.
