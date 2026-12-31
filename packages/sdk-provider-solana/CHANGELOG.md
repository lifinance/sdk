# @lifi/sdk-provider-solana

## 4.3.14

### Patch Changes

- [#596](https://github.com/lifinance/sdk/pull/596) [`e8964f3`](https://github.com/lifinance/sdk/commit/e8964f3db2b38da914912829e0fac0afc14938b2) Thanks [@Kayanski](https://github.com/Kayanski)! - Balance reads now move on to the next RPC URL after 10 s and cancel the request to the hung URL. Before, a URL that never answered blocked the read until the balance check gave up.
- Updated dependencies [[`d4f8e76`](https://github.com/lifinance/sdk/commit/d4f8e76cb32202a630f9bbc37fce256d80a7aad3), [`6c7e372`](https://github.com/lifinance/sdk/commit/6c7e372abb091992cc2dae5b0e84ff8c689312fc), [`6c7e372`](https://github.com/lifinance/sdk/commit/6c7e372abb091992cc2dae5b0e84ff8c689312fc), [`e8964f3`](https://github.com/lifinance/sdk/commit/e8964f3db2b38da914912829e0fac0afc14938b2), [`5535e95`](https://github.com/lifinance/sdk/commit/5535e9576da3a1ae2748a3b3ee83b73a459df3b6)]:
  - @lifi/sdk@4.18.0

## 4.3.13

### Patch Changes

- [#590](https://github.com/lifinance/sdk/pull/590) [`e989617`](https://github.com/lifinance/sdk/commit/e989617b8caaf28bbb654ded981d40e5b5bbd306) Thanks [@mmioana](https://github.com/mmioana)! - Stop the balance check from asking for SOL that `svmSponsor` pays (gas and rent fees), so sponsored routes run from wallets that hold no SOL.
- Updated dependencies [[`e989617`](https://github.com/lifinance/sdk/commit/e989617b8caaf28bbb654ded981d40e5b5bbd306)]:
  - @lifi/sdk@4.17.0

## 4.3.12

### Patch Changes

- Updated dependencies [[`6949966`](https://github.com/lifinance/sdk/commit/694996649d908a73f093c0111f8aef5897653515), [`d83edff`](https://github.com/lifinance/sdk/commit/d83edff0fedb9632ebdc2d7b2b84911a51592e75), [`4bcfa9f`](https://github.com/lifinance/sdk/commit/4bcfa9f67e262be37df76251b5958ee75b27a6b6)]:
  - @lifi/sdk@4.16.0

## 4.3.11

### Patch Changes

- Updated dependencies [[`375a34e`](https://github.com/lifinance/sdk/commit/375a34e5ec5f3dcd5c945163abe7aa8ffe92bb8e), [`0466aa7`](https://github.com/lifinance/sdk/commit/0466aa7cfb06bfa7b49db7e475f4301f780799a9), [`4612bf0`](https://github.com/lifinance/sdk/commit/4612bf0fb2f1ffbced490f5d7b66cc3f9ade05a0), [`4b635af`](https://github.com/lifinance/sdk/commit/4b635afd726d4cab53cf1119f01787b597a1c0b0)]:
  - @lifi/sdk@4.15.0

## 4.3.10

### Patch Changes

- Updated dependencies [[`09fa8a3`](https://github.com/lifinance/sdk/commit/09fa8a35f30fe67f136cd6d6c7bd32c23f1b8c1f)]:
  - @lifi/sdk@4.14.0

## 4.3.9

### Patch Changes

- [#555](https://github.com/lifinance/sdk/pull/555) [`e2541bd`](https://github.com/lifinance/sdk/commit/e2541bde4b5fcd6b73d2711644b4aa86216a0362) Thanks [@chybisov](https://github.com/chybisov)! - A wallet error with only the text "Transaction canceled" now gets the code `SignatureRejected` (1012), not `UnknownError` (1000). The SDK already uses this code when the user rejects a sign request. Apps can then show the rejection message and do not report the cancel as a failure.

## 4.3.8

### Patch Changes

- [#539](https://github.com/lifinance/sdk/pull/539) [`b80e5f4`](https://github.com/lifinance/sdk/commit/b80e5f49941190812935644c55d5c9c075bac354) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: @lifi/types to 18.16.0, bitcoinjs-lib to 7.0.5, viem to 2.57.17, @solana/kit to 8.6.0, @stellar/stellar-sdk to 17.4.0, @mysten/sui to 2.39.1.
- Updated dependencies [[`aa5d2ff`](https://github.com/lifinance/sdk/commit/aa5d2ffe2acccc7c7e17eac09562f491eb9cc0ac), [`b80e5f4`](https://github.com/lifinance/sdk/commit/b80e5f49941190812935644c55d5c9c075bac354), [`3129a50`](https://github.com/lifinance/sdk/commit/3129a50fadf41317592b2403c42f2816540cb045)]:
  - @lifi/sdk@4.13.0

## 4.3.7

### Patch Changes

- [#522](https://github.com/lifinance/sdk/pull/522) [`1bf151e`](https://github.com/lifinance/sdk/commit/1bf151e347ae06c3688b0fa5fa08422e49a7fa76) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: bitcoinjs-lib to 7.0.4, @solana/kit to 8.5.0, @mysten/sui to 2.36.0.

## 4.3.6

### Patch Changes

- [#518](https://github.com/lifinance/sdk/pull/518) [`54ef885`](https://github.com/lifinance/sdk/commit/54ef8856baabf030072602144aa667f69627d3fc) Thanks [@chybisov](https://github.com/chybisov)! - Jito bundles now confirm by the signatures of their transactions (`getSignatureStatuses`) on every read RPC. Only the RPCs that send a bundle need Jito support. The SDK no longer reads the `sendBundle` answer, so a sender that answers with the transaction signatures instead of a bundle ID no longer makes the step fail with `RpcUnavailable` (1027). The bundle confirmation errors now say "Solana RPC" instead of "Jito RPC".
- Updated dependencies [[`07cc186`](https://github.com/lifinance/sdk/commit/07cc1869a6966980ce2226036f8b441ce68f0a36)]:
  - @lifi/sdk@4.12.1

## 4.3.5

### Patch Changes

- Updated dependencies [[`5dc9cc5`](https://github.com/lifinance/sdk/commit/5dc9cc5f52b0308962b822cfacd766dbf27bab3c)]:
  - @lifi/sdk@4.12.0

## 4.3.4

### Patch Changes

- [#507](https://github.com/lifinance/sdk/pull/507) [`14f4ecc`](https://github.com/lifinance/sdk/commit/14f4ecc2714799449d57b61ff06b040df505184e) Thanks [@chybisov](https://github.com/chybisov)! - Resume a signed or broadcast transaction instead of signing again. The signed transaction is stored in `txHex` and resent after a reload until it confirms or its blockhash expires (a durable-nonce transaction only within two minutes of signing); a transaction is declared dropped only when it can no longer land, an RPC whose history covers the signing time does not find it, and the LI.FI status API does not know it. It can no longer land when its blockhash expired or, without a blockhash verdict (an RPC without `isBlockhashValid`, a probe error, no RPC answering, a route stored without `txHex`, or a durable-nonce transaction past its two-minute resend window), about 5 minutes after signing (`isOldEnoughToDrop`). The sign task checks the action again after the wallet returns: if a stopped run's transaction merged into it while the prompt was open, the step fails with `TransactionConflict` and the new signature is neither stored nor sent. The wallet account is resolved only when signing. An expired blockhash after the SDK stopped waiting now reports `TransactionExpired` instead of `RpcUnavailable` when an RPC answered.
- Updated dependencies [[`bb964c0`](https://github.com/lifinance/sdk/commit/bb964c03d8ea1770303ab1bba803373a80e6388f), [`48af3ae`](https://github.com/lifinance/sdk/commit/48af3aeb250299ef9d2ff9eb79a38a6b8f52d409), [`14f4ecc`](https://github.com/lifinance/sdk/commit/14f4ecc2714799449d57b61ff06b040df505184e)]:
  - @lifi/sdk@4.11.0

## 4.3.3

### Patch Changes

- [#505](https://github.com/lifinance/sdk/pull/505) [`56f9913`](https://github.com/lifinance/sdk/commit/56f9913ccbc0508c94122baf3b7bbbcaa867d95b) Thanks [@chybisov](https://github.com/chybisov)! - Pick the first pipeline task by class reference instead of by class name. In builds that mangle class names, a step could start or resume at the wrong task — for example, an unneeded `approve()` before a native-token swap.

## 4.3.2

### Patch Changes

- [#500](https://github.com/lifinance/sdk/pull/500) [`6ffd1be`](https://github.com/lifinance/sdk/commit/6ffd1be6f6c2bd2b7f00cde9bcc72dfee56afe3d) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.57.1, @solana/kit to 8.4.0, @stellar/stellar-sdk to
  17.2.0 and @mysten/sui to 2.33.2.

## 4.3.1

### Patch Changes

- [#499](https://github.com/lifinance/sdk/pull/499) [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80) Thanks [@chybisov](https://github.com/chybisov)! - A user rejection from a Wallet Standard wallet (code `4001`, or a message such as "User rejected the request") is now reported as `SignatureRejected` instead of `UnknownError`. An `AbortError` is not treated as a rejection.
- Updated dependencies [[`dcbbdcc`](https://github.com/lifinance/sdk/commit/dcbbdccc2684c4549cbfe06444698f11347206af), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80)]:
  - @lifi/sdk@4.10.0

## 4.3.0

### Minor Changes

- [#493](https://github.com/lifinance/sdk/pull/493) [`145f2b4`](https://github.com/lifinance/sdk/commit/145f2b49dbbc55776e0b0fe34b0b890f3e5be199) Thanks [@chybisov](https://github.com/chybisov)! - Send transactions and Jito bundles through dedicated RPCs set by role in `rpcUrls[ChainId.SOL]`. Transactions go to the `write` RPCs. Bundles go to the `bundle` RPCs that pass the Jito probe, else to the Jito-capable `write` RPCs; while either list is set they never go to the read RPCs, and a Jito route fails with a configuration error if no URL in either list passes the probe. Reads, simulation and confirmation stay on the read RPCs; a write or bundle RPC receives no other reads than the Jito probe, which is cached per URL and repeated only after a failed probe's retry window. All confirmation branches share one send per resend interval, and a write RPC that has not answered its last send gets no new one, so each write RPC holds at most one open send, and a slow one delays confirmation polling by at most one resend interval. Without write or bundle lists, nothing changes.

### Patch Changes

- Updated dependencies [[`a65b003`](https://github.com/lifinance/sdk/commit/a65b00391698c3e8c2a1cd826bb0969c6977ecb6), [`9e815bd`](https://github.com/lifinance/sdk/commit/9e815bdd0d818b7e0866c78bdf48065185b64210), [`145f2b4`](https://github.com/lifinance/sdk/commit/145f2b49dbbc55776e0b0fe34b0b890f3e5be199)]:
  - @lifi/sdk@4.9.0

## 4.2.3

### Patch Changes

- [#489](https://github.com/lifinance/sdk/pull/489) [`1a7c966`](https://github.com/lifinance/sdk/commit/1a7c96646e7a5696443b5a88485bdfb33b51682d) Thanks [@chybisov](https://github.com/chybisov)! - Keep concurrent balance reads for different wallets apart. The Solana, Sui and Tron balance actions deduplicate their RPC calls while in flight, but the dedupe ids did not include the wallet address, so two wallets read at the same time could both get the balances of whichever request started first. The ids now include the wallet address.
- Updated dependencies [[`1a7c966`](https://github.com/lifinance/sdk/commit/1a7c96646e7a5696443b5a88485bdfb33b51682d), [`b17e93e`](https://github.com/lifinance/sdk/commit/b17e93ebc3303e34913d41dba4b71a99897138b6)]:
  - @lifi/sdk@4.8.2

## 4.2.2

### Patch Changes

- Updated dependencies [[`621d410`](https://github.com/lifinance/sdk/commit/621d410db320188677df50f5ec5bf4a1c65bf818)]:
  - @lifi/sdk@4.8.1

## 4.2.1

### Patch Changes

- [#484](https://github.com/lifinance/sdk/pull/484) [`13c19c4`](https://github.com/lifinance/sdk/commit/13c19c4441341683b9dbaa8943e950b8f7571304) Thanks [@chybisov](https://github.com/chybisov)! - Refresh runtime dependencies: `@lifi/types` to `^18.10.0`, `viem` to `^2.56.8`,
  `@mysten/sui` to `^2.31.3`, `@solana/kit` to `^8.3.0`,
  `@solana/wallet-standard-features` to `^1.5.0`, `@stellar/stellar-sdk` to `^17.1.0`,
  `@bigmi/core` to `^0.9.2` and `tronweb` to `^6.5.1`.
- Updated dependencies [[`13c19c4`](https://github.com/lifinance/sdk/commit/13c19c4441341683b9dbaa8943e950b8f7571304), [`252a06d`](https://github.com/lifinance/sdk/commit/252a06de1db75fad3d8501e05cc128b0a4c9d914), [`252a06d`](https://github.com/lifinance/sdk/commit/252a06de1db75fad3d8501e05cc128b0a4c9d914)]:
  - @lifi/sdk@4.8.0

## 4.2.0

### Minor Changes

- [#471](https://github.com/lifinance/sdk/pull/471) [`a57b439`](https://github.com/lifinance/sdk/commit/a57b4391b52d9bc535577dcbfad1523ab4d2e32f) Thanks [@chybisov](https://github.com/chybisov)! - Add optional `SDKProvider.isTokenAddress`, so callers can validate a token identifier without knowing how each ecosystem shapes one: `C…` contract ids on Stellar, `0x…::module::TYPE` coin types on Sui, an address in any letter case on Ethereum, and the wallet format on Solana and Tron. `BitcoinProvider` omits the method, because the token list names its native coin `bitcoin` rather than giving it an address. A missing method means the ecosystem has no token address format, so a caller must not fall back to `isAddress`.

### Patch Changes

- Updated dependencies [[`d7d8abb`](https://github.com/lifinance/sdk/commit/d7d8abb776aa943aafda62d17926b8575f770478), [`a57b439`](https://github.com/lifinance/sdk/commit/a57b4391b52d9bc535577dcbfad1523ab4d2e32f)]:
  - @lifi/sdk@4.7.0

## 4.1.3

### Patch Changes

- [#460](https://github.com/lifinance/sdk/pull/460) [`44a83e8`](https://github.com/lifinance/sdk/commit/44a83e80cd4b4145b45c5b41b09a17cb6382cc3d) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: `@solana/kit` to 8.2.0, `@mysten/sui` to 2.27.1.

## 4.1.2

### Patch Changes

- Updated dependencies [[`954bc4b`](https://github.com/lifinance/sdk/commit/954bc4bda013b470102041810daf95cb4f9181a1)]:
  - @lifi/sdk@4.6.1

## 4.1.1

### Patch Changes

- Updated dependencies [[`b5ace9d`](https://github.com/lifinance/sdk/commit/b5ace9d9a2a0267ae4231b42035b55a0e1def72e)]:
  - @lifi/sdk@4.6.0

## 4.1.0

### Minor Changes

- [#454](https://github.com/lifinance/sdk/pull/454) [`d86f36f`](https://github.com/lifinance/sdk/commit/d86f36f6c85d738a97ad8207e5e519fbefee7040) Thanks [@chybisov](https://github.com/chybisov)! - Bump `@solana/kit` from 7.1.0 to 8.0.0.
  
  v8 removes the deprecated compute-unit-limit estimation helpers
  (`estimateComputeUnitLimitFactory`, `estimateAndSetComputeUnitLimitFactory`,
  `fillTransactionMessageProvisoryComputeUnitLimit`), `getBigIntDowncastRequestTransformer`,
  the fixed transaction size constants (`TRANSACTION_PACKET_SIZE`,
  `TRANSACTION_PACKET_HEADER`, `TRANSACTION_SIZE_LIMIT`), and several
  `@solana/instruction-plans` result types, and it stops writing to the execution context in
  `createTransactionPlanExecutor`. This package uses none of them, so no migration was
  needed. `assertIsTransactionWithinSizeLimit` survives, and its threshold is now
  transaction-version-aware rather than a single constant.
  
  Minor rather than patch: no exported signature changes, but `@solana/kit` is a regular
  dependency whose types reach this package's public surface — `toAddress` is re-exported
  from it, and `SolanaProviderOptions.signedTransactions` is typed with its `Transaction`.
  Integrators who also depend on `@solana/kit` directly must move to 8.x, or they will
  resolve two copies whose types do not interchange.

- [#448](https://github.com/lifinance/sdk/pull/448) [`1ab67e5`](https://github.com/lifinance/sdk/commit/1ab67e5b5d89446a9c08530c6d9c296179e1a359) Thanks [@chybisov](https://github.com/chybisov)! - Fix false `TransactionExpired` errors on Solana swaps that confirmed on-chain.
  
  Confirmation stopped polling by comparing `getBlockHeight()` against a freshly
  fetched blockhash's `lastValidBlockHeight`. At least one endpoint in the
  default RPC set answers `getBlockHeight` with the slot number (~22M higher), so
  that comparison was false on its first evaluation and the endpoint never polled
  at all. Every swap then depended on the remaining endpoint alone.
  
  Polling now stops when the signed transaction's own blockhash dies, probed via
  `isBlockhashValid`, and in any case after a 90 second ceiling. `getBlockHeight`
  is never read. The wait is hard-bounded: branches abort 5 seconds after the
  ceiling, so allow ~95 seconds for the confirmation phase. A branch also gives up
  early once its endpoint has gone 30 seconds without answering a status read,
  which is long enough to ride out a throttling window rather than end the swap
  inside one.
  
  Minor rather than patch: no exported signature changes, but the error
  classification integrators branch on does. Transitions, old → new:
  
  - Standard path, no RPC returned a usable response: `TransactionError`
    `TransactionExpired` (1018) → `RPCError` `RpcUnavailable` (1027).
  - Jito path, bundle never confirmed: `UnknownError` `InternalError` (1000) →
    `TransactionError` `TransactionExpired` (1018).
  - Jito path, every Jito RPC failed: `UnknownError` (1000) → `RPCError` (1027).
  - Jito path, no RPC supports bundle methods: `UnknownError` (1000) → `RPCError`
    (1027).
  - Jito path, confirmed bundle whose signatures an RPC had not indexed yet:
    `TransactionError` `TransactionFailed` (1003) → success.
  - Jito path, confirmed bundle whose status omits `transactions`:
    `UnknownError` (1000) → success.
  - Either path, a signed transaction carrying no fee payer signature: raw
    `SolanaError` → `TransactionError` `TransactionUnprepared` (1002). Both wait
    tasks read the signature before they submit, so this throw now stays inside
    the `LiFiErrorCode` contract instead of reaching integrator error branching
    as an unclassified error.
  
  A confirmed Jito bundle no longer fails on missing per-signature data. A bundle
  is atomic, so a `confirmed` status means every transaction in it landed; a
  `null` or absent `getSignatureStatuses` result is indexing lag, not failure.
  The bundle-level `err` is now read as well.
  
  `txHash` and `txLink` are both recorded when the first RPC accepts the send,
  rather than only after confirmation. A swap that broadcast and then failed to
  confirm now reports its signature, so it can be looked up on chain. Neither is
  written at signing time: a signed-but-unsent signature resolves to `null` on
  every explorer, and simulation, a send failure, or a bundle route with no
  Jito-capable RPC all sit between signing and the first broadcast. Signing does
  clear both fields, so a route resumed from storage no longer reports the previous
  run's signature - including when decoding the signed transaction fails, since
  the clearing write now precedes the decode. A throwing `updateRouteHook` no
  longer fails the step from the broadcast callback, and no longer changes which
  error a failed confirmation reports. The action writes that follow a verdict
  are not guarded: a hook that throws there still fails the step, as before.
  
  Jito capability is probed once per endpoint and cached, rather than re-probed
  before every bundle submission, and concurrent submissions now share one probe
  per URL instead of each firing their own. Each cached answer carries its own
  retry window. An endpoint that names the method unknown over JSON-RPC is
  believed permanently; a bare HTTP 401 or 403 is not, because it never reached
  the JSON-RPC layer and cannot distinguish a plan restriction from a provider
  mid-deploy or an allowlist entry still propagating. Those retry after 15
  minutes, so one transient refusal no longer removes a working endpoint for the
  lifetime of the process.
  
  For integrators: routes the backend builds as Jito bundles need a Jito-capable
  Solana RPC. The default set has none, and for `ChainId.SOL` URLs supplied via
  `rpcUrls` replace the defaults rather than merging. Without one, such a route
  fails before submission with `RpcUnavailable` (1027).

### Patch Changes

- [#448](https://github.com/lifinance/sdk/pull/448) [`1ab67e5`](https://github.com/lifinance/sdk/commit/1ab67e5b5d89446a9c08530c6d9c296179e1a359) Thanks [@chybisov](https://github.com/chybisov)! - Fix `KeypairWalletAdapter`, which could not sign any real transaction.
  
  `assertIsTransactionWithBlockhashLifetime` tested for a `lifetimeConstraint`
  property that no `@solana/kit` decoder reconstructs, so every transaction was
  rejected with `Transaction does not have a blockhash lifetime`. Signing never
  needed it — the blockhash travels inside `messageBytes`.
  
  The result then re-encoded the pre-signing object, discarding the signature,
  because `partiallySignTransaction` returns a new transaction rather than
  mutating its argument.
  
  The adapter is test-only, so no production integration is affected.
  
  Also removes the unused `isJitoRpc` helper, superseded by `probeJitoRpc`.
- Updated dependencies [[`1ab67e5`](https://github.com/lifinance/sdk/commit/1ab67e5b5d89446a9c08530c6d9c296179e1a359)]:
  - @lifi/sdk@4.5.0

## 4.0.7

### Patch Changes

- [#446](https://github.com/lifinance/sdk/pull/446) [`633eede`](https://github.com/lifinance/sdk/commit/633eededca5450ab1cdc89a871cc5f2d6038588b) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.55.17 (ethereum), @solana/kit to 7.1.0 (solana), and @mysten/sui to 2.26.1 (sui).

## 4.0.6

### Patch Changes

- Updated dependencies [[`fd1e9b5`](https://github.com/lifinance/sdk/commit/fd1e9b5ff481b35683d7b8557011c9c726446cdd)]:
  - @lifi/sdk@4.4.0

## 4.0.5

### Patch Changes

- [#409](https://github.com/lifinance/sdk/pull/409) [`f6f8865`](https://github.com/lifinance/sdk/commit/f6f88653ead19f0f2279d7ad9af6851892211912) Thanks [@chybisov](https://github.com/chybisov)! - Fix Solana Jito bundle execution (EMB-462). The executor now routes by the shape of the backend's `transactionRequest.data` — an array is submitted via `sendBundle`, a string via `sendTransaction` — instead of inferring it from the signed-transaction count. The Jito-capable RPC probe now uses `getBundleStatuses` instead of `getTipAccounts`, so providers such as Helius (which support `sendBundle`/`getBundleStatuses` but not `getTipAccounts`) are correctly detected and bundles submit successfully.

- Updated dependencies [[`d8b7adb`](https://github.com/lifinance/sdk/commit/d8b7adb6f797734f25d8c7d458121752a2567998), [`08b54da`](https://github.com/lifinance/sdk/commit/08b54dadebef063bc20af06630f0e43ec5850dca)]:
  - @lifi/sdk@4.3.0

## 4.0.4

### Patch Changes

- Updated dependencies [[`0990a5d`](https://github.com/lifinance/sdk/commit/0990a5d2dcb148c113e41aeeab38eb1bcc5c684e)]:
  - @lifi/sdk@4.2.0

## 4.0.3

### Patch Changes

- [#422](https://github.com/lifinance/sdk/pull/422) [`e7f2f97`](https://github.com/lifinance/sdk/commit/e7f2f975031cd43f3e39c03dd6bb16b661d4bf0b) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.54.6 and @solana/kit to 7.0.0.

## 4.0.2

### Patch Changes

- Updated dependencies [[`e8c8b69`](https://github.com/lifinance/sdk/commit/e8c8b6999ba8ffc127d47ba4a648d0a2792a4870), [`82b6c17`](https://github.com/lifinance/sdk/commit/82b6c17ceadfe3968e27e2c7bb3b8a1a0ded1840), [`2ced1e4`](https://github.com/lifinance/sdk/commit/2ced1e4881923ac14e110b3009150a5bd4f9d318), [`6e1b100`](https://github.com/lifinance/sdk/commit/6e1b1009700561571d0dca864f539129951c162b)]:
  - @lifi/sdk@4.1.0

## 4.0.1

### Patch Changes

- [#402](https://github.com/lifinance/sdk/pull/402) [`bf3d047`](https://github.com/lifinance/sdk/commit/bf3d047ebdc9a8b3a5a6362f65d25aa1eb652ffa) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: @lifi/types to 17.85.0, viem to 2.52.2, @solana/kit to 6.10.0 (with @solana/wallet-standard-features and @wallet-standard/base), @mysten/sui to 2.19.0, and @tronweb3/tronwallet-abstract-adapter to 1.2.0.

- Updated dependencies [[`bf3d047`](https://github.com/lifinance/sdk/commit/bf3d047ebdc9a8b3a5a6362f65d25aa1eb652ffa)]:
  - @lifi/sdk@4.0.1

## 4.0.0

### Patch Changes

- [#387](https://github.com/lifinance/sdk/pull/387) [`12ee1f1`](https://github.com/lifinance/sdk/commit/12ee1f1bf7e79b67842d4d8ca606a80fe0913653) Thanks [@chybisov](https://github.com/chybisov)! - Preserve Solana RPC error details on failed transactions. The structured `err` payload (and `logs`, for simulation failures) from a failed simulation or confirmation is now attached to the thrown `TransactionError`'s `cause` as a new `SolanaTransactionDetailsError`, so consumers can inspect the original error and logs directly without re-simulating. `SolanaTransactionDetailsError` is exported from the package root.

- Updated dependencies []:
  - @lifi/sdk@4.0.0

## 4.0.0-beta.12

### Patch Changes

- [#387](https://github.com/lifinance/sdk/pull/387) [`12ee1f1`](https://github.com/lifinance/sdk/commit/12ee1f1bf7e79b67842d4d8ca606a80fe0913653) Thanks [@chybisov](https://github.com/chybisov)! - Preserve Solana RPC error details on failed transactions. The structured `err` payload (and `logs`, for simulation failures) from a failed simulation or confirmation is now attached to the thrown `TransactionError`'s `cause` as a new `SolanaTransactionDetailsError`, so consumers can inspect the original error and logs directly without re-simulating. `SolanaTransactionDetailsError` is exported from the package root.
