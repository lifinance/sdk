# @lifi/sdk-provider-stellar

## 4.3.16

### Patch Changes

- Updated dependencies [[`d4f8e76`](https://github.com/lifinance/sdk/commit/d4f8e76cb32202a630f9bbc37fce256d80a7aad3), [`6c7e372`](https://github.com/lifinance/sdk/commit/6c7e372abb091992cc2dae5b0e84ff8c689312fc), [`6c7e372`](https://github.com/lifinance/sdk/commit/6c7e372abb091992cc2dae5b0e84ff8c689312fc), [`e8964f3`](https://github.com/lifinance/sdk/commit/e8964f3db2b38da914912829e0fac0afc14938b2), [`5535e95`](https://github.com/lifinance/sdk/commit/5535e9576da3a1ae2748a3b3ee83b73a459df3b6)]:
  - @lifi/sdk@4.18.0

## 4.3.15

### Patch Changes

- Updated dependencies [[`e989617`](https://github.com/lifinance/sdk/commit/e989617b8caaf28bbb654ded981d40e5b5bbd306)]:
  - @lifi/sdk@4.17.0

## 4.3.14

### Patch Changes

- Updated dependencies [[`6949966`](https://github.com/lifinance/sdk/commit/694996649d908a73f093c0111f8aef5897653515), [`d83edff`](https://github.com/lifinance/sdk/commit/d83edff0fedb9632ebdc2d7b2b84911a51592e75), [`4bcfa9f`](https://github.com/lifinance/sdk/commit/4bcfa9f67e262be37df76251b5958ee75b27a6b6)]:
  - @lifi/sdk@4.16.0

## 4.3.13

### Patch Changes

- Updated dependencies [[`375a34e`](https://github.com/lifinance/sdk/commit/375a34e5ec5f3dcd5c945163abe7aa8ffe92bb8e), [`0466aa7`](https://github.com/lifinance/sdk/commit/0466aa7cfb06bfa7b49db7e475f4301f780799a9), [`4612bf0`](https://github.com/lifinance/sdk/commit/4612bf0fb2f1ffbced490f5d7b66cc3f9ade05a0), [`4b635af`](https://github.com/lifinance/sdk/commit/4b635afd726d4cab53cf1119f01787b597a1c0b0)]:
  - @lifi/sdk@4.15.0

## 4.3.12

### Patch Changes

- Updated dependencies [[`09fa8a3`](https://github.com/lifinance/sdk/commit/09fa8a35f30fe67f136cd6d6c7bd32c23f1b8c1f)]:
  - @lifi/sdk@4.14.0

## 4.3.11

### Patch Changes

- [#539](https://github.com/lifinance/sdk/pull/539) [`b80e5f4`](https://github.com/lifinance/sdk/commit/b80e5f49941190812935644c55d5c9c075bac354) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: @lifi/types to 18.16.0, bitcoinjs-lib to 7.0.5, viem to 2.57.17, @solana/kit to 8.6.0, @stellar/stellar-sdk to 17.4.0, @mysten/sui to 2.39.1.
- Updated dependencies [[`aa5d2ff`](https://github.com/lifinance/sdk/commit/aa5d2ffe2acccc7c7e17eac09562f491eb9cc0ac), [`b80e5f4`](https://github.com/lifinance/sdk/commit/b80e5f49941190812935644c55d5c9c075bac354), [`3129a50`](https://github.com/lifinance/sdk/commit/3129a50fadf41317592b2403c42f2816540cb045)]:
  - @lifi/sdk@4.13.0

## 4.3.10

### Patch Changes

- Updated dependencies [[`07cc186`](https://github.com/lifinance/sdk/commit/07cc1869a6966980ce2226036f8b441ce68f0a36)]:
  - @lifi/sdk@4.12.1

## 4.3.9

### Patch Changes

- Updated dependencies [[`5dc9cc5`](https://github.com/lifinance/sdk/commit/5dc9cc5f52b0308962b822cfacd766dbf27bab3c)]:
  - @lifi/sdk@4.12.0

## 4.3.8

### Patch Changes

- [#510](https://github.com/lifinance/sdk/pull/510) [`bb964c0`](https://github.com/lifinance/sdk/commit/bb964c03d8ea1770303ab1bba803373a80e6388f) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.57.3, @stellar/stellar-sdk to 17.2.1,
  @mysten/sui to 2.35.0, @lifi/types to 18.13.0 and @bigmi/core to 0.9.3.

- [#507](https://github.com/lifinance/sdk/pull/507) [`14f4ecc`](https://github.com/lifinance/sdk/commit/14f4ecc2714799449d57b61ff06b040df505184e) Thanks [@chybisov](https://github.com/chybisov)! - Mark a FAILED result, and a rejected submission that the network confirms it never applied, as final so "Try again" signs a new transaction; any other failure after signing is re-checked instead. The check that the network never applied a rejected submission gives each RPC 10 seconds to answer; a node that does not answer in time gives no information, as a failed request does, so a hung node cannot hold this check. The sign task refuses to sign while the step has an open transaction. It checks the action again after the wallet returns: if a stopped run's transaction merged into it while the prompt was open, the step fails with `TransactionConflict` and the new signature is neither stored nor submitted.
- Updated dependencies [[`bb964c0`](https://github.com/lifinance/sdk/commit/bb964c03d8ea1770303ab1bba803373a80e6388f), [`48af3ae`](https://github.com/lifinance/sdk/commit/48af3aeb250299ef9d2ff9eb79a38a6b8f52d409), [`14f4ecc`](https://github.com/lifinance/sdk/commit/14f4ecc2714799449d57b61ff06b040df505184e)]:
  - @lifi/sdk@4.11.0

## 4.3.7

### Patch Changes

- [#505](https://github.com/lifinance/sdk/pull/505) [`56f9913`](https://github.com/lifinance/sdk/commit/56f9913ccbc0508c94122baf3b7bbbcaa867d95b) Thanks [@chybisov](https://github.com/chybisov)! - Pick the first pipeline task by class reference instead of by class name. In builds that mangle class names, a step could start or resume at the wrong task — for example, an unneeded `approve()` before a native-token swap.

## 4.3.6

### Patch Changes

- [#500](https://github.com/lifinance/sdk/pull/500) [`6ffd1be`](https://github.com/lifinance/sdk/commit/6ffd1be6f6c2bd2b7f00cde9bcc72dfee56afe3d) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.57.1, @solana/kit to 8.4.0, @stellar/stellar-sdk to
  17.2.0 and @mysten/sui to 2.33.2.

## 4.3.5

### Patch Changes

- Updated dependencies [[`dcbbdcc`](https://github.com/lifinance/sdk/commit/dcbbdccc2684c4549cbfe06444698f11347206af), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80)]:
  - @lifi/sdk@4.10.0

## 4.3.4

### Patch Changes

- Updated dependencies [[`a65b003`](https://github.com/lifinance/sdk/commit/a65b00391698c3e8c2a1cd826bb0969c6977ecb6), [`9e815bd`](https://github.com/lifinance/sdk/commit/9e815bdd0d818b7e0866c78bdf48065185b64210), [`145f2b4`](https://github.com/lifinance/sdk/commit/145f2b49dbbc55776e0b0fe34b0b890f3e5be199)]:
  - @lifi/sdk@4.9.0

## 4.3.3

### Patch Changes

- Updated dependencies [[`1a7c966`](https://github.com/lifinance/sdk/commit/1a7c96646e7a5696443b5a88485bdfb33b51682d), [`b17e93e`](https://github.com/lifinance/sdk/commit/b17e93ebc3303e34913d41dba4b71a99897138b6)]:
  - @lifi/sdk@4.8.2

## 4.3.2

### Patch Changes

- Updated dependencies [[`621d410`](https://github.com/lifinance/sdk/commit/621d410db320188677df50f5ec5bf4a1c65bf818)]:
  - @lifi/sdk@4.8.1

## 4.3.1

### Patch Changes

- [#484](https://github.com/lifinance/sdk/pull/484) [`13c19c4`](https://github.com/lifinance/sdk/commit/13c19c4441341683b9dbaa8943e950b8f7571304) Thanks [@chybisov](https://github.com/chybisov)! - Refresh runtime dependencies: `@lifi/types` to `^18.10.0`, `viem` to `^2.56.8`,
  `@mysten/sui` to `^2.31.3`, `@solana/kit` to `^8.3.0`,
  `@solana/wallet-standard-features` to `^1.5.0`, `@stellar/stellar-sdk` to `^17.1.0`,
  `@bigmi/core` to `^0.9.2` and `tronweb` to `^6.5.1`.
- Updated dependencies [[`13c19c4`](https://github.com/lifinance/sdk/commit/13c19c4441341683b9dbaa8943e950b8f7571304), [`252a06d`](https://github.com/lifinance/sdk/commit/252a06de1db75fad3d8501e05cc128b0a4c9d914), [`252a06d`](https://github.com/lifinance/sdk/commit/252a06de1db75fad3d8501e05cc128b0a4c9d914)]:
  - @lifi/sdk@4.8.0

## 4.3.0

### Minor Changes

- [#471](https://github.com/lifinance/sdk/pull/471) [`a57b439`](https://github.com/lifinance/sdk/commit/a57b4391b52d9bc535577dcbfad1523ab4d2e32f) Thanks [@chybisov](https://github.com/chybisov)! - Add optional `SDKProvider.isTokenAddress`, so callers can validate a token identifier without knowing how each ecosystem shapes one: `C…` contract ids on Stellar, `0x…::module::TYPE` coin types on Sui, an address in any letter case on Ethereum, and the wallet format on Solana and Tron. `BitcoinProvider` omits the method, because the token list names its native coin `bitcoin` rather than giving it an address. A missing method means the ecosystem has no token address format, so a caller must not fall back to `isAddress`.

### Patch Changes

- Updated dependencies [[`d7d8abb`](https://github.com/lifinance/sdk/commit/d7d8abb776aa943aafda62d17926b8575f770478), [`a57b439`](https://github.com/lifinance/sdk/commit/a57b4391b52d9bc535577dcbfad1523ab4d2e32f)]:
  - @lifi/sdk@4.7.0

## 4.2.4

### Patch Changes

- [#462](https://github.com/lifinance/sdk/pull/462) [`83a179b`](https://github.com/lifinance/sdk/commit/83a179b2d25d84a38e8ff9972f46508dd0a970c3) Thanks [@thesems](https://github.com/thesems)! - Bid the live Soroban inclusion fee for the approval transaction instead of the network minimum, so it doesn't expire unincluded on a congested ledger.

## 4.2.3

### Patch Changes

- [#457](https://github.com/lifinance/sdk/pull/457) [`71b03eb`](https://github.com/lifinance/sdk/commit/71b03eb93d8d9af42759e05a359260f5ffd1e87f) Thanks [@chybisov](https://github.com/chybisov)! - Bump `@stellar/stellar-sdk` from 16.2.0 to 17.0.1.
  
  v17 rebuilds the XDR namespace as a class based API and switches every byte
  returning API from `Buffer` to `Uint8Array`. The public API of this package is
  unchanged.
  
  `deriveTransactionHash` called `.toString('hex')` on the result of
  `transaction.hash()`. That is a `Uint8Array` now, whose `toString` ignores the
  argument and returns comma separated decimals, so the digest is built from the
  bytes instead. The helper still returns the same 64 character lowercase hex
  string, which `StellarSignAndExecuteTask.unit.spec.ts` asserts against an
  independently computed digest.
  
  `submitStellarTransaction` and `waitForStellarTransaction` read the failure
  reason through `result().switch().name`. The generated XDR classes expose
  `result` as a readonly field with a `type` discriminant, so both read
  `result.type`. The variant names are unchanged, and a new test pins the failure
  variant into the error message.
  
  `toXDR` and `TransactionBuilder.fromXDR` are both deprecated in v17 in favour of
  `toXdr` and `fromXdr`, and both remain as aliases. All seven call sites moved to
  the new names.
  
  Two behaviour notes that need no code change here. v17 raises its Node floor to
  22.12.0, and CI runs Node 26. v17 also sends `useUpgradedAuth: true` on every
  simulation rather than omitting the key, which turns on CAP-71 address
  credentials. The two read paths simulate methods that need no authorization, and
  the approve path authorizes with the transaction source account, so a live
  mainnet simulation records `sorobanCredentialsSourceAccount` and the flag has no
  effect. Mainnet is on protocol 27, which activates CAP-71 in any case.
- Updated dependencies [[`954bc4b`](https://github.com/lifinance/sdk/commit/954bc4bda013b470102041810daf95cb4f9181a1)]:
  - @lifi/sdk@4.6.1

## 4.2.2

### Patch Changes

- Updated dependencies [[`b5ace9d`](https://github.com/lifinance/sdk/commit/b5ace9d9a2a0267ae4231b42035b55a0e1def72e)]:
  - @lifi/sdk@4.6.0

## 4.2.1

### Patch Changes

- Updated dependencies [[`1ab67e5`](https://github.com/lifinance/sdk/commit/1ab67e5b5d89446a9c08530c6d9c296179e1a359)]:
  - @lifi/sdk@4.5.0

## 4.2.0

### Minor Changes

- [`fd1e9b5`](https://github.com/lifinance/sdk/commit/fd1e9b5ff481b35683d7b8557011c9c726446cdd) Thanks [@chybisov](https://github.com/chybisov)! - Add Stellar (STL) ecosystem support. Introduces the `@lifi/sdk-provider-stellar` package — address validation, Federation resolution, SAC-based balance reads, and route execution via `StellarStepExecutor` — and registers `ChainType.STL` in the SDK client's chain fetching so Stellar chains and RPC URLs load.
  
  Execution signs the backend-generated Soroban envelope with the connected wallet, submits it over Stellar RPC, waits for on-chain confirmation, then tracks the transfer through the LI.FI status API. Because a Stellar envelope embeds the sender's account sequence number and a short-lived set of timebounds, the provider always requests a freshly built transaction immediately before signing rather than reusing the one attached to the quote. SAC allowances are granted first when a step requires one, and the approval is confirmed on-chain before the route transaction is requested.
  
  `PrepareTransactionTask` gains a `shouldRefetchTransaction` hook. It defaults to the previous behaviour — fetch only when the step carries no transaction request — and the Stellar task overrides it, because a Stellar envelope embeds the sender's sequence number and cannot be reused.
  
  `StellarProviderOptions.horizonUrl` is gone — nothing read it — and `StellarWallet.signAuthEntry` is now optional, because the router routes use source-account auth and the SDK never calls it. The provider also exports `DEFAULT_NETWORK_PASSPHRASE`, and refuses to sign when the connected wallet's network disagrees with the configured one.

### Patch Changes

- Updated dependencies [[`fd1e9b5`](https://github.com/lifinance/sdk/commit/fd1e9b5ff481b35683d7b8557011c9c726446cdd)]:
  - @lifi/sdk@4.4.0
