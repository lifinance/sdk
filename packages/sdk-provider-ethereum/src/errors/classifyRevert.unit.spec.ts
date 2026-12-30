import { describe, expect, it } from 'vitest'
import { classifyRevert } from './classifyRevert.js'

interface Call {
  call_type: string
  error?: string
  errorMessage?: string
  output?: string
  calls?: Call[]
}

// Tenderly's public-contract transaction details list the calls flat, depth
// first. `trace_address` holds the position in the tree (absent for the root).
const flatten = (call: Call, address: number[] = []): unknown[] => {
  const { calls = [], ...frame } = call
  return [
    {
      ...frame,
      ...(address.length && { trace_address: address }),
      ...(calls.length && { subtraces: calls.length }),
    },
    ...calls.flatMap((child, index) => flatten(child, [...address, index])),
  ]
}

const tenderlyTx = (root?: Call, errorMessage = 'execution reverted') => ({
  status: false,
  error_message: errorMessage,
  error_info: { error_message: errorMessage },
  call_trace: root ? flatten(root) : [],
})

const reverted = (
  output?: string,
  errorMessage?: string,
  calls?: Call[]
): Call => ({
  call_type: 'CALL',
  error: 'execution reverted',
  ...(output && { output }),
  ...(errorMessage && { errorMessage }),
  ...(calls && { calls }),
})

const succeeded = (output: string): Call => ({ call_type: 'CALL', output })

const word = (value: string) => value.padStart(64, '0')

