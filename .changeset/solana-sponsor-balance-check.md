---
'@lifi/sdk-provider-solana': patch
---

Stop the balance check from asking for SOL that `svmSponsor` pays (gas and rent fees), so sponsored routes run from wallets that hold no SOL.
