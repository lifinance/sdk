---
'@lifi/sdk': patch
---

Pass the request `AbortSignal` into the retry delay in `request` so aborted requests do not wait 500ms or trigger another retry after a 500 response.
