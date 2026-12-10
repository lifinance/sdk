---
'@lifi/sdk-provider-ethereum': patch
---

Scope cached viem public clients per `SDKClient` via a `WeakMap` so multiple `SDKClient` instances with different `rpcUrls` or `fallbackTransportConfig` do not share clients.
