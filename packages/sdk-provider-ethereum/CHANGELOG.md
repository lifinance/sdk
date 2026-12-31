# @lifi/sdk-provider-ethereum

## 4.6.2

### Patch Changes

- [#601](https://github.com/lifinance/sdk/pull/601) [`d4f8e76`](https://github.com/lifinance/sdk/commit/d4f8e76cb32202a630f9bbc37fce256d80a7aad3) Thanks [@mmioana](https://github.com/mmioana)! - A route sent as one `wallet_sendCalls` now checks the balance for the whole bundle first, and stops with "The balance is too low." before any wallet request. `@lifi/sdk` exports `checkTokenRequirements` for this check.

- [#599](https://github.com/lifinance/sdk/pull/599) [`dfe78d9`](https://github.com/lifinance/sdk/commit/dfe78d9ec875825b60b1ba6877dba18e01f5254b) Thanks [@Kayanski](https://github.com/Kayanski)! - When a transaction reverts on chain because the price moved beyond the slippage tolerance (for example `Too little received`, `MinimalOutputBalanceViolation`, `V3TooLittleReceived`) or because the quote or signature expired (for example `SignatureExpired`, `ERC20Permit: expired deadline`, `TransactionDeadlinePassed`), the step now fails with `SlippageError` or `TransactionExpired` and a clear message, not the generic "Transaction was reverted.". The reason is read from the Tenderly details the SDK already fetches for a reverted transaction, including reasons nested in the route; other reverts are unchanged.

- [#595](https://github.com/lifinance/sdk/pull/595) [`56daafb`](https://github.com/lifinance/sdk/commit/56daafb9d97d559aa4f79d9edb3cc368a850ad62) Thanks [@oktapodia](https://github.com/oktapodia)! - Read `permitNonces(owner)` for native permits when the token exposes it, so a second permit still signs the nonce the token checks.
- Updated dependencies [[`d4f8e76`](https://github.com/lifinance/sdk/commit/d4f8e76cb32202a630f9bbc37fce256d80a7aad3), [`6c7e372`](https://github.com/lifinance/sdk/commit/6c7e372abb091992cc2dae5b0e84ff8c689312fc), [`6c7e372`](https://github.com/lifinance/sdk/commit/6c7e372abb091992cc2dae5b0e84ff8c689312fc), [`e8964f3`](https://github.com/lifinance/sdk/commit/e8964f3db2b38da914912829e0fac0afc14938b2), [`5535e95`](https://github.com/lifinance/sdk/commit/5535e9576da3a1ae2748a3b3ee83b73a459df3b6)]:
  - @lifi/sdk@4.18.0

## 4.6.1

### Patch Changes

- [#592](https://github.com/lifinance/sdk/pull/592) [`5c3823b`](https://github.com/lifinance/sdk/commit/5c3823be2ad349f27dc52d501e05dab63f835a2f) Thanks [@mmioana](https://github.com/mmioana)! - When the wallet refuses a send because it is on another chain (for example "Chain ID must match the dApp selected network" from MetaMask Connect, or viem's `ChainMismatchError`), the step now fails with `ChainSwitchError` and a clear message, not `UnknownError`.

## 4.6.0

### Minor Changes

- [#590](https://github.com/lifinance/sdk/pull/590) [`e989617`](https://github.com/lifinance/sdk/commit/e989617b8caaf28bbb654ded981d40e5b5bbd306) Thanks [@mmioana](https://github.com/mmioana)! - Add a `walletPaysGas` provider option (a boolean or a per-step function). Set it to `false` when a third-party paymaster pays gas, for example for an EIP-7702 delegated EOA, so the balance check skips gas costs.

### Patch Changes

- Updated dependencies [[`e989617`](https://github.com/lifinance/sdk/commit/e989617b8caaf28bbb654ded981d40e5b5bbd306)]:
  - @lifi/sdk@4.17.0

## 4.5.0

### Minor Changes

- [#585](https://github.com/lifinance/sdk/pull/585) [`d83edff`](https://github.com/lifinance/sdk/commit/d83edff0fedb9632ebdc2d7b2b84911a51592e75) Thanks [@mmioana](https://github.com/mmioana)! - Send the remaining steps of a same-chain route in one EIP-5792 `wallet_sendCalls` when the wallet supports atomic batching and every step carries its own transaction. Providers can opt in through the new optional `SDKProvider.tryExecuteBatchedSteps`.

### Patch Changes

- Updated dependencies [[`6949966`](https://github.com/lifinance/sdk/commit/694996649d908a73f093c0111f8aef5897653515), [`d83edff`](https://github.com/lifinance/sdk/commit/d83edff0fedb9632ebdc2d7b2b84911a51592e75), [`4bcfa9f`](https://github.com/lifinance/sdk/commit/4bcfa9f67e262be37df76251b5958ee75b27a6b6)]:
  - @lifi/sdk@4.16.0

## 4.4.0

### Minor Changes

- [#560](https://github.com/lifinance/sdk/pull/560) [`0466aa7`](https://github.com/lifinance/sdk/commit/0466aa7cfb06bfa7b49db7e475f4301f780799a9) Thanks [@Kayanski](https://github.com/Kayanski)! - Honor an optional `estimate.approvalAmount` from the API: outside the Permit2 flow, it sets both the allowance a step requires on `approvalAddress` and the amount approved. Steps without it keep using `fromAmount`.
  
  `@lifi/sdk` now depends on `@lifi/types` ^20.5.0, which adds `Estimate.approvalAmount`. Note for apps that use the re-exported types: since `@lifi/types` 20.0.0, `SmartDepositsStatus` may carry neither a `deposit` nor a `refund` block.

### Patch Changes

- [#579](https://github.com/lifinance/sdk/pull/579) [`a64609c`](https://github.com/lifinance/sdk/commit/a64609c0c24ac488b5120b60458f9a8b208811fc) Thanks [@philippzentner](https://github.com/philippzentner)! - Support versionless EIP-712 domains (`EIP712Domain(string name,uint256 chainId,address verifyingContract)`) in native permit domain separator validation, and build native permit domains from the EIP-5267 fields bitmap. A domain from `eip712Domain()` without a name, a verifying contract, or a chainId or salt is rejected and the `DOMAIN_SEPARATOR` check is used instead.
- Updated dependencies [[`375a34e`](https://github.com/lifinance/sdk/commit/375a34e5ec5f3dcd5c945163abe7aa8ffe92bb8e), [`0466aa7`](https://github.com/lifinance/sdk/commit/0466aa7cfb06bfa7b49db7e475f4301f780799a9), [`4612bf0`](https://github.com/lifinance/sdk/commit/4612bf0fb2f1ffbced490f5d7b66cc3f9ade05a0), [`4b635af`](https://github.com/lifinance/sdk/commit/4b635afd726d4cab53cf1119f01787b597a1c0b0)]:
  - @lifi/sdk@4.15.0

## 4.3.2

### Patch Changes

- [#565](https://github.com/lifinance/sdk/pull/565) [`dfc5b88`](https://github.com/lifinance/sdk/commit/dfc5b88230a254f9816138b77ea49549809ff6e5) Thanks [@chybisov](https://github.com/chybisov)! - Update `viem` to 2.58.8.
- Updated dependencies [[`09fa8a3`](https://github.com/lifinance/sdk/commit/09fa8a35f30fe67f136cd6d6c7bd32c23f1b8c1f)]:
  - @lifi/sdk@4.14.0

## 4.3.1

### Patch Changes

- [#557](https://github.com/lifinance/sdk/pull/557) [`252373d`](https://github.com/lifinance/sdk/commit/252373dfad29ce3bbca179c12eee7e69a217df09) Thanks [@chybisov](https://github.com/chybisov)! - Update `@bigmi/core` to 0.9.5.
  Update `viem` to 2.58.0.

## 4.3.0

### Minor Changes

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

- [#545](https://github.com/lifinance/sdk/pull/545) [`37688cc`](https://github.com/lifinance/sdk/commit/37688cc732187f08f429062e506b67dee2a2a30a) Thanks [@chybisov](https://github.com/chybisov)! - Update `tronweb` to 6.5.2.
  Update `viem` to 2.57.19.

- [#553](https://github.com/lifinance/sdk/pull/553) [`aa5d2ff`](https://github.com/lifinance/sdk/commit/aa5d2ffe2acccc7c7e17eac09562f491eb9cc0ac) Thanks [@chybisov](https://github.com/chybisov)! - Update `@bigmi/core` to 0.9.4.
  Update `viem` to 2.57.20.

- [#539](https://github.com/lifinance/sdk/pull/539) [`b80e5f4`](https://github.com/lifinance/sdk/commit/b80e5f49941190812935644c55d5c9c075bac354) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: @lifi/types to 18.16.0, bitcoinjs-lib to 7.0.5, viem to 2.57.17, @solana/kit to 8.6.0, @stellar/stellar-sdk to 17.4.0, @mysten/sui to 2.39.1.

- [#540](https://github.com/lifinance/sdk/pull/540) [`b44c152`](https://github.com/lifinance/sdk/commit/b44c1525f301a7b2c3dfa6ae6d7d337f3ce3847e) Thanks [@chybisov](https://github.com/chybisov)! - When the wallet cannot switch to the step's chain, the step now fails with `ChainSwitchError`, not `UnknownError`. wagmi connectors throw viem's `SwitchChainError` for this, for example for "Unknown Network: eip155:130" or "wallet_switchEthereumChain::chainId 0xe708 not supported". `parseEthereumErrors` runs its existing checks first. So a rejected switch still gives `SignatureRejected`, and a switch error with the code -32000 or -32603 keeps the result that it had before. A raw EIP-1193 error with code 4001 now also gives `SignatureRejected`.

- [#540](https://github.com/lifinance/sdk/pull/540) [`b44c152`](https://github.com/lifinance/sdk/commit/b44c1525f301a7b2c3dfa6ae6d7d337f3ce3847e) Thanks [@chybisov](https://github.com/chybisov)! - When a read through the wallet fails, the SDK reads again through a public client. That client now uses the step's chain, not `walletClient.chain`, which can be old. For `setTokenAllowance` and `revokeTokenApproval`, it uses the token's chain. This covers the allowance, permit, gas estimate and priority fee reads.

- [#546](https://github.com/lifinance/sdk/pull/546) [`5d236b1`](https://github.com/lifinance/sdk/commit/5d236b1cee56231db6d220af8335d48957f23b9a) Thanks [@chybisov](https://github.com/chybisov)! - Some wallets answer `eth_sendTransaction` with `null`, a value that is not hex, or a value shorter than a transaction hash. The approval, approval reset, swap and bridge steps now throw a `TransactionError` with `TransactionFailed` for this answer.

- [#547](https://github.com/lifinance/sdk/pull/547) [`784c1d5`](https://github.com/lifinance/sdk/commit/784c1d5d4a16be7ab97aca75d2b23fa06bc5a540) Thanks [@chybisov](https://github.com/chybisov)! - Read the wallet capabilities (EIP-5792) one time in each run of a step. Before, prepare read them again, and a late or failed read could move the step between `batched` and `standard` after its approval. Then the step failed with `TransactionUnprepared`, or it sent the swap without the correct approval. Now a step whose first read is late or fails stays in `standard`.

- [#546](https://github.com/lifinance/sdk/pull/546) [`5d236b1`](https://github.com/lifinance/sdk/commit/5d236b1cee56231db6d220af8335d48957f23b9a) Thanks [@chybisov](https://github.com/chybisov)! - The approval and approval reset steps now wait for the receipt of the transaction that the Safe executes, not of the Safe signature. Before, the steps did not check the receipt of a queued Safe approval.

- [#540](https://github.com/lifinance/sdk/pull/540) [`b44c152`](https://github.com/lifinance/sdk/commit/b44c1525f301a7b2c3dfa6ae6d7d337f3ce3847e) Thanks [@chybisov](https://github.com/chybisov)! - A batched send (`wallet_sendCalls`) and an approval or allowance reset now name the step's chain. Before, viem took the chain from `client.chain`. A connector client (for example, from wagmi `getConnectorClient` with `assertChainId: false`) can keep an old chain while the wallet is already on the step's chain. The wallet then rejected the bundle ("Chain ID must match the dApp selected network"), or viem stopped the approval with `ChainMismatchError`. `setAllowance` takes an optional `chain` as its last parameter.

- [#540](https://github.com/lifinance/sdk/pull/540) [`b44c152`](https://github.com/lifinance/sdk/commit/b44c1525f301a7b2c3dfa6ae6d7d337f3ce3847e) Thanks [@chybisov](https://github.com/chybisov)! - All sends now use one rule for the chain. When `client.chain` is the step's chain, the send keeps it. Otherwise the send uses the step's chain from the LI.FI API. This covers the main transaction, batched calls, approvals and allowance resets.
  
  Before, the main transaction always used the API chain, which has no fee settings or serializers. So a local account lost the fee rules of its chain, for example the HyperEVM base fee multiplier. A matching `client.chain` now also keeps its custom fields and hooks, as viem does when no chain is given.
  
  `setTokenAllowance` and `revokeTokenApproval` now send on the token's chain. An old `walletClient.chain` no longer makes them fail with `ChainMismatchError`. If the wallet is really on another chain than the token, they now fail with `ChainMismatchError`. Before, they sent the approval on the wallet's chain. To find the token's chain, they read the chain list, which can load it from the API the first time.
- Updated dependencies [[`aa5d2ff`](https://github.com/lifinance/sdk/commit/aa5d2ffe2acccc7c7e17eac09562f491eb9cc0ac), [`b80e5f4`](https://github.com/lifinance/sdk/commit/b80e5f49941190812935644c55d5c9c075bac354), [`3129a50`](https://github.com/lifinance/sdk/commit/3129a50fadf41317592b2403c42f2816540cb045)]:
  - @lifi/sdk@4.13.0

## 4.2.12

### Patch Changes

- [#521](https://github.com/lifinance/sdk/pull/521) [`7d9a726`](https://github.com/lifinance/sdk/commit/7d9a726e565345e75852a87ec5b65656c49140d7) Thanks [@Kayanski](https://github.com/Kayanski)! - An ERC-20 step can now get its spender from `/stepTransaction`. Some providers, such as Relay, only know the spender once they build the executable transaction, so the routing-time step carries no `estimate.approvalAddress`. Before, such a step skipped the allowance tasks, and its transaction went out against a spender with no allowance and reverted.
  
  Now a new task runs after the transaction is prepared and before it is signed. When the step had no `approvalAddress` before prepare and the re-quote brings one, the task reads the allowance for it, and resets and sets it only if it falls short. In `batched`, the approval goes into the batch with the transaction.
  
  On a chain with Permit2, the approval goes to the Permit2 contract, as it would before prepare.
  
  A step that already had an `approvalAddress` before prepare behaves as before, even if the re-quote changes it. The task also does not run when the step skips approval.

## 4.2.11

### Patch Changes

- [#523](https://github.com/lifinance/sdk/pull/523) [`cdbc058`](https://github.com/lifinance/sdk/commit/cdbc0584d1750d9d765a85970a0cb87fbd0d6c01) Thanks [@chybisov](https://github.com/chybisov)! - Keep one wallet poll per call bundle with every viem version. Since viem 2.57.5 a wait for a call bundle shares its poll only when it passes the same `status` function. The SDK passed a new function on each call. Two waits for one bundle then polled the wallet twice, and the second wait could report a final `SignatureRejected` for a bundle that it did not start. Now all waits for one bundle pass the same function.

- [#525](https://github.com/lifinance/sdk/pull/525) [`abb0ab6`](https://github.com/lifinance/sdk/commit/abb0ab658007a7b4d73301d8fea3d89bbfe467cd) Thanks [@chybisov](https://github.com/chybisov)! - Raise the `viem` range to `^2.57.7`.

## 4.2.10

### Patch Changes

- [#519](https://github.com/lifinance/sdk/pull/519) [`950bdbd`](https://github.com/lifinance/sdk/commit/950bdbd6c0415b950f3f5cf896a100c67ad5902f) Thanks [@chybisov](https://github.com/chybisov)! - Bump the runtime dependency viem to 2.57.4.

## 4.2.9

### Patch Changes

- Updated dependencies [[`07cc186`](https://github.com/lifinance/sdk/commit/07cc1869a6966980ce2226036f8b441ce68f0a36)]:
  - @lifi/sdk@4.12.1

## 4.2.8

### Patch Changes

- [#514](https://github.com/lifinance/sdk/pull/514) [`5dc9cc5`](https://github.com/lifinance/sdk/commit/5dc9cc5f52b0308962b822cfacd766dbf27bab3c) Thanks [@chybisov](https://github.com/chybisov)! - After a user rejected a single-call EIP-5792 bundle in MetaMask, every "Try again" failed with "This bundle id is unknown". The wallet showed no new prompt. MetaMask returns the bundle id before the user approves the bundle. When the user rejects the bundle, MetaMask removes it.
  
  Now the SDK uses a new rule for a bundle with one call. If the wallet reports the bundle and then has no record of it in the same wait, the SDK treats the bundle as never sent. The step fails with a final `SignatureRejected`. The action keeps the bundle id with `txFinal: true`, so the action is closed, and "Try again" signs a new bundle. The SDK uses this rule only for 10 minutes after signing. Some wallets get the bundle status from a remote service, and that service can forget an old bundle.
  
  This rule applies only to a bundle with one call. MetaMask returns the id of a bundle with two or more calls only after it sent the bundle. The action stores the number of calls in `callCount`, so the rule also works after a page reload. A bundle that the SDK stored before this release has no `callCount`, and the rule does not apply to it.
  
  One limit stays for a bundle with one call. If the wallet sends it and then loses its record of it within 10 minutes of signing, "Try again" can sign a second bundle. Examples are "Delete activity and nonce data" or "Reset account" in MetaMask, or a remote status service that forgets the bundle.
  
  When the wallet has no record of the bundle at its first answer, the step fails with the new code `LiFiErrorCode.CallBundleNotFound`. A page reload after the reject is an example. The step also fails with this code when the rule does not apply. An example is a wallet that loses the bundle 10 minutes or more after signing. The SDK cannot know if the wallet sent this bundle. Thus the action keeps the bundle id, and "Try again" waits for the bundle again and does not sign. A route that is stuck after a reject on `@lifi/sdk` 4.11.0 fails with `CallBundleNotFound` on its next "Try again".
  
  If an "unknown bundle id" error (5730) reaches the error parser from another call, the step also fails with `CallBundleNotFound`, not with `SignatureRejected`.
- Updated dependencies [[`5dc9cc5`](https://github.com/lifinance/sdk/commit/5dc9cc5f52b0308962b822cfacd766dbf27bab3c)]:
  - @lifi/sdk@4.12.0

## 4.2.7

### Patch Changes

- [#510](https://github.com/lifinance/sdk/pull/510) [`bb964c0`](https://github.com/lifinance/sdk/commit/bb964c03d8ea1770303ab1bba803373a80e6388f) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.57.3, @stellar/stellar-sdk to 17.2.1,
  @mysten/sui to 2.35.0, @lifi/types to 18.13.0 and @bigmi/core to 0.9.3.

- [#509](https://github.com/lifinance/sdk/pull/509) [`34ecf9c`](https://github.com/lifinance/sdk/commit/34ecf9c4dcfa54cb2e60cacc931257fdc700c682) Thanks [@chybisov](https://github.com/chybisov)! - Concurrent first calls for a chain now share one public client instead of each building one. With `fallbackTransportConfig.rank` set, each extra client also ran its own transport ranking loop that never stopped.

- [#503](https://github.com/lifinance/sdk/pull/503) [`c7f1d3b`](https://github.com/lifinance/sdk/commit/c7f1d3b9fdf88f75a0dcbe49f0cc1de139368a02) Thanks [@chybisov](https://github.com/chybisov)! - Send the token approval when a step only turns out to be relayed at `/stepTransaction`. With an EIP-5792 wallet, a step that carries no typed data and no `executionType: 'message'` at routes time looks batchable, so the allowance tasks prepared the approval for a batch. When `/stepTransaction` then answered with typed data only, the relayer path ran: a queued approve was dropped without an error while `SET_ALLOWANCE` read `DONE`, and an allowance already found sufficient for the batch spender could be the wrong one for the relayed lane, which pulls through Permit2. Prepare now checks whether the work done for the batch still holds in the strategy the re-quote establishes, against the spender the allowance check recorded. If it does not, the step replays once in that strategy, before anything reaches the wallet, and the allowance tasks derive the spender again and send the approve as its own transaction. If the replay's re-quote changes the strategy again, the step fails with `TransactionUnprepared`, and a wallet that declines the EIP-7702 upgrade during a replay fails the step instead of asking for a second retry.

- [#507](https://github.com/lifinance/sdk/pull/507) [`14f4ecc`](https://github.com/lifinance/sdk/commit/14f4ecc2714799449d57b61ff06b040df505184e) Thanks [@chybisov](https://github.com/chybisov)! - Mark reverted, cancelled, replaced and relayed-failed transactions as final so "Try again" signs a new transaction, while any other failure after broadcast is re-checked instead. The sign task refuses to sign while the step has an open transaction. The relayed sign task checks the action again after the wallet returns: if a stopped run's transaction merged into it while the prompt was open, the step fails with `TransactionConflict` and the new signature is not relayed. The wait for a relayed transaction now ends after 24 hours (before, a task that stayed PENDING was polled every 5 seconds forever) and at once after `stopRouteExecution`; neither end is a final outcome, so the action keeps its task id and "Try again" waits for the same task instead of signing again. After `stopRouteExecution`, the wait ends without a write to the route, and the run's `executeRoute` promise resolves with the route, as for the `/status` wait. A resume waits on the lane that sent the open transaction, as stored in the action's `txType`, so a relayed step without a `transactionRequest` waits for its relayer task again, not for a transaction receipt or a wallet call bundle. A Safe wallet is not covered: the hash is stored only after the Safe transaction executes, so a resume during that wait, or after its 24-hour timeout, still creates a second proposal (unchanged).
- Updated dependencies [[`bb964c0`](https://github.com/lifinance/sdk/commit/bb964c03d8ea1770303ab1bba803373a80e6388f), [`48af3ae`](https://github.com/lifinance/sdk/commit/48af3aeb250299ef9d2ff9eb79a38a6b8f52d409), [`14f4ecc`](https://github.com/lifinance/sdk/commit/14f4ecc2714799449d57b61ff06b040df505184e)]:
  - @lifi/sdk@4.11.0

## 4.2.6

### Patch Changes

- [#505](https://github.com/lifinance/sdk/pull/505) [`56f9913`](https://github.com/lifinance/sdk/commit/56f9913ccbc0508c94122baf3b7bbbcaa867d95b) Thanks [@chybisov](https://github.com/chybisov)! - Pick the first pipeline task by class reference instead of by class name. In builds that mangle class names, a step could start or resume at the wrong task — for example, an unneeded `approve()` before a native-token swap.

## 4.2.5

### Patch Changes

- [#500](https://github.com/lifinance/sdk/pull/500) [`6ffd1be`](https://github.com/lifinance/sdk/commit/6ffd1be6f6c2bd2b7f00cde9bcc72dfee56afe3d) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.57.1, @solana/kit to 8.4.0, @stellar/stellar-sdk to
  17.2.0 and @mysten/sui to 2.33.2.

## 4.2.4

### Patch Changes

- [#499](https://github.com/lifinance/sdk/pull/499) [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80) Thanks [@chybisov](https://github.com/chybisov)! - `isZeroAddress` ignores case, so it also matches the checksummed `0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE`.
- Updated dependencies [[`dcbbdcc`](https://github.com/lifinance/sdk/commit/dcbbdccc2684c4549cbfe06444698f11347206af), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80), [`2d60ab4`](https://github.com/lifinance/sdk/commit/2d60ab43af2ecd1c17a3bbb126de408952a46d80)]:
  - @lifi/sdk@4.10.0

## 4.2.3

### Patch Changes

- Updated dependencies [[`a65b003`](https://github.com/lifinance/sdk/commit/a65b00391698c3e8c2a1cd826bb0969c6977ecb6), [`9e815bd`](https://github.com/lifinance/sdk/commit/9e815bdd0d818b7e0866c78bdf48065185b64210), [`145f2b4`](https://github.com/lifinance/sdk/commit/145f2b49dbbc55776e0b0fe34b0b890f3e5be199)]:
  - @lifi/sdk@4.9.0

## 4.2.2

### Patch Changes

- Updated dependencies [[`1a7c966`](https://github.com/lifinance/sdk/commit/1a7c96646e7a5696443b5a88485bdfb33b51682d), [`b17e93e`](https://github.com/lifinance/sdk/commit/b17e93ebc3303e34913d41dba4b71a99897138b6)]:
  - @lifi/sdk@4.8.2

## 4.2.1

### Patch Changes

- Updated dependencies [[`621d410`](https://github.com/lifinance/sdk/commit/621d410db320188677df50f5ec5bf4a1c65bf818)]:
  - @lifi/sdk@4.8.1

## 4.2.0

### Minor Changes

- [#475](https://github.com/lifinance/sdk/pull/475) [`252a06d`](https://github.com/lifinance/sdk/commit/252a06de1db75fad3d8501e05cc128b0a4c9d914) Thanks [@chybisov](https://github.com/chybisov)! - Sign a caller-supplied Permit2 `PermitSingle` inline and send the swap as one ordinary user transaction. A custom swap provider can now attach a Permit2 message for its own spender — Uniswap's Universal Router, for example — to its quote step; the SDK signs it before `/advanced/stepTransaction`, which returns router calldata with the signature embedded. No relayer, no LI.FI Permit2 proxy, and no hand-rolled approve/relay/status steps.
  
  Execution routing no longer keys off the mere presence of `step.typedData`. One classifier assigns each entry to a lane — `native-permit` for EIP-2612, `permit2-allowance` for a Permit2 `PermitSingle` the user signs and then spends itself, and `relayer-message` for anything the LI.FI relayer submits — and each decision point reads the lane. Concretely:
  
  - A step whose only typed data is a Permit2 allowance executes as `standard` or `batched` instead of being force-routed to the relayer. That is the sole shape carved out: every other typed-data step — native permits, Order-based tools and gasless steps included — keeps the relayer route it already had.
  - `EthereumCheckBalanceTask` keeps the gas check for a Permit2 allowance step, because the user funds that transaction.
  - The token approval to Permit2 is unlimited when `estimate.approvalAddress` is the same contract every Permit2 allowance on the step names in `domain.verifyingContract`, so repeat swaps need a signature only. It stays at the swap amount otherwise, including when message signing is disabled and the allowance is therefore never signed.
  - `isRelayerStep` is removed. Use `isGaslessStep` to ask whether the relayer pays the gas. `isRelayerStep` only told you the step carried typed data, which no longer says how the step executes: a caller-supplied Permit2 allowance is signed inline and sent by the user. It had no callers left inside the SDK.
  - A step the API marks `executionType: 'message'` routes to the relayer even before its typed data arrives. The backend declares that at routes time while `typedData` only arrives at `/advanced/stepTransaction`, and in that window the SDK used to queue an approval into a batch the relayer then discarded. It is an additional signal, never a replacement: the gasless lane reports `executionType: 'transaction'` while being signature-only, so it still relies on the typed-data inference.
  - A step that carries typed data and receives no `transactionRequest` executes through the relayer. `batched` needs a transaction request and `standard` throws without one, so that is the only path a signature-only step can take. The strategy applies that test only after the step is prepared, because before prepare a Permit2 allowance that will receive a transaction and one that never will look identical — testing there would cost every batchable step its EIP-5792 batch.
  - The relayer never asks for a signature it already holds. An entry already in `signedTypedData` — a Permit2 allowance signed before prepare, for example — is relayed with that signature instead of being signed a second time, so a signature-only step raises one wallet prompt and not two.

### Patch Changes

- [#484](https://github.com/lifinance/sdk/pull/484) [`13c19c4`](https://github.com/lifinance/sdk/commit/13c19c4441341683b9dbaa8943e950b8f7571304) Thanks [@chybisov](https://github.com/chybisov)! - Refresh runtime dependencies: `@lifi/types` to `^18.10.0`, `viem` to `^2.56.8`,
  `@mysten/sui` to `^2.31.3`, `@solana/kit` to `^8.3.0`,
  `@solana/wallet-standard-features` to `^1.5.0`, `@stellar/stellar-sdk` to `^17.1.0`,
  `@bigmi/core` to `^0.9.2` and `tronweb` to `^6.5.1`.
- Updated dependencies [[`13c19c4`](https://github.com/lifinance/sdk/commit/13c19c4441341683b9dbaa8943e950b8f7571304), [`252a06d`](https://github.com/lifinance/sdk/commit/252a06de1db75fad3d8501e05cc128b0a4c9d914), [`252a06d`](https://github.com/lifinance/sdk/commit/252a06de1db75fad3d8501e05cc128b0a4c9d914)]:
  - @lifi/sdk@4.8.0

## 4.1.0

### Minor Changes

- [#471](https://github.com/lifinance/sdk/pull/471) [`a57b439`](https://github.com/lifinance/sdk/commit/a57b4391b52d9bc535577dcbfad1523ab4d2e32f) Thanks [@chybisov](https://github.com/chybisov)! - Add optional `SDKProvider.isTokenAddress`, so callers can validate a token identifier without knowing how each ecosystem shapes one: `C…` contract ids on Stellar, `0x…::module::TYPE` coin types on Sui, an address in any letter case on Ethereum, and the wallet format on Solana and Tron. `BitcoinProvider` omits the method, because the token list names its native coin `bitcoin` rather than giving it an address. A missing method means the ecosystem has no token address format, so a caller must not fall back to `isAddress`.

### Patch Changes

- Updated dependencies [[`d7d8abb`](https://github.com/lifinance/sdk/commit/d7d8abb776aa943aafda62d17926b8575f770478), [`a57b439`](https://github.com/lifinance/sdk/commit/a57b4391b52d9bc535577dcbfad1523ab4d2e32f)]:
  - @lifi/sdk@4.7.0

## 4.0.14

### Patch Changes

- [#467](https://github.com/lifinance/sdk/pull/467) [`a860598`](https://github.com/lifinance/sdk/commit/a86059887c77836089e360b886af4c379b978a35) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: `viem` to 2.56.3, `@mysten/sui` to 2.28.0.

## 4.0.13

### Patch Changes

- [#459](https://github.com/lifinance/sdk/pull/459) [`954bc4b`](https://github.com/lifinance/sdk/commit/954bc4bda013b470102041810daf95cb4f9181a1) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: `@lifi/types` to 18.4.0, `viem` to 2.56.0, `@mysten/sui` to 2.27.0.

- [#452](https://github.com/lifinance/sdk/pull/452) [`7cca666`](https://github.com/lifinance/sdk/commit/7cca666e20d14118d09a2f8141a77efcb42c465a) Thanks [@chmanie](https://github.com/chmanie)! - Fix native EIP-2612 permits failing for EIP-7702 delegated accounts. Tokens whose `permit` verifies through a `SignatureChecker` — Circle's USDC among them — branch on `owner.code.length` just as Permit2 does, so a delegated owner is verified via EIP-1271 and strict delegates reject the bare ECDSA signature with `EIP2612: invalid signature`. Delegated accounts are now probed with the same `isValidSignature` check already used for Permit2, rather than passed on the grounds that they can sign ECDSA. Other contract accounts remain excluded on shape, as before.
- Updated dependencies [[`954bc4b`](https://github.com/lifinance/sdk/commit/954bc4bda013b470102041810daf95cb4f9181a1)]:
  - @lifi/sdk@4.6.1

## 4.0.12

### Patch Changes

- Updated dependencies [[`b5ace9d`](https://github.com/lifinance/sdk/commit/b5ace9d9a2a0267ae4231b42035b55a0e1def72e)]:
  - @lifi/sdk@4.6.0

## 4.0.11

### Patch Changes

- [#454](https://github.com/lifinance/sdk/pull/454) [`d86f36f`](https://github.com/lifinance/sdk/commit/d86f36f6c85d738a97ad8207e5e519fbefee7040) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: `viem` to 2.55.19, `@mysten/sui` to 2.26.2, `tronweb` to 6.5.0.
- Updated dependencies [[`1ab67e5`](https://github.com/lifinance/sdk/commit/1ab67e5b5d89446a9c08530c6d9c296179e1a359)]:
  - @lifi/sdk@4.5.0

## 4.0.10

### Patch Changes

- [#446](https://github.com/lifinance/sdk/pull/446) [`633eede`](https://github.com/lifinance/sdk/commit/633eededca5450ab1cdc89a871cc5f2d6038588b) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.55.17 (ethereum), @solana/kit to 7.1.0 (solana), and @mysten/sui to 2.26.1 (sui).

## 4.0.9

### Patch Changes

- [#438](https://github.com/lifinance/sdk/pull/438) [`d12b5b6`](https://github.com/lifinance/sdk/commit/d12b5b69d5559ffc3ced76a072658172d6bbcffc) Thanks [@chmanie](https://github.com/chmanie)! - Fix `getAccountCode` treating a code-less account as a failed RPC lookup (viem's `getCode` returns `undefined` for both), suppressing native EIP-2612 permits for every plain EOA. Permit-supporting tokens now route through `callDiamondWithEIP2612Signature` rather than `callDiamondWithPermit2`, skipping the `approve(permit2)`.
  
  Fix Permit2 reverting for EIP-7702 delegated accounts. Permit2 verifies code-bearing signers via EIP-1271, where acceptance is implementation-specific, so the signer is now probed with a read-only `isValidSignature` call — only accounts that reject it fall back to approve + execute. The probe gates the standard transaction flow only — relayer-settled steps keep the spender they already used.
  
  `isSafeWallet` no longer queries the Safe Transaction Service for an address with no on-chain code. Its code-less short-circuit was unreachable while `getAccountCode` conflated "no code" with "RPC failed", so an undeployed or counterfactual Safe now resolves as a non-Safe wallet instead of falling through to the API. This surfaces through `resolveTransactionHash`, which returns such a value as a plain transaction hash rather than tracking it as a Safe signature.
- Updated dependencies [[`fd1e9b5`](https://github.com/lifinance/sdk/commit/fd1e9b5ff481b35683d7b8557011c9c726446cdd)]:
  - @lifi/sdk@4.4.0

## 4.0.8

### Patch Changes

- [#435](https://github.com/lifinance/sdk/pull/435) [`d8b7adb`](https://github.com/lifinance/sdk/commit/d8b7adb6f797734f25d8c7d458121752a2567998) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: @lifi/types to 17.86.0 (sdk), viem to 2.55.8 (ethereum), and @mysten/sui to 2.22.1 (sui).

- Updated dependencies [[`d8b7adb`](https://github.com/lifinance/sdk/commit/d8b7adb6f797734f25d8c7d458121752a2567998), [`08b54da`](https://github.com/lifinance/sdk/commit/08b54dadebef063bc20af06630f0e43ec5850dca)]:
  - @lifi/sdk@4.3.0

## 4.0.7

### Patch Changes

- Updated dependencies [[`0990a5d`](https://github.com/lifinance/sdk/commit/0990a5d2dcb148c113e41aeeab38eb1bcc5c684e)]:
  - @lifi/sdk@4.2.0

## 4.0.6

### Patch Changes

- [#429](https://github.com/lifinance/sdk/pull/429) [`1de76f9`](https://github.com/lifinance/sdk/commit/1de76f93fcbdddc9df269581822036e4eecd3e78) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.55.1 (ethereum), @bigmi/core to 0.9.0 (bitcoin), and @mysten/sui to 2.20.3 (sui).

## 4.0.5

### Patch Changes

- [#425](https://github.com/lifinance/sdk/pull/425) [`7ebebde`](https://github.com/lifinance/sdk/commit/7ebebde35415024f9966123556b882fdb2d7b1bc) Thanks [@chybisov](https://github.com/chybisov)! - Handle wallets that resolve `signTypedData` with a nullish or empty signature instead of rejecting ([#424](https://github.com/lifinance/sdk/issues/424)). The EIP-2612 native permit flow now falls back to the Permit2/standard approval path instead of crashing later with `TypeError: Cannot read properties of null (reading 'slice')`, and the other signing flows (API permits, relayed intents, Permit2 messages) throw a descriptive `SignatureRejected` error. Permit lookups also ignore stored entries without a usable signature.

## 4.0.4

### Patch Changes

- [#422](https://github.com/lifinance/sdk/pull/422) [`e7f2f97`](https://github.com/lifinance/sdk/commit/e7f2f975031cd43f3e39c03dd6bb16b661d4bf0b) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.54.6 and @solana/kit to 7.0.0.

## 4.0.3

### Patch Changes

- Updated dependencies [[`e8c8b69`](https://github.com/lifinance/sdk/commit/e8c8b6999ba8ffc127d47ba4a648d0a2792a4870), [`82b6c17`](https://github.com/lifinance/sdk/commit/82b6c17ceadfe3968e27e2c7bb3b8a1a0ded1840), [`2ced1e4`](https://github.com/lifinance/sdk/commit/2ced1e4881923ac14e110b3009150a5bd4f9d318), [`6e1b100`](https://github.com/lifinance/sdk/commit/6e1b1009700561571d0dca864f539129951c162b)]:
  - @lifi/sdk@4.1.0

## 4.0.2

### Patch Changes

- [#406](https://github.com/lifinance/sdk/pull/406) [`f7775fc`](https://github.com/lifinance/sdk/commit/f7775fc5ec687aa5d01d1ef4db557faf08aa9144) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependency: viem to 2.53.1.

## 4.0.1

### Patch Changes

- [#402](https://github.com/lifinance/sdk/pull/402) [`bf3d047`](https://github.com/lifinance/sdk/commit/bf3d047ebdc9a8b3a5a6362f65d25aa1eb652ffa) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: @lifi/types to 17.85.0, viem to 2.52.2, @solana/kit to 6.10.0 (with @solana/wallet-standard-features and @wallet-standard/base), @mysten/sui to 2.19.0, and @tronweb3/tronwallet-abstract-adapter to 1.2.0.

- Updated dependencies [[`bf3d047`](https://github.com/lifinance/sdk/commit/bf3d047ebdc9a8b3a5a6362f65d25aa1eb652ffa)]:
  - @lifi/sdk@4.0.1

## 4.0.0

### Patch Changes

- [#396](https://github.com/lifinance/sdk/pull/396) [`8a8773f`](https://github.com/lifinance/sdk/commit/8a8773f4bbd6d5245fc933b140502b87e1c953c8) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.51.3, @mysten/sui to 2.17.0.

- Updated dependencies []:
  - @lifi/sdk@4.0.0

## 4.0.0-beta.12

### Patch Changes

- [#396](https://github.com/lifinance/sdk/pull/396) [`8a8773f`](https://github.com/lifinance/sdk/commit/8a8773f4bbd6d5245fc933b140502b87e1c953c8) Thanks [@chybisov](https://github.com/chybisov)! - Bump runtime dependencies: viem to 2.51.3, @mysten/sui to 2.17.0.