describe('classifyRevert', () => {
  describe('slippage', () => {
    it('matches Sushi MinimalOutputBalanceViolation wrapped in the LI.FI diamond CallToDiamondFailed(bytes)', () => {
      // Sentry JUMPER-FRONT-193, Polygon 0x896290f1…
      const details = tenderlyTx(
        reverted(
          '0x0e971f120000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000004463ecb9f60000000000000000000000001631244689ec1fecbdd22fb5916e920dfc9b8d300000000000000000000000000000000000000000000000dc90c5824f2921211700000000000000000000000000000000000000000000000000000000',
          undefined,
          [succeeded(word('1'))]
        )
      )

      expect(classifyRevert(details)).toBe('slippage')
    })

    it.each([
      { name: 'MinimalOutputBalanceViolation', selector: '0x63ecb9f6' },
      { name: 'V2TooLittleReceived', selector: '0x849eaf98' },
      { name: 'V3TooLittleReceived', selector: '0x39d35496' },
      { name: 'V4TooLittleReceived', selector: '0x8b063d73' },
      { name: 'ReturnAmountIsNotEnough()', selector: '0xf32bec2f' },
      {
        name: 'ReturnAmountIsNotEnough(uint256,uint256)',
        selector: '0x064a4ec6',
      },
      { name: 'CumulativeSlippageTooHigh', selector: '0x275c273c' },
      { name: 'TooMuchSlippage', selector: '0x97a6f3b9' },
      { name: 'InsufficientOutputAmount', selector: '0x42301c23' },
    ])('matches the $name selector in a nested call', ({ selector }) => {
      const details = tenderlyTx(
        reverted(undefined, undefined, [
          succeeded(word('1')),
          reverted(`${selector}${word('2a')}`),
        ])
      )

      expect(classifyRevert(details)).toBe('slippage')
    })

    it.each([
      'Too little received',
      'UniswapV2Router: INSUFFICIENT_OUTPUT_AMOUNT',
      'Return amount is not enough',
      'Slippage Limit Exceeded',
    ])('matches the nested reason "%s"', (reason) => {
      const details = tenderlyTx(
        reverted(undefined, 'token call failed', [reverted(undefined, reason)])
      )

      expect(classifyRevert(details)).toBe('slippage')
    })

    it('matches the top-level reason without a trace', () => {
      expect(classifyRevert(tenderlyTx(undefined, 'Too little received'))).toBe(
        'slippage'
      )
    })
  })

  it('reports slippage, not the expired permit the route caught before it', () => {
    const details = tenderlyTx(
      reverted(undefined, 'swap failed', [
        reverted(undefined, 'ERC20Permit: expired deadline'),
        succeeded(word('1')),
        reverted(undefined, 'Too little received'),
      ]),
      'ERC20Permit: expired deadline'
    )

    expect(classifyRevert(details)).toBe('slippage')
  })

  describe('expiry', () => {
    it('matches Fynd SignatureExpired() nested deep in the route', () => {
      // Sentry JUMPER-FRONT-193, Arbitrum 0x1a6b84d8…
      const details = tenderlyTx(
        reverted('0x0819bdcd', undefined, [
          succeeded(word('feb7cda5629ad2ef4e55725e18385e625879fd74')),
          succeeded(word('1')),
          reverted('0x0819bdcd'),
        ])
      )

      expect(classifyRevert(details)).toBe('expired')
    })

    it('matches the ERC20Permit expired deadline reason', () => {
      // Sentry JUMPER-FRONT-193, Arbitrum 0xae896c6b…
      const details = tenderlyTx(
        reverted(
          '0x08c379a00000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000001d45524332305065726d69743a206578706972656420646561646c696e65000000',
          'ERC20Permit: expired deadline'
        ),
        'ERC20Permit: expired deadline'
      )

      expect(classifyRevert(details)).toBe('expired')
    })

    it.each([
      { name: 'SignatureExpired()', selector: '0x0819bdcd' },
      { name: 'SignatureExpired(uint256)', selector: '0xcd21db4f' },
      { name: 'TransactionDeadlinePassed', selector: '0x5bf6f916' },
      { name: 'ERC2612ExpiredSignature', selector: '0x62791302' },
      { name: 'OrderExpired', selector: '0xc56873ba' },
      { name: 'Expired', selector: '0x203d82d8' },
    ])('matches the $name selector', ({ selector }) => {
      expect(classifyRevert(tenderlyTx(reverted(selector)))).toBe('expired')
    })

    it.each(['UniswapV2Router: EXPIRED', 'Transaction too old'])(
      'matches the nested reason "%s"',
      (reason) => {
        expect(classifyRevert(tenderlyTx(reverted(undefined, reason)))).toBe(
          'expired'
        )
      }
    )
  })

  describe('other reverts', () => {
    it.each([
      { kind: 'Unauthorized()', root: reverted('0x82b42900') },
      {
        kind: 'ValidationSignatureSegmentMissing()',
        root: reverted('0x151d90fe'),
      },
      {
        kind: 'no revert data',
        root: reverted(undefined, undefined, [reverted()]),
      },
      { kind: 'no trace', root: undefined },
    ])('returns undefined for $kind', ({ root }) => {
      expect(classifyRevert(tenderlyTx(root))).toBeUndefined()
    })

    it('ignores the output of calls that succeeded', () => {
      const details = tenderlyTx(
        reverted('0x82b42900', undefined, [succeeded('0x39d35496')])
      )

      expect(classifyRevert(details)).toBeUndefined()
    })

    it('ignores a failed call the route recovered from', () => {
      const details = tenderlyTx(
        reverted('0x82b42900', undefined, [
          reverted('0x39d35496'),
          succeeded(word('1')),
        ]),
        'Too little received'
      )

      expect(classifyRevert(details)).toBeUndefined()
    })

    it('ignores a selector that is not on a word boundary of the revert data', () => {
      const details = tenderlyTx(
        reverted(`0x82b42900ff39d35496${'0'.repeat(46)}`)
      )

      expect(classifyRevert(details)).toBeUndefined()
    })

    it.each([undefined, null, 'oops', {}])(
      'returns undefined for the details %s',
      (details) => {
        expect(classifyRevert(details)).toBeUndefined()
      }
    )
  })
})
