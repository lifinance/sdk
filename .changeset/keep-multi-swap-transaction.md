---
"@lifi/sdk": patch
---

A multi-swap route that runs step by step no longer fails with a 400 from `/advanced/stepTransaction` after the user approved the tokens. After an approval, the SDK now keeps the transaction and the amount that came with the route.

`resumeRoute` ("Try again") no longer fails with the same 400 on EVM chains. It now keeps the transactions that came with the route and drops only the ones the SDK fetched.
