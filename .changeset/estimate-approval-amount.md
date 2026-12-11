---
"@lifi/sdk": minor
"@lifi/sdk-provider-ethereum": minor
---

Honor an optional `estimate.approvalAmount` from the API: outside the Permit2 flow, it sets both the allowance a step requires on `approvalAddress` and the amount approved. Steps without it keep using `fromAmount`.

`@lifi/sdk` now depends on `@lifi/types` ^20.5.0, which adds `Estimate.approvalAmount`. Note for apps that use the re-exported types: since `@lifi/types` 20.0.0, `SmartDepositsStatus` may carry neither a `deposit` nor a `refund` block.
