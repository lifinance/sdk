import { type Hex, toFunctionSelector } from 'viem'

export type RevertKind = 'slippage' | 'expired'

/**
 * Revert reasons (`Error(string)` messages), matched case-insensitively as
 * substrings.
 */
const SLIPPAGE_REASONS = [
  // Uniswap V3 SwapRouter
  'too little received',
  // UniswapV2Router02 and its forks
  'insufficient_output_amount',
  // 1inch AggregationRouterV4, KyberSwap
  'return amount is not enough',
  // Odos ("Slippage Limit Exceeded") and other routers
  'slippage',
]

const EXPIRED_REASONS = [
  // OpenZeppelin ERC20Permit ("ERC20Permit: expired deadline"),
  // UniswapV2Router02 ("UniswapV2Router: EXPIRED")
  'expired',
  // Uniswap V3 SwapRouter
  'transaction too old',
]

/** Custom errors, matched by selector. */
const SLIPPAGE_ERRORS = [
  // Sushi RouteProcessor
  'MinimalOutputBalanceViolation(address,uint256)',
  // Uniswap Universal Router
  'V2TooLittleReceived()',
  'V3TooLittleReceived()',
  // Uniswap v4 V4Router
  'V4TooLittleReceived(uint256,uint256)',
  // 1inch AggregationRouterV5 and V6
  'ReturnAmountIsNotEnough()',
  'ReturnAmountIsNotEnough(uint256,uint256)',
  // LI.FI diamond
  'CumulativeSlippageTooHigh(uint256,uint256)',
  // 0x Settler
  'TooMuchSlippage(address,uint256,uint256)',
  // Aerodrome and Velodrome routers
  'InsufficientOutputAmount()',
]

const EXPIRED_ERRORS = [
  // Fynd, and Permit2 (with the deadline)
  'SignatureExpired()',
  'SignatureExpired(uint256)',
  // Uniswap Universal Router
  'TransactionDeadlinePassed()',
  // OpenZeppelin v5 ERC20Permit
  'ERC2612ExpiredSignature(uint256)',
  // 1inch Limit Order Protocol
  'OrderExpired()',
  // Aerodrome and Velodrome routers
  'Expired()',
]

const toSelectors = (signatures: string[]): Set<string> =>
  new Set(
    signatures.map((signature) =>
      toFunctionSelector(`function ${signature}`).slice(2)
    )
  )

const SLIPPAGE_SELECTORS = toSelectors(SLIPPAGE_ERRORS)
const EXPIRED_SELECTORS = toSelectors(EXPIRED_ERRORS)

// 4-byte selector and 32-byte ABI word, in hex characters.
const SELECTOR_LENGTH = 8
const WORD_LENGTH = 64

/**
 * The selectors in revert data: the error's own and those of revert data it
 * wraps as `bytes`, which start on a word boundary, for example the LI.FI
 * diamond's `CallToDiamondFailed(bytes)`.
 */
const selectorsOf = (output: Hex): string[] => {
  const data = output.slice(2).toLowerCase()
  const selectors = [data.slice(0, SELECTOR_LENGTH)]
  for (
    let offset = SELECTOR_LENGTH;
    offset + SELECTOR_LENGTH <= data.length;
    offset += WORD_LENGTH
  ) {
    selectors.push(data.slice(offset, offset + SELECTOR_LENGTH))
  }
  return selectors
}

interface RevertEvidence {
  messages: string[]
  selectors: string[]
}

const collectFrames = (
  frames: unknown,
  evidence: RevertEvidence,
  depth = 0
): void => {
  if (!Array.isArray(frames) || depth > 32) {
    return
  }
  for (const frame of frames) {
    if (!frame || typeof frame !== 'object' || !frame.error) {
      continue
    }
    if (typeof frame.errorMessage === 'string') {
      evidence.messages.push(frame.errorMessage)
    }
    if (typeof frame.output === 'string' && frame.output.startsWith('0x')) {
      evidence.selectors.push(...selectorsOf(frame.output as Hex))
    }
    collectFrames(frame.calls, evidence, depth + 1)
  }
}

/**
 * Classifies why a transaction reverted from its Tenderly details: the
 * top-level error message and every failed call of the trace, so a reason
 * nested deep in the route still counts.
 */
export const classifyRevert = (details: unknown): RevertKind | undefined => {
  if (!details || typeof details !== 'object') {
    return undefined
  }
  const { error_message, error_info, call_trace } = details as Record<
    string,
    any
  >
  const evidence: RevertEvidence = { messages: [], selectors: [] }
  for (const message of [error_message, error_info?.error_message]) {
    if (typeof message === 'string') {
      evidence.messages.push(message)
    }
  }
  collectFrames(call_trace, evidence)

  const messages = evidence.messages.map((message) => message.toLowerCase())
  const matches = (reasons: string[], selectors: Set<string>): boolean =>
    messages.some((message) =>
      reasons.some((reason) => message.includes(reason))
    ) || evidence.selectors.some((selector) => selectors.has(selector))

  // An expired quote or signature fails before the swap could check its output.
  if (matches(EXPIRED_REASONS, EXPIRED_SELECTORS)) {
    return 'expired'
  }
  if (matches(SLIPPAGE_REASONS, SLIPPAGE_SELECTORS)) {
    return 'slippage'
  }
  return undefined
}
