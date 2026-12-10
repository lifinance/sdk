---
'@lifi/sdk': major
---

Scope `executionState` per `SDKClient` instance and require `client: SDKClient` as the first argument to `stopRouteExecution`, `updateRouteExecution`, `getActiveRoutes`, and `getActiveRoute` for full multi-client isolation.
