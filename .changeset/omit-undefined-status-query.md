---
"@lifi/sdk": patch
---

Omit null and undefined fields from status and relayed-status queries so they are not sent as the strings "undefined" and "null".
