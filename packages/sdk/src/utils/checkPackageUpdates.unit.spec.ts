import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest'
import { checkPackageUpdates, isNewerVersion } from './checkPackageUpdates.js'

const latestVersion = '2.5.6'

describe('checkPackageUpdates', () => {
  beforeEach(() => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ version: latestVersion }),
    } as Response)

    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.resetAllMocks()
  })

  it('should be able to check the version number against npm', async () => {
    const packageName = '@lifi/sdk'
    const currentVersion = '0.0.0'

    await checkPackageUpdates(packageName, currentVersion)

    expect(global.fetch as Mock).toBeCalledWith(
      `https://registry.npmjs.org/${packageName}/latest`,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )

    expect(console.warn).toBeCalledWith(
      `${packageName}: new package version is available. Please update as soon as possible to enjoy the newest features. Current version: ${currentVersion}. Latest version: ${latestVersion}.`
    )
  })

  it('should not report if version matchs the latest on npm', async () => {
    const packageName = '@lifi/sdk'
    const currentVersion = '2.5.6'

    await checkPackageUpdates(packageName, currentVersion)

    expect(global.fetch as Mock).toBeCalledWith(
      `https://registry.npmjs.org/${packageName}/latest`,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )

    expect(console.warn).not.toBeCalled()
  })

  it('should fail sliently if it encounters a problem', async () => {
    vi.spyOn(global, 'fetch').mockRejectedValue({
      json: () => Promise.resolve({ version: latestVersion }),
    } as Response)

    const packageName = '@lifi/sdk'
    const currentVersion = '0.0.0'

    await checkPackageUpdates(packageName, currentVersion)

    expect(global.fetch as Mock).toBeCalledWith(
      `https://registry.npmjs.org/${packageName}/latest`,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )

    expect(console.warn).not.toBeCalled()
  })

  it('should not warn when response is not ok', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 503,
      json: () => Promise.resolve({ version: '9.9.9' }),
    } as Response)

    await checkPackageUpdates('@lifi/sdk', '1.0.0')
    expect(console.warn).not.toBeCalled()
  })

  it.each([{}, null, { version: 4 }])(
    'should not warn when the response body has no string version (%o)',
    async (body) => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(body),
      } as Response)

      await expect(
        checkPackageUpdates('@lifi/sdk', '1.0.0')
      ).resolves.toBeUndefined()
      expect(console.warn).not.toBeCalled()
    }
  )

  it('should not warn when the response body is not valid JSON', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.reject(new SyntaxError('Unexpected token')),
    } as Response)

    await expect(
      checkPackageUpdates('@lifi/sdk', '1.0.0')
    ).resolves.toBeUndefined()
    expect(console.warn).not.toBeCalled()
  })

  it('should abort fetch when the 5s timeout elapses', async () => {
    vi.useFakeTimers()
    let capturedSignal: AbortSignal | undefined
    vi.spyOn(global, 'fetch').mockImplementation((_url, init) => {
      capturedSignal = init?.signal ?? undefined
      return new Promise((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () =>
          reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
        )
      })
    })

    const pending = checkPackageUpdates('@lifi/sdk', '1.0.0')
    expect(capturedSignal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    await pending
    expect(capturedSignal?.aborted).toBe(true)
    expect(console.warn).not.toBeCalled()
  })

  it('should compare semver versions numerically instead of lexicographically', () => {
    expect(isNewerVersion('4.10.0', '4.9.0')).toBe(true)
    expect(isNewerVersion('4.9.0', '4.10.0')).toBe(false)
    expect(isNewerVersion('4.0.0', '4.0.0-beta.11')).toBe(true)
    expect(isNewerVersion('4.0.0-beta.11', '4.0.0')).toBe(false)
    expect(isNewerVersion('4.0.0-beta.12', '4.0.0-beta.2')).toBe(true)
    expect(isNewerVersion('4.0.0-beta.2', '4.0.0-beta.12')).toBe(false)
    expect(isNewerVersion('5.0.0-beta..1', '4.0.0')).toBe(false)
    expect(isNewerVersion('4.0.0', '4.0.0')).toBe(false)
    expect(isNewerVersion('invalid', '4.0.0')).toBe(false)
  })
})
