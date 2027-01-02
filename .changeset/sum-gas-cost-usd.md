---
'@lifi/sdk': patch
---

Sum numeric `amountUSD` across all `quote.estimate.gasCosts` entries in `convertQuoteToRoute`, falling back to `'0'` when entries are missing, empty, or non-numeric.
