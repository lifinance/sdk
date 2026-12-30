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

interface TraceFrame {
  /** Position in the call tree: child indexes from the root, absent for the root. */
  trace_address?: number[] | null
  /** Number of direct child calls. */
  subtraces?: number | null
  error?: string
  errorMessage?: string
  output?: string
}

/**
 * The failed calls that made the transaction revert, outermost first. A
 * contract reverts right after the call that made it fail, so each step takes
 * the last child for as long as it failed. A failed call the route recovered
 * from (a `try/catch` around a permit, for example) is not on this path.
 */
const getRevertPath = (callTrace: unknown): TraceFrame[] => {
  if (!Array.isArray(callTrace)) {
    return []
  }
  const frames = new Map<string, TraceFrame>()
  for (const frame of callTrace) {
    if (frame && typeof frame === 'object') {
      frames.set((frame.trace_address ?? []).join(), frame)
    }
  }
  const path: TraceFrame[] = []
  const address: number[] = []
  let frame = frames.get('')
  while (frame?.error) {
    path.push(frame)
    if (!frame.subtraces) {
      break
    }
    address.push(frame.subtraces - 1)
    frame = frames.get(address.join())
  }
  return path
}

const classifyReason = (
  message: unknown,
  output?: unknown
): RevertKind | undefined => {
  const text = typeof message === 'string' ? message.toLowerCase() : ''
  const selectors =
    typeof output === 'string' && output.startsWith('0x')
      ? selectorsOf(output as Hex)
      : []
  const matches = (reasons: string[], known: Set<string>): boolean =>
    reasons.some((reason) => text.includes(reason)) ||
    selectors.some((selector) => known.has(selector))

  if (matches(EXPIRED_REASONS, EXPIRED_SELECTORS)) {
    return 'expired'
  }
  if (matches(SLIPPAGE_REASONS, SLIPPAGE_SELECTORS)) {
    return 'slippage'
  }
  return undefined
}

/**
 * Classifies why a transaction reverted from its Tenderly details. Contracts
 * often replace a nested reason with their own, so every call on the revert
 * path counts, and the outermost reason we know wins.
 */
export const classifyRevert = (details: unknown): RevertKind | undefined => {
  if (!details || typeof details !== 'object') {
    return undefined
  }
  const { error_message, call_trace } = details as Record<string, unknown>
  const path = getRevertPath(call_trace)
  // Only without a trace: the top-level message can come from any failed call.
  if (!path.length) {
    return classifyReason(error_message)
  }
  for (const { errorMessage, output } of path) {
    const kind = classifyReason(errorMessage, output)
    if (kind) {
      return kind
    }
  }
  return undefined
}
