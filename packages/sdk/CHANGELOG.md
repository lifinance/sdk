# @lifi/sdk

## 4.18.0

### Minor Changes

- [#601](https://github.com/lifinance/sdk/pull/601) [`d4f8e76`](https://github.com/lifinance/sdk/commit/d4f8e76cb32202a630f9bbc37fce256d80a7aad3) Thanks [@mmioana](https://github.com/mmioana)! - A route sent as one `wallet_sendCalls` now checks the balance for the whole bundle first, and stops with "The balance is too low." before any wallet request. `@lifi/sdk` exports `checkTokenRequirements` for this check.

- [#563](https://github.com/lifinance/sdk/pull/563) [`6c7e372`](https://github.com/lifinance/sdk/commit/6c7e372abb091992cc2dae5b0e84ff8c689312fc) Thanks [@chybisov](https://github.com/chybisov)! - The balance check no longer lowers the amount of a step. Before this change, a source-token gap within the step slippage made the SDK send the balance instead of the quoted amount. The slippage is the on-chain tolerance of the swap, so the user could receive up to twice the slippage less than quoted, with no prompt. Now any gap stops the step with "The balance is too low." and the real numbers, before anything is sent.
  
  The time limit of the balance check goes from 10 to 15 seconds. When the limit ends, the balance check decides from the latest good balance read. A slow RPC no longer turns a small gap into "Could not read wallet balance".

### Patch Changes

- [#563](https://github.com/lifinance/sdk/pull/563) [`6c7e372`](https://github.com/lifinance/sdk/commit/6c7e372abb091992cc2dae5b0e84ff8c689312fc) Thanks [@chybisov](https://github.com/chybisov)! - A later step of a route now always gets a new transaction. Before a later step runs, the SDK drops its transaction request, so the prepare task quotes the step again for the amount that arrived from the previous step. This also applies when the amount did not change, and when the previous step's status reported no received amount. Before this change, `executeRoute` on a stored route could sign a transaction request from an earlier run. A step with an open transaction still waits for that transaction and does not quote again.

- [#596](https://github.com/lifinance/sdk/pull/596) [`e8964f3`](https://github.com/lifinance/sdk/commit/e8964f3db2b38da914912829e0fac0afc14938b2) Thanks [@Kayanski](https://github.com/Kayanski)! - When the balance check cannot read the wallet balance, the `BalanceError` cause now names the chain and tokens, and an RPC error stays the cause when a later read times out.

- [#602](https://github.com/lifinance/sdk/pull/602) [`5535e95`](https://github.com/lifinance/sdk/commit/5535e9576da3a1ae2748a3b3ee83b73a459df3b6) Thanks [@mmioana](https://github.com/mmioana)! - A multi-swap route that runs step by step no longer fails with a 400 from `/advanced/stepTransaction` after the user approved the tokens. After an approval, the SDK now keeps the transaction and the amount that came with the route.
  
  `resumeRoute` ("Try again") no longer fails with the same 400 on EVM chains. It now keeps the transactions that came with the route and drops only the ones the SDK fetched.

## 4.17.0

### Minor Changes

- [#590](https://github.com/lifinance/sdk/pull/590) [`e989617`](https://github.com/lifinance/sdk/commit/e989617b8caaf28bbb654ded981d40e5b5bbd306) Thanks [@mmioana](https://github.com/mmioana)! - Add a `walletPaysNativeFees` option to the balance check, so providers can skip non-included native fees that a sponsor pays.

## 4.16.0

### Minor Changes

- [#585](https://github.com/lifinance/sdk/pull/585) [`d83edff`](https://github.com/lifinance/sdk/commit/d83edff0fedb9632ebdc2d7b2b84911a51592e75) Thanks [@mmioana](https://github.com/mmioana)! - Send the remaining steps of a same-chain route in one EIP-5792 `wallet_sendCalls` when the wallet supports atomic batching and every step carries its own transaction. Providers can opt in through the new optional `SDKProvider.tryExecuteBatchedSteps`.

### Patch Changes

- [#588](https://github.com/lifinance/sdk/pull/588) [`6949966`](https://github.com/lifinance/sdk/commit/694996649d908a73f093c0111f8aef5897653515) Thanks [@maxklenk](https://github.com/maxklenk)! - Keep `svmSponsor`, `jitoBundle` and `svmPriorityFeeLevel` on step transaction requests in environments whose `URLSearchParams` lacks `size`, such as React Native with `react-native-url-polyfill`.

- [#586](https://github.com/lifinance/sdk/pull/586) [`4bcfa9f`](https://github.com/lifinance/sdk/commit/4bcfa9f67e262be37df76251b5958ee75b27a6b6) Thanks [@Kayanski](https://github.com/Kayanski)! - Send the step's `toAddress` in the status request, so a swap paid to another wallet reports the amount that wallet received.

## 4.15.0

### Minor Changes

- [#560](https://github.com/lifinance/sdk/pull/560) [`0466aa7`](https://github.com/lifinance/sdk/commit/0466aa7cfb06bfa7b49db7e475f4301f780799a9) Thanks [@Kayanski](https://github.com/Kayanski)! - Honor an optional `estimate.approvalAmount` from the API: outside the Permit2 flow, it sets both the allowance a step requires on `approvalAddress` and the amount approved. Steps without it keep using `fromAmount`.
  
  `@lifi/sdk` now depends on `@lifi/types` ^20.5.0, which adds `Estimate.approvalAmount`. Note for apps that use the re-exported types: since `@lifi/types` 20.0.0, `SmartDepositsStatus` may carry neither a `deposit` nor a `refund` block.

### Patch Changes

- [#574](https://github.com/lifinance/sdk/pull/574) [`375a34e`](https://github.com/lifinance/sdk/commit/375a34e5ec5f3dcd5c945163abe7aa8ffe92bb8e) Thanks [@philippzentner](https://github.com/philippzentner)! - Avoid mutating caller `options` in `request()` and caller `params` in `getChains`, `getTokens`, `getTools`, `getQuote`, `getRoutes`, and `getContractCallsQuote`, and normalize `Headers` instances and tuple arrays when merging request headers. Because headers now go through `new Headers()`, `requestInterceptor` receives them as a plain object with lower-cased names.

- [#578](https://github.com/lifinance/sdk/pull/578) [`4612bf0`](https://github.com/lifinance/sdk/commit/4612bf0fb2f1ffbced490f5d7b66cc3f9ade05a0) Thanks [@philippzentner](https://github.com/philippzentner)! - Use SemVer comparison instead of lexicographic string comparison in `checkPackageUpdates`, check `response.ok`, and add a 5s request timeout.

- [#573](https://github.com/lifinance/sdk/pull/573) [`4b635af`](https://github.com/lifinance/sdk/commit/4b635afd726d4cab53cf1119f01787b597a1c0b0) Thanks [@philippzentner](https://github.com/philippzentner)! - Guard `window.localStorage` access in `createDefaultStorage` and `LocalStorageAdapter` against `SecurityError` and `QuotaExceededError`, falling back to `InMemoryStorage`. `LocalStorageAdapter.set` no longer throws on `QuotaExceededError`: the write falls back to memory and a one-time warning is logged.

## 4.14.0

### Minor Changes

- [#535](https://github.com/lifinance/sdk/pull/535) [`09fa8a3`](https://github.com/lifinance/sdk/commit/09fa8a35f30fe67f136cd6d6c7bd32c23f1b8c1f) Thanks [@glarov95](https://github.com/glarov95)! - `getStatus` accepts a Smart Deposits `{ depositAddress, fromChain }` lookup and returns `SmartDepositsStatusResponse` for it.

## 4.13.0

### Minor Changes

- [#553](https://github.com/lifinance/sdk/pull/553) [`aa5d2ff`](https://github.com/lifinance/sdk/commit/aa5d2ffe2acccc7c7e17eac09562f491eb9cc0ac) Thanks [@chybisov](https://github.com/chybisov)! - Update `@lifi/types` to 19.1.0.
  
  `@lifi/sdk` re-exports `@lifi/types`. This release therefore removes the deprecated chains from `ChainId` and `ChainKey`: Moonbeam (`MOO`, 1284), Boba (`BOB`, 288), BOB (`BOC`, 60808), opBNB (`OPB`, 204), Lens (`LNS`, 232), Blast (`BLS`, 81457), Fusion (`FSN`, 32659), Gravity (`GRA`, 1625) and Lisk (`LSK`, 1135). It also removes `CoinKey.GLMR`, `CoinKey.FSN`, `CoinKey.USDB`, `CoinKey.GHO`, `CoinKey.WGHO` and `CoinKey.WG`. If your TypeScript code names one of these members, remove that code.
  
  The release also adds the `EstimateHop` type and the optional `Estimate.hops` field.

- [#548](https://github.com/lifinance/sdk/pull/548) [`3129a50`](https://github.com/lifinance/sdk/commit/3129a50fadf41317592b2403c42f2816540cb045) Thanks [@chybisov](https://github.com/chybisov)! - Support the new LI.FI gasless flow, and stop calling the legacy gasless service.
  
  Request a gasless route with `options.gasless: true`. The `LIFI Gasless Relay Fee` entry in `estimate.feeCosts` marks its step. The new `isGaslessStep(step)` in `@lifi/sdk` checks for this marker, and `GASLESS_RELAY_FEE_NAME` holds its name.
  
  For a gasless step, the EVM provider now does the following:
  
  - It executes the step through the relayer from the start.
  - It does not check native gas, does not approve, and does not sign its own permit. The relayer pays the gas, and the backend handles the allowance.
  - It re-quotes through `/advanced/stepTransaction` without the old typed data.
  - It relays every typed-data step through `/advanced/relay`, including `PermitWitnessTransferFrom`.
  - It tracks the relay on `/v1/status?taskId=`, with the same wait as other relayed steps. Other relayed steps keep `getRelayedTransactionStatus`. On a bridge route, the wait ends when the relayed source transaction has landed. A later bridge failure then does not cause a second signature. After a `FAILED` answer, the SDK reads the source receipt to find out if the source landed.
  - It fails before signing when `disableMessageSigning` is set, or when the step needs an EIP-7702 authorization.
  
  For all relayed steps, the wait now ends after five status errors in a row, not after three errors in total. A status answer resets the count. A failed request, `NOT_FOUND` and 422/1004 count as errors. The error is not final, so a resume waits for the same task and asks for no new signature.
  
  Deprecated (still exported, so that published consumers keep building):
  
  - `getRelayerQuote` in `@lifi/sdk` and in the client actions. The legacy relayer endpoint is shut down, so it now rejects at once with a `NotFound` error and sends no request. Use `getRoutes` with `options.gasless: true`.
  - `isGaslessStep(step, chain)` in `@lifi/sdk-provider-ethereum`. It detects only the legacy typed data. Use `isGaslessStep(step)` from `@lifi/sdk`.

### Patch Changes

- [#539](https://github.com/lifinance/sdk/pull/539) [`b80e5f4`](https://github.com/lifinance/sdk/commit/b80e5f49941190812935644c55d5c9c075bac354) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: @lifi/types to 18.16.0, bitcoinjs-lib to 7.0.5, viem to 2.57.17, @solana/kit to 8.6.0, @stellar/stellar-sdk to 17.4.0, @mysten/sui to 2.39.1.

## 4.12.1

### Patch Changes

- [#516](https://github.com/lifinance/sdk/pull/516) [`07cc186`](https://github.com/lifinance/sdk/commit/07cc1869a6966980ce2226036f8b441ce68f0a36) Thanks [@chybisov](https://github.com/chybisov)! - `fetchTxErrorDetails` now checks its input before it calls Tenderly. If `txHash` is not a 32-byte hex hash, or `chainId` is not a positive safe integer, it returns `undefined` and sends no request.

## 4.12.0

### Minor Changes

- [#514](https://github.com/lifinance/sdk/pull/514) [`5dc9cc5`](https://github.com/lifinance/sdk/commit/5dc9cc5f52b0308962b822cfacd766dbf27bab3c) Thanks [@chybisov](https://github.com/chybisov)! - `LiFiErrorCode` has a new code, `CallBundleNotFound` (1028). A step fails with this code when the wallet has no record of an EIP-5792 bundle. The SDK uses it only when it cannot prove that the wallet did not send the bundle. The outcome stays unknown: the action keeps the bundle id, and a resume waits for the bundle again and does not sign.
  
  `ExecutionAction` has a new optional field, `callCount`. It is the number of calls of a batched (EIP-5792) transaction. The Ethereum provider sets it together with `taskId` for a batched transaction.

## 4.11.0

### Minor Changes

- [#492](https://github.com/lifinance/sdk/pull/492) [`48af3ae`](https://github.com/lifinance/sdk/commit/48af3aeb250299ef9d2ff9eb79a38a6b8f52d409) Thanks [@chybisov](https://github.com/chybisov)! - `SDKProvider.isAddress` accepts an optional `chainId`. Without it, a provider answers as before. With it, a provider whose chains use different address formats accepts only that chain's format and refuses a chain it does not know. A provider must never forward the chain ID to a library function whose second parameter means something else. A custom provider that assigns such a function directly as `isAddress`, for example viem's `isAddress` or bigmi's `isUTXOAddress`, no longer type-checks; wrap it in a one-argument function, as `EthereumProvider` and `BitcoinProvider` do.
  
  A provider can declare the `chainIds` it serves, so a chain-specific provider can sit beside the generic provider of the same chain type. `client.getProvider(type, chainId?)` returns the provider that lists the chain, otherwise the provider of that type that lists no chains; `getProvider(type)` answers as before. The new `findProvider(providers, chainType, chainId?)` applies the same rule to any provider list. `setProviders` replaces only a provider with the same type and the same `chainIds`.

- [#507](https://github.com/lifinance/sdk/pull/507) [`14f4ecc`](https://github.com/lifinance/sdk/commit/14f4ecc2714799449d57b61ff06b040df505184e) Thanks [@chybisov](https://github.com/chybisov)! - Never sign a second transaction on resume while the first one may still land.
  
  - `prepareRestart` keeps a FAILED action with an unknown outcome and re-checks it on chain. Only a final outcome is dropped, so "Try again" signs anew.
  - After `stopRouteExecution`, `updateRouteHook` can still be called for a route whose task was running, but only for a write that changes `txHash`, `txHex`, `taskId` or `txFinal`. An integrator that deleted the route should ignore that call. An error the hook throws in such a late call does not reach the run; in development it is logged with `console.debug`. If a new execution of the same route is running, a late transaction that may still land is merged into its action instead, so it does not sign again unless its wallet call has already started. If a newer execution already ended, the late transaction is merged into the route of the last ended execution, and that execution's `updateRouteHook` is called.
  - The new `ExecutionAction.txFinal` flags a final outcome.
  - `TransactionError` takes a new `final` option. Every `TransactionError` now has an own `final` property (`false` unless set), which changes its JSON shape.
  - `resumeRoute` no longer mutates the route it is given. A restart keeps `execution.signedAt` while a transaction is open.
  - In the EVM relayed lane and in the Solana, Sui, Tron, Bitcoin and Stellar providers, the SDK sends the transaction and checks the action again after the wallet returns. A prompt that was already open can still be signed, but when the late transaction merged first, those bytes are never sent or stored. A caught merge makes the newer run fail with `TransactionConflict`, and "Try again" then resumes and waits for the transaction. A step that asks for a replay (`ExecuteStepRetryError`) after such a merge also fails with `TransactionConflict`.
  - An older run no longer stops or ends a newer execution of the same route.
  - After `stopRouteExecution`, a run that waits for `/status` stops polling. Before, it polled every few seconds until the API answered DONE, and forever on FAILED, INVALID, NOT_FOUND or HTTP/network errors. The wait ends at once without a write to the route, so the step stays PENDING, and the run's `executeRoute` promise resolves with the route. A resume waits for the outcome of the same transaction.
  - A stop during the first attempt of a step that then asks for a replay (`ExecuteStepRetryError`) also ends the run. The step does not run again, so the replay's re-quote, chain reads and integrator callbacks do not run after the stop, and `executeRoute` resolves with the route.
  - `waitForResult` and `StepExecutor.executeStep` take an optional `signal`. Provider authors get it as `StepExecutorBaseContext.signal`, which aborts on `stopRouteExecution`. Give it only to a wait that starts after the transaction is broadcast, never to a sign, send or wallet call.
  - New `hasOpenTransaction`. `assertNoOpenTransaction`, `isKnownToStatusApi`, `isFinalTransactionError`, `isResendAllowed`, `isOldEnoughToDrop`, `CLEARED_TRANSACTION_FIELDS`, `MAX_RESEND_AGE_MS`, `DROPPED_FALLBACK_AGE_MS` and `CLOCK_SKEW_MARGIN_MS` are exported for provider packages; they are not part of the integrator API (`@internal`).
  - Remaining limits:
    - In the lanes where the SDK sends, if the newer prompt is approved before the older run stores its transaction (in the EVM relayed lane, before the older run's relay request returns), nothing is merged yet, and both transactions can be sent.
    - In the EVM standard and batched lanes the wallet sends, so a wallet call that has already started can still send a second transaction.
    - A FAILED route from before the upgrade, or one resumed after node history no longer covers its signing time, can stay unknown. The exit is to delete the route.

### Patch Changes

- [#510](https://github.com/lifinance/sdk/pull/510) [`bb964c0`](https://github.com/lifinance/sdk/commit/bb964c03d8ea1770303ab1bba803373a80e6388f) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.57.3, @stellar/stellar-sdk to 17.2.1,
  @mysten/sui to 2.35.0, @lifi/types to 18.13.0 and @bigmi/core to 0.9.3.

## 4.10.0

### Minor Changes

- [#499](https://github.com/lifinance/sdk/pull/499) [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80) Thanks [@chybisov](https://github.com/chybisov)! - `sleep` takes an optional `{ signal }`. It rejects with the abort reason as soon as the signal aborts.

### Patch Changes

- [#496](https://github.com/lifinance/sdk/pull/496) [`dcbbdcc`](https://github.com/lifinance/sdk/commit/dcbbdccc2684c4549cbfe06444698f11347206af) Thanks [@chybisov](https://github.com/chybisov)! - Bump the `@lifi/types` pin to `^18.12.1`, which adds `slippageScope` and the route-wide
  slippage commitment types.

- [#499](https://github.com/lifinance/sdk/pull/499) [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80) Thanks [@chybisov](https://github.com/chybisov)! - Stop the balance check's retry loop once its 10 s timeout rejects, so a late balance read can no longer change `step.action.fromAmount`.

- [#499](https://github.com/lifinance/sdk/pull/499) [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80) Thanks [@chybisov](https://github.com/chybisov)! - `LruMap` now evicts the least recently used entry instead of the oldest one, and no longer grows past its size on iOS 18.

- [#499](https://github.com/lifinance/sdk/pull/499) [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80) Thanks [@chybisov](https://github.com/chybisov)! - `parseUnits` rounds long fractions exactly, and `parseUnits` and `formatUnits` throw on a negative or fractional `decimals` instead of giving a wrong amount. An input with no digit, such as `''`, still parses as `0n`.

- [#499](https://github.com/lifinance/sdk/pull/499) [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80) Thanks [@chybisov](https://github.com/chybisov)! - `withTimeout` now rejects with its timeout error only when its own timeout fires. Any other `AbortError` from the wrapped function passes through, so a wallet `AbortError` in the Bitcoin and Solana signing steps is no longer reported as `TransactionExpired`.

## 4.9.0

### Minor Changes

- [#493](https://github.com/lifinance/sdk/pull/493) [`145f2b4`](https://github.com/lifinance/sdk/commit/145f2b49dbbc55776e0b0fe34b0b890f3e5be199) Thanks [@chybisov](https://github.com/chybisov)! - The `rpcUrls` option of `createClient` can split a chain's RPCs by role: `{ read?: string[]; write?: string[]; bundle?: string[] }` next to the existing plain list. Reads use `read` (unset: the chain's own RPCs). `write` and `bundle` are dedicated send and bundle-submission RPCs; only `@lifi/sdk-provider-solana` uses them today, and other providers ignore them. `client.config.rpcUrls`, `getRpcUrls` and `getRpcUrlsByChainId` keep holding plain read lists; the new optional `client.getWriteRpcUrlsByChainId` and `client.getBundleRpcUrlsByChainId` return a chain's write and bundle lists, empty when it has none.
  
  Plain lists work as before. At the type level, `SDKConfig['rpcUrls']` is now `RPCUrlsConfig`, so code that reads it back from a config object must narrow each entry with `Array.isArray`.

### Patch Changes

- [#491](https://github.com/lifinance/sdk/pull/491) [`a65b003`](https://github.com/lifinance/sdk/commit/a65b00391698c3e8c2a1cd826bb0969c6977ecb6) Thanks [@chybisov](https://github.com/chybisov)! - A caller that aborts a deduplicated request no longer fails the other callers of that request. `getTokens` and `getChains` share an in-flight request between callers that ask the same query, and the shared request carried the first caller's signal, so when that caller aborted, every other caller got its `AbortError`. Now a caller that aborts leaves the shared request at once, and the request is aborted only when every caller has aborted. `withDedupe` takes an optional `signal` and passes its callback the signal to hand on to the request.

- [#495](https://github.com/lifinance/sdk/pull/495) [`9e815bd`](https://github.com/lifinance/sdk/commit/9e815bdd0d818b7e0866c78bdf48065185b64210) Thanks [@chybisov](https://github.com/chybisov)! - `withDedupe` adds its own handler to a shared request only once a caller with a signal joins. A request shared only by callers without a signal is still reported as an unhandled rejection when it fails and no caller handles it, as it was before `signal` support.

## 4.8.2

### Patch Changes

- [#489](https://github.com/lifinance/sdk/pull/489) [`1a7c966`](https://github.com/lifinance/sdk/commit/1a7c96646e7a5696443b5a88485bdfb33b51682d) Thanks [@chybisov](https://github.com/chybisov)! - Keep concurrent `getTokens` and `getChains` requests from clients on different API bases apart. The dedupe ids now include `apiUrl`, so a client no longer receives another base's response when both ask the same query at the same time.

- [#488](https://github.com/lifinance/sdk/pull/488) [`b17e93e`](https://github.com/lifinance/sdk/commit/b17e93ebc3303e34913d41dba4b71a99897138b6) Thanks [@chybisov](https://github.com/chybisov)! - Fix `client.extend()` dropping the `config` and `providers` accessors.
  
  `extend` built the extended object with a shallow spread, which evaluates
  getters and writes their current values as plain data properties. Because
  `setProviders` reassigns the backing array, an extended client was frozen on
  whatever the provider list happened to be at extend time — so a host that
  extended before registering its wallet providers got a client that could
  never execute, and `getProvider` always returned `undefined`.
  
  Copy property descriptors instead, so the base and every extension share one
  live view of the client's config and providers.

## 4.8.1

### Patch Changes

- [#486](https://github.com/lifinance/sdk/pull/486) [`621d410`](https://github.com/lifinance/sdk/commit/621d410db320188677df50f5ec5bf4a1c65bf818) Thanks [@chybisov](https://github.com/chybisov)! - Export `name` and `version` from the package entrypoint. The generated `src/version.ts` already carried the package name and the version that the SDK sends in its request headers and attaches to `SDKError`, but only internal modules could read them. Consumers can now import the same values instead of duplicating a hardcoded version string or reading `package.json` at runtime.

## 4.8.0

### Minor Changes

- [#475](https://github.com/lifinance/sdk/pull/475) [`252a06d`](https://github.com/lifinance/sdk/commit/252a06de1db75fad3d8501e05cc128b0a4c9d914) Thanks [@chybisov](https://github.com/chybisov)! - Bump the `@lifi/types` pin to `^18.10.0`.
  
  `18.6.0` adds `PermitSingle` to `TypedDataPrimaryTypes`, so the Ethereum
  provider's typed-data lane classifier can compare `primaryType` against the
  declared union instead of a module-private string allowlist.
  
  `@lifi/sdk` re-exports `@lifi/types` wholesale, so the addition widens its own
  public type surface — additive only, nothing is removed or narrowed.

### Patch Changes

- [#484](https://github.com/lifinance/sdk/pull/484) [`13c19c4`](https://github.com/lifinance/sdk/commit/13c19c4441341683b9dbaa8943e950b8f7571304) Thanks [@chybisov](https://github.com/chybisov)! - Refresh runtime dependencies: `@lifi/types` to `^18.10.0`, `viem` to `^2.56.8`,
  `@mysten/sui` to `^2.31.3`, `@solana/kit` to `^8.3.0`,
  `@solana/wallet-standard-features` to `^1.5.0`, `@stellar/stellar-sdk` to `^17.1.0`,
  `@bigmi/core` to `^0.9.2` and `tronweb` to `^6.5.1`.

- [#475](https://github.com/lifinance/sdk/pull/475) [`252a06d`](https://github.com/lifinance/sdk/commit/252a06de1db75fad3d8501e05cc128b0a4c9d914) Thanks [@chybisov](https://github.com/chybisov)! - Give a pending bridge a link to follow. While waiting for the destination, the status poll only forwarded `bridgeExplorerLink`, which most bridges do not provide, so the receiving action had nothing to open for the whole wait. It now falls back to `lifiExplorerLink`, which every recorded transfer carries and which shows both legs.

## 4.7.0

### Minor Changes

- [#471](https://github.com/lifinance/sdk/pull/471) [`a57b439`](https://github.com/lifinance/sdk/commit/a57b4391b52d9bc535577dcbfad1523ab4d2e32f) Thanks [@chybisov](https://github.com/chybisov)! - Add optional `SDKProvider.isTokenAddress`, so callers can validate a token identifier without knowing how each ecosystem shapes one: `C…` contract ids on Stellar, `0x…::module::TYPE` coin types on Sui, an address in any letter case on Ethereum, and the wallet format on Solana and Tron. `BitcoinProvider` omits the method, because the token list names its native coin `bitcoin` rather than giving it an address. A missing method means the ecosystem has no token address format, so a caller must not fall back to `isAddress`.

### Patch Changes

- [#473](https://github.com/lifinance/sdk/pull/473) [`d7d8abb`](https://github.com/lifinance/sdk/commit/d7d8abb776aa943aafda62d17926b8575f770478) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies. `@lifi/sdk` moves `@lifi/types` to `^18.5.0`;
  `@lifi/sdk-provider-bitcoin` moves `@bigmi/core` to `^0.9.1` and `bitcoinjs-lib` to
  `^7.0.2`; `@lifi/sdk-provider-sui` moves `@mysten/sui` to `^2.29.0`; and
  `@lifi/sdk-provider-tron` moves `@tronweb3/tronwallet-abstract-adapter` to `^1.3.0`.

## 4.6.1

### Patch Changes

- [#459](https://github.com/lifinance/sdk/pull/459) [`954bc4b`](https://github.com/lifinance/sdk/commit/954bc4bda013b470102041810daf95cb4f9181a1) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: `@lifi/types` to 18.4.0, `viem` to 2.56.0, `@mysten/sui` to 2.27.0.

## 4.6.0

### Minor Changes

- [#455](https://github.com/lifinance/sdk/pull/455) [`b5ace9d`](https://github.com/lifinance/sdk/commit/b5ace9d9a2a0267ae4231b42035b55a0e1def72e) Thanks [@chybisov](https://github.com/chybisov)! - Widen the `@lifi/types` dependency from the exact pin `18.2.0` to `^18.3.0`.
  
  The exact pin forced a second copy of `@lifi/types` into any tree that also used
  `@lifi/perps-sdk`, which pins exactly too. Two exact pins on different versions can
  never share a resolution. Carets on both sides let the package manager settle on one
  version, and remove the need for the two packages to bump in lockstep.
  
  `@lifi/sdk` re-exports `@lifi/types` in full, so the change is a minor rather than a
  patch.

## 4.5.0

### Minor Changes

- [#448](https://github.com/lifinance/sdk/pull/448) [`1ab67e5`](https://github.com/lifinance/sdk/commit/1ab67e5b5d89446a9c08530c6d9c296179e1a359) Thanks [@chybisov](https://github.com/chybisov)! - Add `LiFiErrorCode.RpcUnavailable` (1027) for RPC endpoints that never return a usable response. Previously such failures were indistinguishable from a genuinely expired transaction.

## 4.4.0

### Minor Changes

- [`fd1e9b5`](https://github.com/lifinance/sdk/commit/fd1e9b5ff481b35683d7b8557011c9c726446cdd) Thanks [@chybisov](https://github.com/chybisov)! - Add Stellar (STL) ecosystem support. Introduces the `@lifi/sdk-provider-stellar` package — address validation, Federation resolution, SAC-based balance reads, and route execution via `StellarStepExecutor` — and registers `ChainType.STL` in the SDK client's chain fetching so Stellar chains and RPC URLs load.
  
  Execution signs the backend-generated Soroban envelope with the connected wallet, submits it over Stellar RPC, waits for on-chain confirmation, then tracks the transfer through the LI.FI status API. Because a Stellar envelope embeds the sender's account sequence number and a short-lived set of timebounds, the provider always requests a freshly built transaction immediately before signing rather than reusing the one attached to the quote. SAC allowances are granted first when a step requires one, and the approval is confirmed on-chain before the route transaction is requested.
  
  `PrepareTransactionTask` gains a `shouldRefetchTransaction` hook. It defaults to the previous behaviour — fetch only when the step carries no transaction request — and the Stellar task overrides it, because a Stellar envelope embeds the sender's sequence number and cannot be reused.
  
  `StellarProviderOptions.horizonUrl` is gone — nothing read it — and `StellarWallet.signAuthEntry` is now optional, because the router routes use source-account auth and the SDK never calls it. The provider also exports `DEFAULT_NETWORK_PASSPHRASE`, and refuses to sign when the connected wallet's network disagrees with the configured one.

## 4.3.0

### Minor Changes

- [#431](https://github.com/lifinance/sdk/pull/431) [`08b54da`](https://github.com/lifinance/sdk/commit/08b54dadebef063bc20af06630f0e43ec5850dca) Thanks [@chybisov](https://github.com/chybisov)! - Remove the `getWalletBalances` action and client method — the underlying `/wallets/{address}/balances` API endpoint is deprecated. Use `getTokenBalances`/`getTokenBalancesByChain` to fetch balances directly from RPCs instead.

### Patch Changes

- [#435](https://github.com/lifinance/sdk/pull/435) [`d8b7adb`](https://github.com/lifinance/sdk/commit/d8b7adb6f797734f25d8c7d458121752a2567998) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: @lifi/types to 17.86.0 (sdk), viem to 2.55.8 (ethereum), and @mysten/sui to 2.22.1 (sui).

## 4.2.0

### Minor Changes

- [#433](https://github.com/lifinance/sdk/pull/433) [`0990a5d`](https://github.com/lifinance/sdk/commit/0990a5d2dcb148c113e41aeeab38eb1bcc5c684e) Thanks [@chmanie](https://github.com/chmanie)! - Forward `routeOptions.svmPriorityFeeLevel` (`NORMAL` | `FAST` | `ULTRA`) to `/advanced/stepTransaction` for Solana steps, letting integrators pick the priority-fee tier used when building Solana transactions.

## 4.1.0

### Minor Changes

- [#411](https://github.com/lifinance/sdk/pull/411) [`82b6c17`](https://github.com/lifinance/sdk/commit/82b6c17ceadfe3968e27e2c7bb3b8a1a0ded1840) Thanks [@effie-ms](https://github.com/effie-ms)! - Add an optional `private` flag to `getRoutes` route options, allowing callers to request private routes.

- [#410](https://github.com/lifinance/sdk/pull/410) [`6e1b100`](https://github.com/lifinance/sdk/commit/6e1b1009700561571d0dca864f539129951c162b) Thanks [@effie-ms](https://github.com/effie-ms)! - Add optional limit-order fields (`toAmount`, `validUntil`, `partiallyFillable`) to `getRoutes` and to a step's `action` in `getStepTransaction`. The fields are passed through and resolved on the backend; classic calls are unchanged. Steps without an `estimate` no longer fail validation. New exported type: `LiFiStepRequest`.

### Patch Changes

- [#414](https://github.com/lifinance/sdk/pull/414) [`e8c8b69`](https://github.com/lifinance/sdk/commit/e8c8b6999ba8ffc127d47ba4a648d0a2792a4870) Thanks [@chybisov](https://github.com/chybisov)! - Export `getStatus`/`getQuote` param types from the entrypoint: `GetStatusRequestExtended`, `QuoteRequest`, `QuoteRequestFromAmount`, `QuoteRequestToAmount`.

- [#415](https://github.com/lifinance/sdk/pull/415) [`2ced1e4`](https://github.com/lifinance/sdk/commit/2ced1e4881923ac14e110b3009150a5bd4f9d318) Thanks [@chybisov](https://github.com/chybisov)! - Fix `getQuote` dropping `distributionFees` (and other nested array/object params). `getQuote` built its GET query string with `URLSearchParams`, which stringifies an array of objects to `[object Object]`, so multi-recipient fee splits never reached the backend (which parses query params with `qs.parse(..., { comma: true })`). A new `toQueryString` util encodes nested params in qs indices notation (`distributionFees[0][receiver]=...`), so `distributionFees` now serializes correctly on `/quote` and `/quote/toAmount`. Scalar and scalar-array params are unchanged.

## 4.0.1

### Patch Changes

- [#402](https://github.com/lifinance/sdk/pull/402) [`bf3d047`](https://github.com/lifinance/sdk/commit/bf3d047ebdc9a8b3a5a6362f65d25aa1eb652ffa) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: @lifi/types to 17.85.0, viem to 2.52.2, @solana/kit to 6.10.0 (with @solana/wallet-standard-features and @wallet-standard/base), @mysten/sui to 2.19.0, and @tronweb3/tronwallet-abstract-adapter to 1.2.0.

## 4.0.0

> **Pre-Changesets history (aggregated, repo-wide).** The entries below are
> inherited verbatim from the repository root `CHANGELOG.md`, which aggregated
> releases across all packages of this monorepo before the Changesets cutover.
> Many entries reference packages other than `@lifi/sdk`; per-package release
> notes (attributed by Changesets) appear above this section as future releases
> ship.

All notable changes to this project (through the standard-version era) are documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

### [3.13.3](https://github.com/lifinance/sdk/compare/v3.13.2...v3.13.3) (2025-11-13)

### [3.13.2](https://github.com/lifinance/sdk/compare/v3.13.1...v3.13.2) (2025-10-31)

### [3.13.1](https://github.com/lifinance/sdk/compare/v3.13.0...v3.13.1) (2025-10-31)

### Bug Fixes

- disable EIP-2612 permits for tokens with non-ASCII names ([#324](https://github.com/lifinance/sdk/issues/324)) ([ad00ad4](https://github.com/lifinance/sdk/commit/ad00ad4fd1e61f3d2ca12671a4de8b14330524a8))

## [3.13.0](https://github.com/lifinance/sdk/compare/v3.13.0-beta.4...v3.13.0) (2025-10-30)

### [3.12.14](https://github.com/lifinance/sdk/compare/v3.12.13...v3.12.14) (2025-10-08)

### [3.12.13](https://github.com/lifinance/sdk/compare/v3.12.12...v3.12.13) (2025-10-06)

### [3.12.12](https://github.com/lifinance/sdk/compare/v3.12.11...v3.12.12) (2025-10-01)

### Bug Fixes

- improve typed data handling when requesting step ([#313](https://github.com/lifinance/sdk/issues/313)) ([dd0cc35](https://github.com/lifinance/sdk/commit/dd0cc3598d6a9bf4e39a44738a1023dbda8a4c9d))

### [3.12.11](https://github.com/lifinance/sdk/compare/v3.12.10...v3.12.11) (2025-09-26)

### Bug Fixes

- explorer links updates ([#312](https://github.com/lifinance/sdk/issues/312)) ([1b26f22](https://github.com/lifinance/sdk/commit/1b26f22d5b12a4cb34bc868fee86f721f99aaf21))
- **utxo:** add support for nested segwit addresses ([#311](https://github.com/lifinance/sdk/issues/311)) ([2e142bf](https://github.com/lifinance/sdk/commit/2e142bf5d510f9e9a64516ed0ce544d03a9af4d5))

### [3.12.10](https://github.com/lifinance/sdk/compare/v3.12.9...v3.12.10) (2025-09-25)

### [3.12.9](https://github.com/lifinance/sdk/compare/v3.12.8...v3.12.9) (2025-09-22)

### [3.12.8](https://github.com/lifinance/sdk/compare/v3.12.7...v3.12.8) (2025-09-16)

### Bug Fixes

- handle empty gas cost in convertQuoteToRoute function ([1617f2a](https://github.com/lifinance/sdk/commit/1617f2a7481f4a864d28b2c35ce8f6fee88192a9))

### [3.12.7](https://github.com/lifinance/sdk/compare/v3.12.6...v3.12.7) (2025-09-16)

### Bug Fixes

- improve salt based permits handling ([#310](https://github.com/lifinance/sdk/issues/310)) ([27cd1e1](https://github.com/lifinance/sdk/commit/27cd1e19a45202d9518ed1d9cdb4a5def1478948))

### [3.12.6](https://github.com/lifinance/sdk/compare/v3.12.5...v3.12.6) (2025-09-15)

### Bug Fixes

- add InsufficientGas error ([f7947c0](https://github.com/lifinance/sdk/commit/f7947c09ce925933f74d0fbe4d24160af95911de))

### [3.12.5](https://github.com/lifinance/sdk/compare/v3.12.4...v3.12.5) (2025-09-12)

### Bug Fixes

- improve smart account sigs ([#309](https://github.com/lifinance/sdk/issues/309)) ([4bd1f37](https://github.com/lifinance/sdk/commit/4bd1f3725a68d10317002f25d0517a80ef9187e3))

### [3.12.4](https://github.com/lifinance/sdk/compare/v3.12.3...v3.12.4) (2025-09-09)

### Bug Fixes

- filter signed typed data ([#308](https://github.com/lifinance/sdk/issues/308)) ([7eb9f69](https://github.com/lifinance/sdk/commit/7eb9f69bbc9a909f373d6b34e68881fa123db613))

### [3.12.3](https://github.com/lifinance/sdk/compare/v3.12.2...v3.12.3) (2025-09-09)

### Bug Fixes

- domain chainId should be number ([#307](https://github.com/lifinance/sdk/issues/307)) ([5b64d26](https://github.com/lifinance/sdk/commit/5b64d26bb65a0a697867db35f3cfdc725174a9c8))

### [3.12.2](https://github.com/lifinance/sdk/compare/v3.12.1...v3.12.2) (2025-09-08)

### Bug Fixes

- improve relayer message-based flow ([#304](https://github.com/lifinance/sdk/issues/304)) ([9b56399](https://github.com/lifinance/sdk/commit/9b56399796f34d73804cadb4892f82dcc0203777))

### [3.12.1](https://github.com/lifinance/sdk/compare/v3.12.0...v3.12.1) (2025-09-03)

### Bug Fixes

- improve gasless step validation ([#305](https://github.com/lifinance/sdk/issues/305)) ([b9d4b47](https://github.com/lifinance/sdk/commit/b9d4b47245476166f865622986bfba511192b905))

## [3.12.0](https://github.com/lifinance/sdk/compare/v3.11.4...v3.12.0) (2025-09-02)

### Features

- **api:** support quotes to amount ([#265](https://github.com/lifinance/sdk/issues/265)) ([db6871f](https://github.com/lifinance/sdk/commit/db6871f110805760e0fc8989460b412b6aece690))

### Bug Fixes

- handle UnknownBundleIdError error ([#302](https://github.com/lifinance/sdk/issues/302)) ([642a1af](https://github.com/lifinance/sdk/commit/642a1af2d9d3a390c63cabcd9700402baf8eac10))
- update process with transaction receipt links when it exists ([#303](https://github.com/lifinance/sdk/issues/303)) ([f6d23bf](https://github.com/lifinance/sdk/commit/f6d23bf9ebce6668c3ac308b7ff29fa5d8b69828))

### [3.11.4](https://github.com/lifinance/sdk/compare/v3.11.3...v3.11.4) (2025-08-29)

### Bug Fixes

- add setAllowance export from setAllowance.js ([#301](https://github.com/lifinance/sdk/issues/301)) ([cf38abc](https://github.com/lifinance/sdk/commit/cf38abccf6becbfe7df871609f75c4e172d05532))

### [3.11.3](https://github.com/lifinance/sdk/compare/v3.11.2...v3.11.3) (2025-08-28)

### [3.11.2](https://github.com/lifinance/sdk/compare/v3.11.1...v3.11.2) (2025-08-28)

### [3.11.1](https://github.com/lifinance/sdk/compare/v3.11.0...v3.11.1) (2025-08-28)

## [3.11.0](https://github.com/lifinance/sdk/compare/v3.10.1...v3.11.0) (2025-08-27)

### Features

- improve message-based execution flow ([#300](https://github.com/lifinance/sdk/issues/300)) ([6605adc](https://github.com/lifinance/sdk/commit/6605adc0b415ce3d53bdb3712e5e06f40b760680))
- update getTokens() and getTokenBalances() responses ([#298](https://github.com/lifinance/sdk/issues/298)) ([801bc6c](https://github.com/lifinance/sdk/commit/801bc6ccea73a0ede37ffa1848d72e21323c7325))

### [3.10.1](https://github.com/lifinance/sdk/compare/v3.10.0...v3.10.1) (2025-08-20)

### Bug Fixes

- add missing export of getWalletBalances ([#297](https://github.com/lifinance/sdk/issues/297)) ([d27d891](https://github.com/lifinance/sdk/commit/d27d891681b100c8de966acc5cca4423597e685b))

## [3.10.0](https://github.com/lifinance/sdk/compare/v3.9.3...v3.10.0) (2025-08-19)

### Features

- add getWalletBalances() ([#288](https://github.com/lifinance/sdk/issues/288)) ([1ec6446](https://github.com/lifinance/sdk/commit/1ec6446befa9a9b3f241ba3d535770f8c8c00cc3))

### [3.9.3](https://github.com/lifinance/sdk/compare/v3.9.2...v3.9.3) (2025-08-18)

### [3.9.2](https://github.com/lifinance/sdk/compare/v3.9.1...v3.9.2) (2025-08-13)

### Bug Fixes

- update batching conditions to include relayer transactions ([a458d29](https://github.com/lifinance/sdk/commit/a458d29d25959a73c5a4959d23ce5c5f9e6ecc79))

### [3.9.1](https://github.com/lifinance/sdk/compare/v3.9.0...v3.9.1) (2025-08-11)

### Bug Fixes

- adjust tx links handling ([#294](https://github.com/lifinance/sdk/issues/294)) ([e4defe1](https://github.com/lifinance/sdk/commit/e4defe152a8a55aab884b010c8d4a0a5b88e590e))

## [3.9.0](https://github.com/lifinance/sdk/compare/v3.9.0-beta.0...v3.9.0) (2025-08-08)

### [3.8.11](https://github.com/lifinance/sdk/compare/v3.8.10...v3.8.11) (2025-08-05)

### Bug Fixes

- improve transaction link handling ([#293](https://github.com/lifinance/sdk/issues/293)) ([c514381](https://github.com/lifinance/sdk/commit/c514381276dcceeee990bf48ec0777ef2a989eef))

### [3.8.10](https://github.com/lifinance/sdk/compare/v3.8.9...v3.8.10) (2025-08-04)

### Bug Fixes

- always pass from address to status ([#291](https://github.com/lifinance/sdk/issues/291)) ([af70d9c](https://github.com/lifinance/sdk/commit/af70d9c9c3b6efd9ac2d5c026203525d8a0c834e))

### [3.8.9](https://github.com/lifinance/sdk/compare/v3.8.8...v3.8.9) (2025-08-01)

### [3.8.8](https://github.com/lifinance/sdk/compare/v3.8.7...v3.8.8) (2025-07-31)

### Bug Fixes

- add provider validation when fetching balances ([#289](https://github.com/lifinance/sdk/issues/289)) ([53019d4](https://github.com/lifinance/sdk/commit/53019d4910865901dd9b78d5fe6ecce04ae6a834))
- improve tx link handling ([#290](https://github.com/lifinance/sdk/issues/290)) ([860d7f0](https://github.com/lifinance/sdk/commit/860d7f00ad32bf89ccf4dadc9f2a52fdb27eadf2))

### [3.8.7](https://github.com/lifinance/sdk/compare/v3.8.6...v3.8.7) (2025-07-24)

### Bug Fixes

- update token types ([75d7688](https://github.com/lifinance/sdk/commit/75d76882ad56ace173c63b8a5c66847ba49ebc1d))

### [3.8.6](https://github.com/lifinance/sdk/compare/v3.8.5...v3.8.6) (2025-07-24)

### Bug Fixes

- add missing imports ([8dbe455](https://github.com/lifinance/sdk/commit/8dbe455ada621ad823689b40d9de628be3ab3087))

### [3.8.5](https://github.com/lifinance/sdk/compare/v3.8.4...v3.8.5) (2025-07-23)

### Bug Fixes

- refine error handling for relayed transaction receipt checks ([8e50744](https://github.com/lifinance/sdk/commit/8e50744a1b106862db7ac682ea36cf07e54b086f))

### [3.8.4](https://github.com/lifinance/sdk/compare/v3.8.3...v3.8.4) (2025-07-23)

### Bug Fixes

- optimize relayer and gasless step checks ([231a008](https://github.com/lifinance/sdk/commit/231a0086dc918d28fcf7d5b1f7f5fe903d9fafb3))

### [3.8.3](https://github.com/lifinance/sdk/compare/v3.8.2...v3.8.3) (2025-07-21)

### [3.8.2](https://github.com/lifinance/sdk/compare/v3.8.1...v3.8.2) (2025-07-21)

### Bug Fixes

- remove custom hash validation ([b7f130b](https://github.com/lifinance/sdk/commit/b7f130b2b7495d7c7ba456743a91a2220f1b5a89))

### [3.8.1](https://github.com/lifinance/sdk/compare/v3.8.0...v3.8.1) (2025-07-17)

### Bug Fixes

- improve status handling for relayed transaction ([#284](https://github.com/lifinance/sdk/issues/284)) ([4ebfcf3](https://github.com/lifinance/sdk/commit/4ebfcf379708588df96eace55c90bf474db789d6))
- validate txHash format before generating transaction link ([#283](https://github.com/lifinance/sdk/issues/283)) ([829e2d2](https://github.com/lifinance/sdk/commit/829e2d2c7c18403e9dd8cc6634823d50b93027c1))

## [3.8.0](https://github.com/lifinance/sdk/compare/v3.8.0-beta.1...v3.8.0) (2025-07-15)

### [3.7.11](https://github.com/lifinance/sdk/compare/v3.7.10...v3.7.11) (2025-07-04)

### [3.7.10](https://github.com/lifinance/sdk/compare/v3.7.10-beta.1...v3.7.10) (2025-07-01)

### Bug Fixes

- adjust approval flow to allow native ERC20 tokens ([#278](https://github.com/lifinance/sdk/issues/278)) ([e15bddb](https://github.com/lifinance/sdk/commit/e15bddb6ef98105e266b6dde047fa6acf239434b))
- **utxo:** add check for when inputs are already final ([#277](https://github.com/lifinance/sdk/issues/277)) ([2cb2584](https://github.com/lifinance/sdk/commit/2cb258458bea635c45358709aff15b27a6366ba7))

### [3.7.9](https://github.com/lifinance/sdk/compare/v3.7.7...v3.7.9) (2025-06-06)

### Bug Fixes

- increase timeout for batch transactions ([#266](https://github.com/lifinance/sdk/issues/266)) ([5fa974d](https://github.com/lifinance/sdk/commit/5fa974d64a7118550ff3ff1d41d9a2e8990a3691))

### [3.7.8](https://github.com/lifinance/sdk/compare/v3.7.7...v3.7.8) (2025-06-06)

### Bug Fixes

- increase timeout ([ae19b37](https://github.com/lifinance/sdk/commit/ae19b37123b6c51eadd8dac16bd60f512f6c8405))

### [3.7.7](https://github.com/lifinance/sdk/compare/v3.7.6...v3.7.7) (2025-05-30)

### [3.7.6](https://github.com/lifinance/sdk/compare/v3.7.5...v3.7.6) (2025-05-30)

### Bug Fixes

- add support for token 2022 programs ([#264](https://github.com/lifinance/sdk/issues/264)) ([584439f](https://github.com/lifinance/sdk/commit/584439fe6c924e11148ce32dbf0de42a86cdfa33))

### [3.7.5](https://github.com/lifinance/sdk/compare/v3.7.4...v3.7.5) (2025-05-29)

### Bug Fixes

- error handling should include nested error causes ([e54fc73](https://github.com/lifinance/sdk/commit/e54fc73b08f54e43e9162a83fddca265a801aadb))

### [3.7.4](https://github.com/lifinance/sdk/compare/v3.7.3...v3.7.4) (2025-05-29)

### Bug Fixes

- error class names can't be minified correctly ([65662d3](https://github.com/lifinance/sdk/commit/65662d3de0e0cb319631a9eae9615f18f0495ddd))

### [3.7.3](https://github.com/lifinance/sdk/compare/v3.7.2...v3.7.3) (2025-05-28)

### Bug Fixes

- add public client fallback for wallet client failures on EVM RPC calls ([#261](https://github.com/lifinance/sdk/issues/261)) ([df917b2](https://github.com/lifinance/sdk/commit/df917b2b4b0e307a27ae74ebc7c921104fbb13e1))
- improve 7702 upgrade rejection error handling ([#263](https://github.com/lifinance/sdk/issues/263)) ([3adf253](https://github.com/lifinance/sdk/commit/3adf2530bd93c4ff648efb6de7a3d71e1e20820c))

### [3.7.2](https://github.com/lifinance/sdk/compare/v3.7.1...v3.7.2) (2025-05-21)

### Bug Fixes

- ensure safe access to error cause when handling wallet upgrade rejections ([#260](https://github.com/lifinance/sdk/issues/260)) ([426bd15](https://github.com/lifinance/sdk/commit/426bd1589676b3d388813171932e8de368d4668c))

### [3.7.1](https://github.com/lifinance/sdk/compare/v3.7.0...v3.7.1) (2025-05-20)

### Bug Fixes

- handle wallet 7702 upgrade rejections more gracefully ([#259](https://github.com/lifinance/sdk/issues/259)) ([f1df53a](https://github.com/lifinance/sdk/commit/f1df53a8e42ec581a416b3d111214702817dc200))

## [3.7.0](https://github.com/lifinance/sdk/compare/v3.6.16...v3.7.0) (2025-05-15)

### Features

- add Sui support ([#257](https://github.com/lifinance/sdk/issues/257)) ([882a0a5](https://github.com/lifinance/sdk/commit/882a0a5b89cc6755b874ee7620cb5bf91ecdcea7))
- remove Bigmi viem dependencies ([#252](https://github.com/lifinance/sdk/issues/252)) ([998d595](https://github.com/lifinance/sdk/commit/998d59571cc350d9bf58ef1ea9b939f4854df3ac))

### [3.6.16](https://github.com/lifinance/sdk/compare/v3.6.15...v3.6.16) (2025-05-14)

### Bug Fixes

- refine allowance checks for direct transfers ([dbcd640](https://github.com/lifinance/sdk/commit/dbcd640bb5b195c7b582c1b6921378cb470f2918))

### [3.6.15](https://github.com/lifinance/sdk/compare/v3.6.14...v3.6.15) (2025-05-14)

### Bug Fixes

- skip allowance check for direct transfers ([#258](https://github.com/lifinance/sdk/issues/258)) ([2ecf469](https://github.com/lifinance/sdk/commit/2ecf469dad360a66cc962c9948821bd1da13c687))

### [3.6.14](https://github.com/lifinance/sdk/compare/v3.6.13...v3.6.14) (2025-05-12)

### Bug Fixes

- add timeout for getCapabilities call ([#256](https://github.com/lifinance/sdk/issues/256)) ([ee07c25](https://github.com/lifinance/sdk/commit/ee07c254a2bf9e640d66f07990d876450707b306))

### [3.6.13](https://github.com/lifinance/sdk/compare/v3.6.12...v3.6.13) (2025-05-06)

### Bug Fixes

- add new error codes ([#250](https://github.com/lifinance/sdk/issues/250)) ([907bba7](https://github.com/lifinance/sdk/commit/907bba76f45e410c44de2d76ac6f92c5cef00de5))

### [3.6.12](https://github.com/lifinance/sdk/compare/v3.6.11...v3.6.12) (2025-05-05)

### Bug Fixes

- disable message signing for custom steps ([#253](https://github.com/lifinance/sdk/issues/253)) ([6a90712](https://github.com/lifinance/sdk/commit/6a90712b6b7289fd8eac71cd62b101fdf4386d2c))

### [3.6.11](https://github.com/lifinance/sdk/compare/v3.6.10...v3.6.11) (2025-04-29)

### Bug Fixes

- let the wallet estimate the gas in case of failure ([123860e](https://github.com/lifinance/sdk/commit/123860ebc44b5b35a2c8b65b3f4939d758252486))

### [3.6.10](https://github.com/lifinance/sdk/compare/v3.6.9...v3.6.10) (2025-04-29)

### Bug Fixes

- take old gas estimate if we failed to provide a new one ([#251](https://github.com/lifinance/sdk/issues/251)) ([d4c17c1](https://github.com/lifinance/sdk/commit/d4c17c1d58177494e8d606f07220b6459e0fa930))

### [3.6.9](https://github.com/lifinance/sdk/compare/v3.6.8...v3.6.9) (2025-04-28)

### Bug Fixes

- **viem:** make EIP-5792 stable ([310a4cc](https://github.com/lifinance/sdk/commit/310a4cc2b613044f68df9d89f478b5fc5644b006))

### [3.6.8](https://github.com/lifinance/sdk/compare/v3.6.7...v3.6.8) (2025-04-15)

### Bug Fixes

- add more timestamps for processes ([#248](https://github.com/lifinance/sdk/issues/248)) ([90a7715](https://github.com/lifinance/sdk/commit/90a77159e55556c08b7cb9ba3c04cc0465522383))
- bump EIP-5792 specs ([#249](https://github.com/lifinance/sdk/issues/249)) ([3742296](https://github.com/lifinance/sdk/commit/3742296f35d72996dc497a4f51d3242fe77cdc60))

### [3.6.7](https://github.com/lifinance/sdk/compare/v3.6.6...v3.6.7) (2025-04-07)

### Bug Fixes

- improve error handling for transaction rejection in Safe ([#246](https://github.com/lifinance/sdk/issues/246)) ([e22f7ab](https://github.com/lifinance/sdk/commit/e22f7ab5e7015bc881504f7c1388ce20290e440d))
- sync to latest EIP-5792 spec ([#247](https://github.com/lifinance/sdk/issues/247)) ([fa5578f](https://github.com/lifinance/sdk/commit/fa5578f66e9256b831cacd75393fb20e8d875191))

### [3.6.6](https://github.com/lifinance/sdk/compare/v3.6.5...v3.6.6) (2025-04-04)

### Bug Fixes

- add flag to disable message signing ([#245](https://github.com/lifinance/sdk/issues/245)) ([c379b84](https://github.com/lifinance/sdk/commit/c379b845f9fdab7e7295c779b2425dbe67f5708a))

### [3.6.5](https://github.com/lifinance/sdk/compare/v3.6.4...v3.6.5) (2025-04-01)

### Bug Fixes

- improve replaced transactions handling ([#244](https://github.com/lifinance/sdk/issues/244)) ([d5e7829](https://github.com/lifinance/sdk/commit/d5e78299f7041370bd0f27d74ac8304c93ec75e7))

### [3.6.4](https://github.com/lifinance/sdk/compare/v3.6.3...v3.6.4) (2025-04-01)

### Bug Fixes

- update sendCalls to support EIP-5792 with backward compatibility ([#243](https://github.com/lifinance/sdk/issues/243)) ([95f6575](https://github.com/lifinance/sdk/commit/95f6575c13036d8c4187c3fabd5a195689670be3))

### [3.6.3](https://github.com/lifinance/sdk/compare/v3.6.2...v3.6.3) (2025-04-01)

### Bug Fixes

- allow order permit type ([6c6efd4](https://github.com/lifinance/sdk/commit/6c6efd4412357cc6e21f87c18385e4398152c13a))
- make permit message serializable ([23ed44d](https://github.com/lifinance/sdk/commit/23ed44d110e33e0578c7a6873b6fe6e595e24052))

### [3.6.2](https://github.com/lifinance/sdk/compare/v3.6.1...v3.6.2) (2025-03-13)

### Bug Fixes

- update permit handling with standardized EIP-712 typed data ([#238](https://github.com/lifinance/sdk/issues/238)) ([57bbd8e](https://github.com/lifinance/sdk/commit/57bbd8e9bcdbd620ae509867beac9f2dff764a2e))

### [3.6.1](https://github.com/lifinance/sdk/compare/v3.6.0...v3.6.1) (2025-03-11)

### Bug Fixes

- **execution:** add started and done timestamps ([#237](https://github.com/lifinance/sdk/issues/237)) ([4b28dc7](https://github.com/lifinance/sdk/commit/4b28dc7fb939cc12b5c9f67a5e6e63c15ade9429))

## [3.6.0](https://github.com/lifinance/sdk/compare/v3.5.4...v3.6.0) (2025-03-10)

### Features

- add Permit (ERC-2612), Permit2 and Wallet Call API (EIP-5792) support ([#224](https://github.com/lifinance/sdk/issues/224)) ([3278265](https://github.com/lifinance/sdk/commit/32782656dbc92bb0891e96fad3e426ed2294cac9))

### Bug Fixes

- improve bitcoin public client handling ([#235](https://github.com/lifinance/sdk/issues/235)) ([06a2d80](https://github.com/lifinance/sdk/commit/06a2d804cce77de171bd4da08dda793516e4ef51))
- **status-manager:** set startedAt for started processes ([#236](https://github.com/lifinance/sdk/issues/236)) ([edac285](https://github.com/lifinance/sdk/commit/edac285a22692092fc35c3778cc2243e19fbf186))

### [3.5.4](https://github.com/lifinance/sdk/compare/v3.5.3...v3.5.4) (2025-02-16)

### [3.5.3](https://github.com/lifinance/sdk/compare/v3.5.2...v3.5.3) (2025-02-04)

### Bug Fixes

- fixed evm address compare check ([#234](https://github.com/lifinance/sdk/issues/234)) ([6cccf2d](https://github.com/lifinance/sdk/commit/6cccf2d3b60c66e426f0469336a6c461a3c5e69e))

### [3.5.2](https://github.com/lifinance/sdk/compare/v3.5.1...v3.5.2) (2025-01-14)

### Bug Fixes

- preserve transaction hash when creating new process ([#232](https://github.com/lifinance/sdk/issues/232)) ([7e8c829](https://github.com/lifinance/sdk/commit/7e8c829af53ba9e9333333df54b3a67e44702c4c))

### [3.5.1](https://github.com/lifinance/sdk/compare/v3.5.0...v3.5.1) (2025-01-09)

### Bug Fixes

- add bugs field to published package.json ([67c6685](https://github.com/lifinance/sdk/commit/67c668576ceb0999d73c63be9a8bc753b7ebcc46))

## [3.5.0](https://github.com/lifinance/sdk/compare/v3.4.4...v3.5.0) (2025-01-02)

### Features

- improve transaction execution for smart account clients ([#222](https://github.com/lifinance/sdk/issues/222)) ([2580dbe](https://github.com/lifinance/sdk/commit/2580dbe6ce6e8a9634c22c84dd75de27b4a23f2f))

### [3.4.4](https://github.com/lifinance/sdk/compare/v3.4.3...v3.4.4) (2024-12-20)

### [3.4.3](https://github.com/lifinance/sdk/compare/v3.4.2...v3.4.3) (2024-12-13)

### [3.4.2](https://github.com/lifinance/sdk/compare/v3.4.1...v3.4.2) (2024-12-05)

### [3.4.1](https://github.com/lifinance/sdk/compare/v3.4.0...v3.4.1) (2024-10-31)

### Bug Fixes

- export more provider types ([24a0e80](https://github.com/lifinance/sdk/commit/24a0e8008fc05a74b6ad613e01d919e7cd768494))

## [3.4.0](https://github.com/lifinance/sdk/compare/v3.3.1...v3.4.0) (2024-10-28)

### Features

- add support for multiple Solana RPCs ([#220](https://github.com/lifinance/sdk/issues/220)) ([08b7faa](https://github.com/lifinance/sdk/commit/08b7faa5733b818cdfdc5693580f6018300e5c22))

### [3.3.1](https://github.com/lifinance/sdk/compare/v3.3.0...v3.3.1) (2024-10-23)

### Bug Fixes

- remove console.log ([99a0c1c](https://github.com/lifinance/sdk/commit/99a0c1c566bbb2ac9f750b4700882b9fec3ce448))

## [3.3.0](https://github.com/lifinance/sdk/compare/v3.2.3...v3.3.0) (2024-10-18)

### Features

- add Bitcoin/UTXO support ([#218](https://github.com/lifinance/sdk/issues/218)) ([379c342](https://github.com/lifinance/sdk/commit/379c342eb4e5a2f65ae02fa2a2037e31a92a1e6e))

### [3.2.3](https://github.com/lifinance/sdk/compare/v3.2.2...v3.2.3) (2024-09-17)

### Bug Fixes

- add process chain id ([#217](https://github.com/lifinance/sdk/issues/217)) ([16c95dc](https://github.com/lifinance/sdk/commit/16c95dcb9323d5eeae707090412200f5eb9b80e5))

### [3.2.2](https://github.com/lifinance/sdk/compare/v3.2.1...v3.2.2) (2024-09-16)

### Bug Fixes

- getContractCallsQuote validation ([#216](https://github.com/lifinance/sdk/issues/216)) ([7cf5027](https://github.com/lifinance/sdk/commit/7cf5027dc4b2f107278009e08181fa3fef6bc1d2))

### [3.2.1](https://github.com/lifinance/sdk/compare/v3.2.0...v3.2.1) (2024-09-12)

## [3.2.0](https://github.com/lifinance/sdk/compare/v3.1.5...v3.2.0) (2024-09-10)

### Features

- replace wallet and public clients with base client ([#215](https://github.com/lifinance/sdk/issues/215)) ([76122c6](https://github.com/lifinance/sdk/commit/76122c6993130a8d2273ff37bda3ee2344fd965a))

### [3.1.5](https://github.com/lifinance/sdk/compare/v3.1.3...v3.1.5) (2024-08-09)

### Bug Fixes

- add process chain id ([#217](https://github.com/lifinance/sdk/issues/217)) ([16c95dc](https://github.com/lifinance/sdk/commit/16c95dcb9323d5eeae707090412200f5eb9b80e5))

### [3.2.2](https://github.com/lifinance/sdk/compare/v3.2.1...v3.2.2) (2024-09-16)

### Bug Fixes

- getContractCallsQuote validation ([#216](https://github.com/lifinance/sdk/issues/216)) ([7cf5027](https://github.com/lifinance/sdk/commit/7cf5027dc4b2f107278009e08181fa3fef6bc1d2))

### [3.2.1](https://github.com/lifinance/sdk/compare/v3.2.0...v3.2.1) (2024-09-12)

## [3.2.0](https://github.com/lifinance/sdk/compare/v3.1.5...v3.2.0) (2024-09-10)

### Features

- replace wallet and public clients with base client ([#215](https://github.com/lifinance/sdk/issues/215)) ([76122c6](https://github.com/lifinance/sdk/commit/76122c6993130a8d2273ff37bda3ee2344fd965a))

### [3.1.5](https://github.com/lifinance/sdk/compare/v3.1.3...v3.1.5) (2024-08-09)

### Bug Fixes

- add fallback for wallet client account address ([#213](https://github.com/lifinance/sdk/issues/213)) ([a1ea259](https://github.com/lifinance/sdk/commit/a1ea259b95a79fbce56e36bc077e87c53a2e4766))

### [3.1.4](https://github.com/lifinance/sdk/compare/v3.1.3...v3.1.4) (2024-08-09)

### [3.1.3](https://github.com/lifinance/sdk/compare/v3.1.2...v3.1.3) (2024-07-24)

### Bug Fixes

- should not send execution object to the API ([714a128](https://github.com/lifinance/sdk/commit/714a12851ff5845b394fbae4656168a817f3fdcc))

### [3.1.2](https://github.com/lifinance/sdk/compare/v3.1.1...v3.1.2) (2024-07-22)

### Bug Fixes

- remove response message prop name from http error message ([#202](https://github.com/lifinance/sdk/issues/202)) ([6ddd1ad](https://github.com/lifinance/sdk/commit/6ddd1ad150ea5209d52d1dca52666e8ec1ed4ef4))

### [3.1.1](https://github.com/lifinance/sdk/compare/v3.1.0...v3.1.1) (2024-07-22)

### Bug Fixes

- better handle blockheight exceeded error ([2eb6158](https://github.com/lifinance/sdk/commit/2eb61587bf9453c85c22e5650a1b6ffed8f772c0))
- reduce http transport batch size ([b89343a](https://github.com/lifinance/sdk/commit/b89343ab332bd9a549890820281e91a7fa144bc8))

## [3.1.0](https://github.com/lifinance/sdk/compare/v3.1.0-beta.0...v3.1.0) (2024-07-19)

### Features

- deprecate execution options ([f4c9fff](https://github.com/lifinance/sdk/commit/f4c9fffedfcbced4c72007d7472e6da7f3f88d0f))

### [3.0.1](https://github.com/lifinance/sdk/compare/v3.0.0...v3.0.1) (2024-07-15)

### Bug Fixes

- filter existing RPC urls ([#196](https://github.com/lifinance/sdk/issues/196)) ([1432f87](https://github.com/lifinance/sdk/commit/1432f8770524b63ee88fc73521a1986082b267e4))
- improve transaction receipt polling ([#195](https://github.com/lifinance/sdk/issues/195)) ([90c23da](https://github.com/lifinance/sdk/commit/90c23da661d20853b261cf4e301d40975662b0b6))

## [3.0.0](https://github.com/lifinance/sdk/compare/v3.0.0-beta.2...v3.0.0) (2024-06-26)

## [2.5.0](https://github.com/lifinance/sdk/compare/v2.4.3...v2.5.0) (2023-11-01)

### Features

- upgrade to msw v2 ([f1cde15](https://github.com/lifinance/sdk/commit/f1cde15326cf10e9ae4c39b08603fb181fdbacd2))

### Bug Fixes

- improve error handling during LiFi initialization ([#171](https://github.com/lifinance/sdk/issues/171)) ([0756631](https://github.com/lifinance/sdk/commit/075663180b50383a8672bb987dd841fd4ac3c43b))

### [2.4.3](https://github.com/lifinance/sdk/compare/v2.4.1...v2.4.3) (2023-10-03)

### Bug Fixes

- wallet analytics API request changes ([#167](https://github.com/lifinance/sdk/issues/167)) ([e4a145d](https://github.com/lifinance/sdk/commit/e4a145de96ef986b8ea52134cfb095d4a5fc5f44))

### [2.4.2](https://github.com/lifinance/sdk/compare/v2.4.1...v2.4.2) (2023-10-03)

### Bug Fixes

- wallet analytics API request changes ([#167](https://github.com/lifinance/sdk/issues/167)) ([e4a145d](https://github.com/lifinance/sdk/commit/e4a145de96ef986b8ea52134cfb095d4a5fc5f44))

### [2.4.1](https://github.com/lifinance/sdk/compare/v2.4.0...v2.4.1) (2023-09-25)

### Bug Fixes

- publish workflow ([c005f0a](https://github.com/lifinance/sdk/commit/c005f0a56a4df56ceceef90b4a220964094b1056))
- type fix for transaction history response ([#166](https://github.com/lifinance/sdk/issues/166)) ([ee954b8](https://github.com/lifinance/sdk/commit/ee954b875f8a865b9504dd714f5dceb36b862d73))

## [2.4.0](https://github.com/lifinance/sdk/compare/v2.3.1...v2.4.0) (2023-09-20)

### Features

- add multi-contract calls API endpoint ([#164](https://github.com/lifinance/sdk/issues/164)) ([bb721cb](https://github.com/lifinance/sdk/commit/bb721cb658714e8a8acf55aa854e72a07880b252))

### [2.3.1](https://github.com/lifinance/sdk/compare/v2.3.0...v2.3.1) (2023-09-04)

### Bug Fixes

- remove updateTransactionRequestHook from allowance read call ([#162](https://github.com/lifinance/sdk/issues/162)) ([79ea63b](https://github.com/lifinance/sdk/commit/79ea63b4745ec6ea54c7d7b1c6841bed93b224a2))

## [2.3.0](https://github.com/lifinance/sdk/compare/v2.2.3...v2.3.0) (2023-08-17)

### Features

- allow to pass api key to all requests ([#159](https://github.com/lifinance/sdk/issues/159)) ([e9dc0fe](https://github.com/lifinance/sdk/commit/e9dc0fee146a76805cec7ab3bcf48b02a2c3febe))

### [2.2.3](https://github.com/lifinance/sdk/compare/v2.2.2...v2.2.3) (2023-08-04)

### Bug Fixes

- **getConnections:** get connections endpoint error ([#160](https://github.com/lifinance/sdk/issues/160)) ([53ad776](https://github.com/lifinance/sdk/commit/53ad7761c0e95101f4bf0a8b16f55d4187ce2a45))

### [2.2.2](https://github.com/lifinance/sdk/compare/v2.2.1...v2.2.2) (2023-08-01)

### Bug Fixes

- integrator string is not applied in quote requests ([f76dbe6](https://github.com/lifinance/sdk/commit/f76dbe6d29e0bda6d578c9092f0b2d40e8ac1231))

### [2.2.1](https://github.com/lifinance/sdk/compare/v2.2.0...v2.2.1) (2023-07-24)

### Bug Fixes

- fixed types for multisig config ([#156](https://github.com/lifinance/sdk/issues/156)) ([9a28de6](https://github.com/lifinance/sdk/commit/9a28de61026ab6804ee87932d609bf9897fff391))
- parsing params in available connections api request ([#155](https://github.com/lifinance/sdk/issues/155)) ([177723a](https://github.com/lifinance/sdk/commit/177723a4eaa8007c4f3e5348bb4e60977392b786))

## [2.2.0](https://github.com/lifinance/sdk/compare/v2.1.1...v2.2.0) (2023-07-11)

### Features

- multisig wallets support ([#150](https://github.com/lifinance/sdk/issues/150)) ([3825d99](https://github.com/lifinance/sdk/commit/3825d99de85032b6b4334552b1311ecefeca8001))

### Bug Fixes

- deprecate possibilities endpoint ([80e6e98](https://github.com/lifinance/sdk/commit/80e6e98630edde2eb33f591d50cc746ed78fb6de))

### [2.1.3-beta.0](https://github.com/lifinance/sdk/compare/v2.1.1...v2.1.3-beta.0) (2023-07-04)

### [2.1.2](https://github.com/lifinance/sdk/compare/v2.1.2-beta.1...v2.1.2) (2023-07-04)

### [2.1.2-beta.1](https://github.com/lifinance/sdk/compare/v2.1.2-beta.0...v2.1.2-beta.1) (2023-07-04)

### [2.1.2-beta.0](https://github.com/lifinance/sdk/compare/v2.1.1...v2.1.2-beta.0) (2023-07-04)

### [2.1.1](https://github.com/lifinance/sdk/compare/v2.1.0...v2.1.1) (2023-07-03)

### Bug Fixes

- added gasLimit as BigNumber ([#151](https://github.com/lifinance/sdk/issues/151)) ([42dab98](https://github.com/lifinance/sdk/commit/42dab98f3a6574c8212c2f4af920eda1c8e5e4fd))
- convert to BigNumberish gas values ([#152](https://github.com/lifinance/sdk/issues/152)) ([a8cc17d](https://github.com/lifinance/sdk/commit/a8cc17d0d39a42c959a329b3c7dea28c3c9d9749))

## [2.1.0](https://github.com/lifinance/sdk/compare/v2.0.0...v2.1.0) (2023-06-27)

### Features

- adding node example to sdk ([#146](https://github.com/lifinance/sdk/issues/146)) ([8b3e9df](https://github.com/lifinance/sdk/commit/8b3e9df5817976e554b53923df0152802764c2dc))

### Bug Fixes

- add custom gas limit for approvals ([#148](https://github.com/lifinance/sdk/issues/148)) ([dead0ce](https://github.com/lifinance/sdk/commit/dead0ceba1de4875ee0f14049cfef258b367986b))
- prevent division by zero ([51ab537](https://github.com/lifinance/sdk/commit/51ab537492f3d36a8d1ce12c162d2680f2ead17c))
- update status types ([#149](https://github.com/lifinance/sdk/issues/149)) ([18bde05](https://github.com/lifinance/sdk/commit/18bde05741305b106f0cf4aeb47944f8a9d19cc7))

### [2.0.1](https://github.com/lifinance/sdk/compare/v2.0.0...v2.0.1) (2023-06-16)

### Bug Fixes

- prevent division by zero ([43340f0](https://github.com/lifinance/sdk/commit/43340f0dcd0df912e6a40a1a1edbdf0a1b71015d))

## [2.0.0](https://github.com/lifinance/sdk/compare/v2.0.0-beta.16...v2.0.0) (2023-06-15)

## [2.0.0-beta.16](https://github.com/lifinance/sdk/compare/v2.0.0-beta.15...v2.0.0-beta.16) (2023-06-12)

### Bug Fixes

- estimate gas price from signer LF-2417 ([#143](https://github.com/lifinance/sdk/issues/143)) ([a71152d](https://github.com/lifinance/sdk/commit/a71152d4a0e7901307dbf911d6c9b5c5c94d63b8))

## [2.0.0-beta.15](https://github.com/lifinance/sdk/compare/v2.0.0-beta.14...v2.0.0-beta.15) (2023-05-25)

### Bug Fixes

- tests configuration ([e734b6e](https://github.com/lifinance/sdk/commit/e734b6e024686a6545ed46ca2e316fc6169d955a))

## [2.0.0-beta.14](https://github.com/lifinance/sdk/compare/v2.0.0-beta.13...v2.0.0-beta.14) (2023-05-25)

### Bug Fixes

- increment gas on retry if out of gas ([#137](https://github.com/lifinance/sdk/issues/137)) ([c65fb0d](https://github.com/lifinance/sdk/commit/c65fb0d64196de90bc4b6f8b43d1b2923c7e7ed6))

## [2.0.0-beta.13](https://github.com/lifinance/sdk/compare/v2.0.0-beta.12...v2.0.0-beta.13) (2023-05-11)

### Bug Fixes

- add insufficient funds error ([#141](https://github.com/lifinance/sdk/issues/141)) ([e179453](https://github.com/lifinance/sdk/commit/e179453a4740b3bf48db1de559cf6551bc276210))

## [2.0.0-beta.12](https://github.com/lifinance/sdk/compare/v2.0.0-beta.11...v2.0.0-beta.12) (2023-05-11)

### ⚠ BREAKING CHANGES

- types and names cleanup (#136)

### Features

- types and names cleanup ([#136](https://github.com/lifinance/sdk/issues/136)) ([91c510a](https://github.com/lifinance/sdk/commit/91c510a708704a18ae4767446f390c4a95f2e0f7))

### Bug Fixes

- add missing config while updating transaction request ([#135](https://github.com/lifinance/sdk/issues/135)) ([e783d3c](https://github.com/lifinance/sdk/commit/e783d3c7d3d101bc6eb014e8be7264d97e58f862))
- moved getconnections method inside the lifi class ([#140](https://github.com/lifinance/sdk/issues/140)) ([ce7b6e6](https://github.com/lifinance/sdk/commit/ce7b6e6fba1141f2a7ed6f686ef70d4c3251621b))

## [2.0.0-beta.11](https://github.com/lifinance/sdk/compare/v2.0.0-beta.10...v2.0.0-beta.11) (2023-04-27)

### Bug Fixes

- add tenderly for readable error messages ([#134](https://github.com/lifinance/sdk/issues/134)) ([0246a2c](https://github.com/lifinance/sdk/commit/0246a2c246fb6aa98b9ce85611d75b577e0d909a))
- remove acceptSlippageUpdateHook (use acceptExchangeRateUpdateHook) ([22eabed](https://github.com/lifinance/sdk/commit/22eabedc04ade1dae359eca3809275e1324c97a7))
- unable to configure provider for chain on first load ([9c3590e](https://github.com/lifinance/sdk/commit/9c3590e623b0b0ab671fbe043762af2621717099))

## [2.0.0-beta.10](https://github.com/lifinance/sdk/compare/v2.0.0-beta.9...v2.0.0-beta.10) (2023-04-25)

### Bug Fixes

- don't trigger chain switch if all actions are done from source chain [LF-1131] ([#133](https://github.com/lifinance/sdk/issues/133)) ([e6d2076](https://github.com/lifinance/sdk/commit/e6d20763a7077978da61915dc579f3e8c6894204))

## [2.0.0-beta.9](https://github.com/lifinance/sdk/compare/v2.0.0-beta.8...v2.0.0-beta.9) (2023-04-21)

### Features

- add callbacks to support custom transaction config ([#128](https://github.com/lifinance/sdk/issues/128)) ([122f6b2](https://github.com/lifinance/sdk/commit/122f6b25d29e73ffe494f0c7fca28052956a9b28))

### Bug Fixes

- return contextual transaction error message ([#127](https://github.com/lifinance/sdk/issues/127)) ([4af19be](https://github.com/lifinance/sdk/commit/4af19be58d8afa1ce6f1c7b9bd5c5bcf054270f1))
- update step types ([de1434a](https://github.com/lifinance/sdk/commit/de1434a1ad825ee801dda3852bd8a8663c5c90dd))

## [2.0.0-beta.8](https://github.com/lifinance/sdk/compare/v2.0.0-beta.7...v2.0.0-beta.8) (2023-04-11)

### Bug Fixes

- update step types tests ([a2a75bd](https://github.com/lifinance/sdk/commit/a2a75bdda59f82da3732ebbe02d536b534c4902f))

## [2.0.0-beta.7](https://github.com/lifinance/sdk/compare/v2.0.0-beta.6...v2.0.0-beta.7) (2023-04-11)

### Features

- adding getConnections endpoint to SDK ([#130](https://github.com/lifinance/sdk/issues/130)) ([20f8464](https://github.com/lifinance/sdk/commit/20f84640df445224351f4c1817eb8e7e9f66c909))

### Bug Fixes

- errors in getStatus caused by the change of lifi/types ([#131](https://github.com/lifinance/sdk/issues/131)) ([f1eae4a](https://github.com/lifinance/sdk/commit/f1eae4acc86484632c904ac72eb8ff1048daf814))
- skip tracking headers in non-lifi api calls ([#126](https://github.com/lifinance/sdk/issues/126)) ([8a02690](https://github.com/lifinance/sdk/commit/8a026907dd75c2a9cafe8e1adb6c8914c8ff6867))
- typos ([#129](https://github.com/lifinance/sdk/issues/129)) ([a676806](https://github.com/lifinance/sdk/commit/a676806924968cea13ae8d7f0ac6a1bad735472d))
- update step types ([#132](https://github.com/lifinance/sdk/issues/132)) ([be473a5](https://github.com/lifinance/sdk/commit/be473a5e38d840a748356515b9080eb05a44325d))

## [2.0.0-beta.6](https://github.com/lifinance/sdk/compare/v2.0.0-beta.5...v2.0.0-beta.6) (2023-03-21)

## [2.0.0-beta.5](https://github.com/lifinance/sdk/compare/v2.0.0-beta.4...v2.0.0-beta.5) (2023-03-17)

### Features

- adding widget + sdk version in header ([#125](https://github.com/lifinance/sdk/issues/125)) ([3516717](https://github.com/lifinance/sdk/commit/35167179c0130194a4800842f1afd8376aefa699))
- allow user tracking by passing userId in header ([#123](https://github.com/lifinance/sdk/issues/123)) ([d5b2d84](https://github.com/lifinance/sdk/commit/d5b2d845e9b7aa22ea3c287183e4e3118a328fe5))

## [2.0.0-beta.4](https://github.com/lifinance/sdk/compare/v2.0.0-beta.3...v2.0.0-beta.4) (2023-03-13)

## [2.0.0-beta.3](https://github.com/lifinance/sdk/compare/v2.0.0-beta.2...v2.0.0-beta.3) (2023-03-09)

### Bug Fixes

- filter undefined config props ([326d7bb](https://github.com/lifinance/sdk/commit/326d7bbb84c6aa99f4abac978134e10da2dad532))

## [2.0.0-beta.2](https://github.com/lifinance/sdk/compare/v2.0.0-beta.1...v2.0.0-beta.2) (2023-03-08)

### Bug Fixes

- add missing types for gas recommendation ([3d2a044](https://github.com/lifinance/sdk/commit/3d2a044fadb1dff7213baea5e946c7541a121f74))

## [2.0.0-beta.1](https://github.com/lifinance/sdk/compare/v2.0.0-beta.0...v2.0.0-beta.1) (2023-03-08)

### Bug Fixes

- check package updates URL ([7a3db8c](https://github.com/lifinance/sdk/commit/7a3db8cc068051c77d1402276cc1724fcb4b98a0))

## [2.0.0-beta.0](https://github.com/lifinance/sdk/compare/v1.7.2...v2.0.0-beta.0) (2023-03-08)

### Features

- add gas recommendation endpoint ([#122](https://github.com/lifinance/sdk/issues/122)) ([ea31d1e](https://github.com/lifinance/sdk/commit/ea31d1e9989fc0e3fa1ba04f3fdf97d0601fa366))
- move to yarn 3 ([3f39a7a](https://github.com/lifinance/sdk/commit/3f39a7adf3054c8df1d84d34ef5b3866251b4c6f))
- remove axios and move to native fetch ([#113](https://github.com/lifinance/sdk/issues/113)) ([7783122](https://github.com/lifinance/sdk/commit/7783122d931461d2951cf84619b210677ff427ae))

### Bug Fixes

- add handling for replacement fee too low ([#112](https://github.com/lifinance/sdk/issues/112)) ([b09c874](https://github.com/lifinance/sdk/commit/b09c8741cb79f0e10685d648e0472dbb249218e4))
- configured as step as lifi-step ([22962b1](https://github.com/lifinance/sdk/commit/22962b18409a01a89ccb34d17ee8091249587f1f))
- error handling ([bb73fc9](https://github.com/lifinance/sdk/commit/bb73fc93bde151e936e68de88bf9b5de79fe2aa5))
- return large numbers as string ([cc927e0](https://github.com/lifinance/sdk/commit/cc927e0a033c29adf01ee4d3c6c39e30642a494f))
- review comments ([260335b](https://github.com/lifinance/sdk/commit/260335bc79303b8ce9acdaf0d0cb1db00bf953bb))

### [1.7.2](https://github.com/lifinance/sdk/compare/v1.7.1...v1.7.2) (2022-12-13)

### [1.7.1](https://github.com/lifinance/sdk/compare/v1.7.0...v1.7.1) (2022-12-12)

### Bug Fixes

- lock axios version ([a079ae1](https://github.com/lifinance/sdk/commit/a079ae17ab06e32e733bb1896d3d9844d09e5bd4))

## [1.7.0](https://github.com/lifinance/sdk/compare/v1.6.4...v1.7.0) (2022-11-23)

### Features

- add acceptExchangeRateUpdateHook and return gas info during route execution ([#111](https://github.com/lifinance/sdk/issues/111)) ([65c4cb1](https://github.com/lifinance/sdk/commit/65c4cb1c68fc0e7b60f1c19a42105772998cdb16))

### [1.6.4](https://github.com/lifinance/sdk/compare/v1.6.3...v1.6.4) (2022-11-16)

### [1.6.3](https://github.com/lifinance/sdk/compare/v1.6.2...v1.6.3) (2022-10-26)

### Bug Fixes

- getChains types ([06f969b](https://github.com/lifinance/sdk/commit/06f969b18ce778cb66e8f14993cc8a215a1213e8))

### [1.6.2](https://github.com/lifinance/sdk/compare/v1.6.1...v1.6.2) (2022-10-26)

### [1.6.1](https://github.com/lifinance/sdk/compare/v1.6.0...v1.6.1) (2022-10-24)

## [1.6.0](https://github.com/lifinance/sdk/compare/v1.5.0...v1.6.0) (2022-09-14)

### Features

- add bridgeExplorerLink to receiving chain process ([#110](https://github.com/lifinance/sdk/issues/110)) ([b9891a5](https://github.com/lifinance/sdk/commit/b9891a5b463412bbd29b88b91c2135bec9ef79fc))

## [1.5.0](https://github.com/lifinance/sdk/compare/v1.4.1...v1.5.0) (2022-09-06)

### Features

- add an option to start or resume execution in background ([#103](https://github.com/lifinance/sdk/issues/103)) ([c452559](https://github.com/lifinance/sdk/commit/c45255991ebcf494715c094db77f6c7599080c5d)), closes [#106](https://github.com/lifinance/sdk/issues/106) [#104](https://github.com/lifinance/sdk/issues/104)

### [1.4.1](https://github.com/lifinance/sdk/compare/v1.4.0...v1.4.1) (2022-09-06)

## [1.4.0](https://github.com/lifinance/sdk/compare/v1.3.1...v1.4.0) (2022-09-05)

### Features

- skip step tx generation if tx data already provided ([#100](https://github.com/lifinance/sdk/issues/100)) ([280de4a](https://github.com/lifinance/sdk/commit/280de4a3d96b8077893e0bc1e0ed944f4772c5fb))

### [1.3.1](https://github.com/lifinance/sdk/compare/v1.3.0...v1.3.1) (2022-09-05)

### Bug Fixes

- pass default options right for quote requests ([#109](https://github.com/lifinance/sdk/issues/109)) ([776c5a3](https://github.com/lifinance/sdk/commit/776c5a33f0ac7e6525659878cf7323244f055e77))

## [1.3.0](https://github.com/lifinance/sdk/compare/v1.2.2...v1.3.0) (2022-09-05)

### Features

- add TransactionRejected error ([#104](https://github.com/lifinance/sdk/issues/104)) ([2c180fd](https://github.com/lifinance/sdk/commit/2c180fd0cedbdf3acbf77326d69eb2a328c59170))
- **config:** set default integrator string ([#107](https://github.com/lifinance/sdk/issues/107)) ([f8ef3bf](https://github.com/lifinance/sdk/commit/f8ef3bfeff8bf0e6d5d9eec172bb7d7d86ec123f))

### Bug Fixes

- duplicates for LifiErrorCodes ([#106](https://github.com/lifinance/sdk/issues/106)) ([d63a80b](https://github.com/lifinance/sdk/commit/d63a80b2106d7f18d51e9f30b49dc896f5a30019))

### [1.2.2](https://github.com/lifinance/sdk/compare/v1.2.1...v1.2.2) (2022-08-24)

### [1.2.1](https://github.com/lifinance/sdk/compare/v1.2.0...v1.2.1) (2022-08-22)

## [1.2.0](https://github.com/lifinance/sdk/compare/v1.1.6...v1.2.0) (2022-08-22)

### Features

- add version check ([#102](https://github.com/lifinance/sdk/issues/102)) ([dbc0fc5](https://github.com/lifinance/sdk/commit/dbc0fc5805a2d6c9b3da8547d44c3e93f1a3b8ed))

### [1.1.6](https://github.com/lifinance/sdk/compare/v1.1.5...v1.1.6) (2022-08-19)

### [1.1.5](https://github.com/lifinance/sdk/compare/v1.1.4...v1.1.5) (2022-08-19)

### [1.1.4](https://github.com/lifinance/sdk/compare/v1.1.3...v1.1.4) (2022-08-19)

### [1.1.3](https://github.com/lifinance/sdk/compare/v1.1.2...v1.1.3) (2022-08-06)

### Bug Fixes

- cleanup after failure ([#99](https://github.com/lifinance/sdk/issues/99)) ([04501d6](https://github.com/lifinance/sdk/commit/04501d6a1600cd0354cd2cd83b54cde9e2915deb))

### [1.1.2](https://github.com/lifinance/sdk/compare/v1.1.1...v1.1.2) (2022-08-04)

### Bug Fixes

- contract call endpoint ([#98](https://github.com/lifinance/sdk/issues/98)) ([d21ccc9](https://github.com/lifinance/sdk/commit/d21ccc974caf4632a1f2c9c38c52def89332e284))

### [1.1.1](https://github.com/lifinance/sdk/compare/v1.1.0...v1.1.1) (2022-08-03)

### Bug Fixes

- statusmanager reference issue ([#96](https://github.com/lifinance/sdk/issues/96)) ([0e4fe27](https://github.com/lifinance/sdk/commit/0e4fe27c58d4911347cd45163657aa3d8be9066e))

## [1.1.0](https://github.com/lifinance/sdk/compare/v1.0.2...v1.1.0) (2022-08-02)

### Features

- add fee parameter and getContractCallQuote endpoint ([#92](https://github.com/lifinance/sdk/issues/92)) ([56695d6](https://github.com/lifinance/sdk/commit/56695d6026e99951a4518e45d1a4965f7546d204))
- add gasinformation to execution object ([#91](https://github.com/lifinance/sdk/issues/91)) ([f3a13b4](https://github.com/lifinance/sdk/commit/f3a13b4458db4c5dea245ae56f205a58b6cd00ed))
- expose get getRpcProvider ([#89](https://github.com/lifinance/sdk/issues/89)) ([750b675](https://github.com/lifinance/sdk/commit/750b675a6dbca0ae18361ee150f292a9ec820dfd))
- increase gasLimit or gasPrice on restart if necessary ([#90](https://github.com/lifinance/sdk/issues/90)) ([6f947d3](https://github.com/lifinance/sdk/commit/6f947d3b0b326f821fcee448636b65a10ee4f38a))

### Bug Fixes

- build error ([#94](https://github.com/lifinance/sdk/issues/94)) ([810028e](https://github.com/lifinance/sdk/commit/810028e0d2fb7d09dd5b9d5829faab983df5ae5a))
- failing tests ([#93](https://github.com/lifinance/sdk/issues/93)) ([318ec7b](https://github.com/lifinance/sdk/commit/318ec7ba3bbe21dbcad38baba09ef9fcc38469bd))
- update execution state ([#88](https://github.com/lifinance/sdk/issues/88)) ([d974263](https://github.com/lifinance/sdk/commit/d9742636f5aeb77a3b4c1db5eecc6c6625812430))

### [1.0.2](https://github.com/lifinance/sdk/compare/v1.0.1...v1.0.2) (2022-07-15)

### [1.0.1](https://github.com/lifinance/sdk/compare/v1.0.0...v1.0.1) (2022-07-14)

### Bug Fixes

- adjust approval messages ([f445021](https://github.com/lifinance/sdk/commit/f445021761bda2e4fd1d7eab90f0a04be4827280))
- handle more multicall failure cases ([#86](https://github.com/lifinance/sdk/issues/86)) ([f7acaca](https://github.com/lifinance/sdk/commit/f7acaca2ab48f58844ec331cb207fa6592488fb1))
- publishing script ([8c2f12a](https://github.com/lifinance/sdk/commit/8c2f12a7ee091547980f7622ba34fde8d548f606))

## [1.0.0](https://github.com/lifinance/sdk/compare/v1.0.0-beta.14...v1.0.0) (2022-07-12)

### ⚠ BREAKING CHANGES

- move to a new @lifi scope (#85)

### Features

- add func to check for correct native token ([#84](https://github.com/lifinance/sdk/issues/84)) ([865bc14](https://github.com/lifinance/sdk/commit/865bc14594902c7b94c30f5a910b7897b1133bd5))
- move to a new [@lifi](https://github.com/lifi) scope ([#85](https://github.com/lifinance/sdk/issues/85)) ([b58c5a1](https://github.com/lifinance/sdk/commit/b58c5a10e2c47fff3e1c43ae15516514b90b9197))
- new error messages ([#83](https://github.com/lifinance/sdk/issues/83)) ([ccebe17](https://github.com/lifinance/sdk/commit/ccebe170d32001377eb7b632afd76729252a8994))

## [1.0.0-beta.14](https://github.com/lifinance/sdk/compare/v1.0.0-beta.13...v1.0.0-beta.14) (2022-07-06)

### Features

- add more error logging ([#82](https://github.com/lifinance/sdk/issues/82)) ([edb4f85](https://github.com/lifinance/sdk/commit/edb4f851111bf905a266d831aae591f8a86518d0))
- use new substates from api ([#81](https://github.com/lifinance/sdk/issues/81)) ([4ad51a2](https://github.com/lifinance/sdk/commit/4ad51a2a8c946a99e5a4b6c5663f856f2f7fd497))

## [1.0.0-beta.13](https://github.com/lifinance/sdk/compare/v1.0.0-beta.12...v1.0.0-beta.13) (2022-07-05)

### Bug Fixes

- wait for replaced transaction ([#80](https://github.com/lifinance/sdk/issues/80)) ([6d29b2e](https://github.com/lifinance/sdk/commit/6d29b2e587f76355fb1d8c07e6334160d7aaccb6))

## [1.0.0-beta.12](https://github.com/lifinance/sdk/compare/v1.0.0-beta.11...v1.0.0-beta.12) (2022-06-29)

### Features

- better resume of failed transactions ([#78](https://github.com/lifinance/sdk/issues/78)) ([1558c47](https://github.com/lifinance/sdk/commit/1558c4768c39b8d9e42c2b6e92d78236c7d29669))
- handle slippage errors ([#79](https://github.com/lifinance/sdk/issues/79)) ([b672ed9](https://github.com/lifinance/sdk/commit/b672ed905db146a87cce62fa8045d8a476da0cfb))

## [1.0.0-beta.11](https://github.com/lifinance/sdk/compare/v1.0.0-beta.10...v1.0.0-beta.11) (2022-06-08)

## [1.0.0-beta.10](https://github.com/lifinance/sdk/compare/v1.0.0-beta.9...v1.0.0-beta.10) (2022-06-07)

### Bug Fixes

- fix dist folder ([868bcc9](https://github.com/lifinance/sdk/commit/868bcc9628c8ae02809cb65fd0ffc1d2ec254666))

## [1.0.0-beta.9](https://github.com/lifinance/sdk/compare/v1.0.0-beta.8...v1.0.0-beta.9) (2022-06-07)

### Bug Fixes

- updated e2e + added tsc compilation on push ([#77](https://github.com/lifinance/sdk/issues/77)) ([7d99cd1](https://github.com/lifinance/sdk/commit/7d99cd11a705cf30d48903dea2c158aa16ae7a7e))

## [1.0.0-beta.8](https://github.com/lifinance/sdk/compare/v1.0.0-beta.7...v1.0.0-beta.8) (2022-06-02)

### Features

- use tryBlockAndAggregate to fetch balances ([#76](https://github.com/lifinance/sdk/issues/76)) ([5f01961](https://github.com/lifinance/sdk/commit/5f019619c11269c197a777c323eb18de11a403dd))

## [1.0.0-beta.7](https://github.com/lifinance/sdk/compare/v1.0.0-beta.6...v1.0.0-beta.7) (2022-06-01)

### Features

- improve balance error messages ([#74](https://github.com/lifinance/sdk/issues/74)) ([b249732](https://github.com/lifinance/sdk/commit/b249732cfef182158106de52fec24948e2a5dbe3))

### Bug Fixes

- added toolDetails + workaround for non EVM chains testing ([#70](https://github.com/lifinance/sdk/issues/70)) ([f972477](https://github.com/lifinance/sdk/commit/f972477573d5f969c7294b3054b96c1357e42893))
- fix yarn.lock ([abdef57](https://github.com/lifinance/sdk/commit/abdef57b6ee1d444602cdcd6e34b61c3e66d86ab))
- log error if provider can not be configured ([#75](https://github.com/lifinance/sdk/issues/75)) ([85e22e9](https://github.com/lifinance/sdk/commit/85e22e96427b08381eefe263a079a5b1057988df))
- **utils:** only allow one status poll loop per tx ([#69](https://github.com/lifinance/sdk/issues/69)) ([0cc7e2b](https://github.com/lifinance/sdk/commit/0cc7e2b73222614262e7fd263112407791d62a4b))

## [1.0.0-beta.6](https://github.com/lifinance/sdk/compare/v1.0.0-beta.5...v1.0.0-beta.6) (2022-05-17)

### Features

- expose error codes ([e151051](https://github.com/lifinance/sdk/commit/e151051e96d57c99606bc447d4391e9f7bc8a266))

## [1.0.0-beta.5](https://github.com/lifinance/sdk/compare/v1.0.0-beta.4...v1.0.0-beta.5) (2022-05-17)

### Bug Fixes

- add missing toAddress param ([#68](https://github.com/lifinance/sdk/issues/68)) ([c9318ed](https://github.com/lifinance/sdk/commit/c9318edef9b5ec2b2c86b7e2f8f1645ae597437e))

## [1.0.0-beta.4](https://github.com/lifinance/sdk/compare/v1.0.0-beta.3...v1.0.0-beta.4) (2022-05-13)

### Bug Fixes

- fix types for requests cancellation ([36d7b55](https://github.com/lifinance/sdk/commit/36d7b5561d2cc2c1b47eba2ac75f07554dfca118))

## [1.0.0-beta.3](https://github.com/lifinance/sdk/compare/v1.0.0-beta.2...v1.0.0-beta.3) (2022-05-13)

### Features

- add getTokens endpoint ([#65](https://github.com/lifinance/sdk/issues/65)) ([5d9319c](https://github.com/lifinance/sdk/commit/5d9319c3ee749a6b5a81847440a3e803ffe40ee8))
- add requests cancellation ([#67](https://github.com/lifinance/sdk/issues/67)) ([32d0595](https://github.com/lifinance/sdk/commit/32d059590e0c03844245138f9f2aa9e76d7b6166))

### Bug Fixes

- remove duplicated getRoutes logic ([#66](https://github.com/lifinance/sdk/issues/66)) ([52bb994](https://github.com/lifinance/sdk/commit/52bb994ea1f6d5be90755f4dea4e1f5198557a95))

## [1.0.0-beta.2](https://github.com/lifinance/sdk/compare/v1.0.0-beta.1...v1.0.0-beta.2) (2022-05-06)

### ⚠ BREAKING CHANGES

- refine error messages and codes (#64)

### Features

- refine error messages and codes ([#64](https://github.com/lifinance/sdk/issues/64)) ([543bd28](https://github.com/lifinance/sdk/commit/543bd28b7d41c8daee3a82ca95cde1fce56f8db9))

## [1.0.0-beta.1](https://github.com/lifinance/sdk/compare/v1.0.0-beta.0...v1.0.0-beta.1) (2022-05-06)

### ⚠ BREAKING CHANGES

- deep clone incoming routes to prevent side effects (#62)
- improve status management (#63)

### Features

- add retry logic to jest ([#59](https://github.com/lifinance/sdk/issues/59)) ([c62ac37](https://github.com/lifinance/sdk/commit/c62ac370504e6bf652c24c75888d1fc44d394683))
- added getTools ([#61](https://github.com/lifinance/sdk/issues/61)) ([82e8ddd](https://github.com/lifinance/sdk/commit/82e8ddd6becbbbb197bc8f68376f12cfc6426ec1))
- improve status management ([#63](https://github.com/lifinance/sdk/issues/63)) ([e22ab60](https://github.com/lifinance/sdk/commit/e22ab6077f2b4e4fd88ca6519154d6c74e7480e7))

### Bug Fixes

- deep clone incoming routes to prevent side effects ([#62](https://github.com/lifinance/sdk/issues/62)) ([6040757](https://github.com/lifinance/sdk/commit/6040757f96a77ef8d370abc92ea0128c555a6696)), closes [#61](https://github.com/lifinance/sdk/issues/61) [#63](https://github.com/lifinance/sdk/issues/63)
- fix optimism balance loading ([#57](https://github.com/lifinance/sdk/issues/57)) ([219c3a9](https://github.com/lifinance/sdk/commit/219c3a903e7568f4df9d058d9b83f6d99744766b))
- fix undefined route error ([#58](https://github.com/lifinance/sdk/issues/58)) ([8cb120e](https://github.com/lifinance/sdk/commit/8cb120eb509ae12afdc9cea933081b2f4c1cdc5f))

## [1.0.0-beta.0](https://github.com/lifinance/sdk/compare/v0.5.3...v1.0.0-beta.0) (2022-04-13)

### ⚠ BREAKING CHANGES

- use object pattern for public methods with many params (#56)
- load available chains from the backend (#53)

### Features

- load available chains from the backend ([#53](https://github.com/lifinance/sdk/issues/53)) ([67cff83](https://github.com/lifinance/sdk/commit/67cff834aa7643234ec43626489059869e018787))
- use /status for swap execution handling ([#55](https://github.com/lifinance/sdk/issues/55)) ([0e4821c](https://github.com/lifinance/sdk/commit/0e4821c3784d87e0e4ac725eea14b3f14fe8b03c))
- use object pattern for public methods with many params ([#56](https://github.com/lifinance/sdk/issues/56)) ([b167240](https://github.com/lifinance/sdk/commit/b167240602b13d3733e5e4de5271411b5fdbd4b2))

### Bug Fixes

- handle status result 'FAILED' correctly ([#54](https://github.com/lifinance/sdk/issues/54)) ([a2113a4](https://github.com/lifinance/sdk/commit/a2113a42dc05c3cc9666a6f73bc64fe0b083372b))
- route undefined bug ([#52](https://github.com/lifinance/sdk/issues/52)) ([f0bd05e](https://github.com/lifinance/sdk/commit/f0bd05e8e8454ee570ed908b9584d24dcfadc10e))

### [0.5.4](https://github.com/lifinance/sdk/compare/v0.5.3...v0.5.4) (2022-04-04)

### [0.5.3](https://github.com/lifinance/sdk/compare/v0.5.2...v0.5.3) (2022-04-04)

### [0.5.2](https://github.com/lifinance/sdk/compare/v0.5.1...v0.5.2) (2022-04-04)

### Features

- adjust status handling to new behaviour ([#50](https://github.com/lifinance/sdk/issues/50)) ([3d3c540](https://github.com/lifinance/sdk/commit/3d3c5403da8392d3e9e62271c0b84c71042b73c4))

### Bug Fixes

- continue status calls after failure ([#49](https://github.com/lifinance/sdk/issues/49)) ([3db0a62](https://github.com/lifinance/sdk/commit/3db0a626cc6eb8449c11ed5b3091a748f9c38094))

### [0.5.1](https://github.com/lifinance/sdk/compare/v0.5.0...v0.5.1) (2022-03-24)

## [0.5.0](https://github.com/lifinance/sdk/compare/v0.4.11...v0.5.0) (2022-03-24)

### [0.4.11](https://github.com/lifinance/sdk/compare/v0.4.10...v0.4.11) (2022-03-24)

### Features

- add infinite approval to execution settings ([#47](https://github.com/lifinance/sdk/issues/47)) ([e2b3995](https://github.com/lifinance/sdk/commit/e2b39950a8e3d06998ce492ffd6bfcc2b36c35de))
- add token approval methods ([#48](https://github.com/lifinance/sdk/issues/48)) ([1f3b64d](https://github.com/lifinance/sdk/commit/1f3b64d8e545a0eb4ca33e94065b6b99dd02b0e3))

### [0.4.10](https://github.com/lifinance/sdk/compare/v0.4.9...v0.4.10) (2022-03-20)

### Features

- add chains endpoint to SDK ([#46](https://github.com/lifinance/sdk/issues/46)) ([4b500d7](https://github.com/lifinance/sdk/commit/4b500d738303e1c67f54c929447157a1fab26f8a))

### [0.4.9](https://github.com/lifinance/sdk/compare/v0.4.8...v0.4.9) (2022-03-15)

### Bug Fixes

- store received token in execution object ([#45](https://github.com/lifinance/sdk/issues/45)) ([8115ccd](https://github.com/lifinance/sdk/commit/8115ccde4123c420d7e3f96b1e3e2b67c4773e68))

### [0.4.8](https://github.com/lifinance/sdk/compare/v0.4.7...v0.4.8) (2022-03-07)

### Features

- randomly select RPCs to prevent quota issues ([#44](https://github.com/lifinance/sdk/issues/44)) ([4346282](https://github.com/lifinance/sdk/commit/4346282ccd82072cba0e8ba1101f1b55b5bbd8f4))

### [0.4.7](https://github.com/lifinance/sdk/compare/v0.4.6...v0.4.7) (2022-02-24)

### Features

- use common bridge executor for all known BridgeTools ([#43](https://github.com/lifinance/sdk/issues/43)) ([77626b3](https://github.com/lifinance/sdk/commit/77626b35c617a594f7f1924fc6860c35b9fafa8c))

### [0.4.6](https://github.com/lifinance/sdk/compare/v0.4.5-beta.2...v0.4.6) (2022-02-24)

### Bug Fixes

- handle tokens with 0xeee... zero
  addresses ([#41](https://github.com/lifinance/sdk/issues/41)) ([130df5](https://github.com/lifinance/sdk/commit/130df5a3c60e4e5848e7893035c19bec6a9e8365))

### Features

- use common bridge executor for bridge
  calls ([#42](https://github.com/lifinance/sdk/issues/40)) ([2c8865](https://github.com/lifinance/sdk/commit/2c88651532af66a31108489dd455a2fece54436b))
- **Hop:** use common bridge executor for hop
  transfers ([#40](https://github.com/lifinance/sdk/issues/40)) ([b65519](https://github.com/lifinance/sdk/commit/b655190a481a29b1b09b09e97c1c9edd1d25fd92))

### [0.4.5](https://github.com/lifinance/sdk/compare/v0.4.4...v0.4.5) (2022-02-10)

### [0.4.4](https://github.com/lifinance/sdk/compare/v0.4.2...v0.4.4) (2022-02-09)

### Bug Fixes

- check chain before sending
  transactions ([#33](https://github.com/lifinance/sdk/issues/33)) ([6b92a77](https://github.com/lifinance/sdk/commit/6b92a7740d00427244c48df2a4c30f255e2a89ec))
- fix type changes ([59b9981](https://github.com/lifinance/sdk/commit/59b9981d7b71704bcb137ecc2de4af09f3f819a8))
- **nxtp:** wait for subgraph setup before calling
  waitFor ([62c7f73](https://github.com/lifinance/sdk/commit/62c7f73fe186c6ebd70fdbb38c84863abb71fc52))
- show better connext error
  message ([#32](https://github.com/lifinance/sdk/issues/32)) ([e3f9998](https://github.com/lifinance/sdk/commit/e3f9998c12a16b99e2b3d3b638b47016d90a85fe))

### [0.4.3](https://github.com/lifinance/sdk/compare/v0.4.2...v0.4.3) (2022-01-29)

### [0.4.2](https://github.com/lifinance/sdk/compare/v0.4.1...v0.4.2) (2022-01-28)

### Features

- add new API endpoints to
  SDK ([#30](https://github.com/lifinance/sdk/issues/30)) ([89ace22](https://github.com/lifinance/sdk/commit/89ace22ed6f7a76900ebdffb85b4393ba687770c))
- improve handling of wallet & backend
  errors ([#22](https://github.com/lifinance/sdk/issues/22)) ([05e94d6](https://github.com/lifinance/sdk/commit/05e94d617ac22928bbc3265d3a75579e7e5a833d))
- use v1 LiFi
  endpoints ([#29](https://github.com/lifinance/sdk/issues/29)) ([c271425](https://github.com/lifinance/sdk/commit/c2714252a9be2df0ea1e1a30b7f01be3839bb563))

### Bug Fixes

- **Hop:** check subgraphs for success confirmation instead of using hop
  sdk ([#24](https://github.com/lifinance/sdk/issues/24)) ([ce95623](https://github.com/lifinance/sdk/commit/ce956233f19c16ba017606207715f5ab61143032))
- **nxtp:** improve nxtp timeout
  handling ([#23](https://github.com/lifinance/sdk/issues/23)) ([fa12dec](https://github.com/lifinance/sdk/commit/fa12dec9834d236ae8a621866b3813d19a56107e))
- **nxtp:** use transactionId returned by the backend (
  LF-78) ([121c103](https://github.com/lifinance/sdk/commit/121c1032a989a137d8d473af233e362e0d80ff3b))
- resolve eslint
  issues ([#27](https://github.com/lifinance/sdk/issues/27)) ([5b307ce](https://github.com/lifinance/sdk/commit/5b307ce749c6f9e87513155778421eb6323b148a))
- type in
  hook ([#28](https://github.com/lifinance/sdk/issues/28)) ([9e72a39](https://github.com/lifinance/sdk/commit/9e72a3917a9fa6441b859dc6492b73dd9568df92))

### [0.4.1](https://github.com/lifinance/sdk/compare/v0.4.0...v0.4.1) (2022-01-14)

## [0.4.0](https://github.com/lifinance/sdk/compare/v0.3.3...v0.4.0) (2022-01-14)

### ⚠ BREAKING CHANGES

- interface of external status management methods changed

### Bug Fixes

- **nxtp:** handle cancelled
  transfers ([#18](https://github.com/lifinance/sdk/issues/18)) ([02cd6de](https://github.com/lifinance/sdk/commit/02cd6deb499e5b6b08ee111dcefe2ebda81da548))
- **scripts:** make install script OS
  agnostic ([6792a8f](https://github.com/lifinance/sdk/commit/6792a8fceb4246ed77b18ef58481fa56a6bca92c))

- refactor status
  handling ([#5](https://github.com/lifinance/sdk/issues/5)) ([aa924d8](https://github.com/lifinance/sdk/commit/aa924d80a3b151b8ca750a311436fb10aa4f8f7a))

### [0.3.4](https://github.com/lifinance/sdk/compare/v0.3.3...v0.3.4) (2022-01-12)

### Bug Fixes

- **nxtp:** handle cancelled
  transfers ([#18](https://github.com/lifinance/sdk/issues/18)) ([02cd6de](https://github.com/lifinance/sdk/commit/02cd6deb499e5b6b08ee111dcefe2ebda81da548))
- **scripts:** make install script OS
  agnostic ([6792a8f](https://github.com/lifinance/sdk/commit/6792a8fceb4246ed77b18ef58481fa56a6bca92c))

### [0.3.3](https://github.com/lifinance/sdk/compare/v0.2.3...v0.3.3) (2022-01-04)

### Bug Fixes

- **nxtp:** wait until balance rpc contains block number larger than claim block
  number ([#14](https://github.com/lifinance/sdk/issues/14)) ([5146af0](https://github.com/lifinance/sdk/commit/5146af0a2596f202eec74ffc0af89905264ab66c))

### [0.2.3](https://github.com/lifinance/sdk/compare/v0.2.2...v0.2.3) (2021-12-30)

### Features

- **bal:** add local balance checks to avoid impossible
  transactions ([2a8e0b2](https://github.com/lifinance/sdk/commit/2a8e0b2fd25622cdb9f253e610e25fc0cde9d3f7))
- **balance:** update multicall contract usage in balance
  util ([#9](https://github.com/lifinance/sdk/issues/9)) ([74b1d8f](https://github.com/lifinance/sdk/commit/74b1d8fe4c2a4da505584db65826c015608ebebe))
- **dex:** parse exchange
  transactions ([97cba56](https://github.com/lifinance/sdk/commit/97cba56fdd97c6f7998e9da8b8346832ee5d25eb))

### [0.2.2](https://github.com/lifinance/sdk/compare/v0.2.1...v0.2.2) (2021-12-28)

### Bug Fixes

- **paraswap:** improve receipt
  parsing ([ee604a5](https://github.com/lifinance/sdk/commit/ee604a5e7fe4ae1e5c433441b7cb8fb0fd4e241d))

### [0.2.1](https://github.com/lifinance/sdk/compare/v0.2.0...v0.2.1) (2021-12-16)

## [0.2.0](https://github.com/lifinance/sdk/compare/v0.1.1...v0.2.0) (2021-12-16)

### Features

- **config:** allow to edit the underlying
  config ([#2](https://github.com/lifinance/sdk/issues/2)) ([3c04ead](https://github.com/lifinance/sdk/commit/3c04ead754097ae9d39071b87fe9f7174dee50e4))

### Bug Fixes

- **balance:** split large token lists into
  chunks ([#7](https://github.com/lifinance/sdk/issues/7)) ([d19f837](https://github.com/lifinance/sdk/commit/d19f837b2df88427444ea954016ed61a1cc2e0f8))

### [0.1.1](https://github.com/lifinance/sdk/compare/v0.1.0...v0.1.1) (2021-12-13)

### Features

- **balances:** handle empty token
  lists ([b0a4837](https://github.com/lifinance/sdk/commit/b0a48376b70b92266eff368437b56ac26a715c39))
- **nxtp:** handle encryption/decryption via
  hooks ([#4](https://github.com/lifinance/sdk/issues/4)) ([4e4f27d](https://github.com/lifinance/sdk/commit/4e4f27de798f2ccb9b04def0a518afdebb26cf43))

## [0.1.0](https://github.com/lifinance/sdk/compare/v0.0.2...v0.1.0) (2021-12-10)

- **Token:** refactor token and coin
  usage ([#1](https://github.com/lifinance/sdk/issues/1)) ([5ee4d86](https://github.com/lifinance/sdk/commit/5ee4d86ac037f74de0981139f8275031be58c82b))
