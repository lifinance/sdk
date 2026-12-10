---
'@lifi/sdk': major
---

Scope `executionState` and `/status` polling (`TRANSACTION_HASH_OBSERVERS`) per `SDKClient` instance and require `client: SDKClient` as the first argument to `stopRouteExecution`, `updateRouteExecution`, `getActiveRoutes`, and `getActiveRoute` for full multi-client isolation. Custom providers that construct `StatusManager` directly should forward `StepExecutorOptions.sdkClient`.
