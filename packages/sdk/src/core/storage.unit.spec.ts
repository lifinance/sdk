import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createDefaultStorage,
  InMemoryStorage,
  LocalStorageAdapter,
} from './storage.js'

describe('storage', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('createDefaultStorage', () => {
    it('returns InMemoryStorage when window is undefined', () => {
      vi.stubGlobal('window', undefined)
      expect(createDefaultStorage()).toBeInstanceOf(InMemoryStorage)
    })

    it('returns InMemoryStorage when accessing window.localStorage throws SecurityError', () => {
      const fakeWindow = {}
      Object.defineProperty(fakeWindow, 'localStorage', {
        get() {
          throw new DOMException('Access denied', 'SecurityError')
        },
      })
      vi.stubGlobal('window', fakeWindow)

      expect(createDefaultStorage()).toBeInstanceOf(InMemoryStorage)
    })

    it('returns InMemoryStorage when localStorage.getItem throws SecurityError', () => {
      vi.stubGlobal('window', {
        localStorage: {
          getItem: () => {
            throw new DOMException('Access denied', 'SecurityError')
          },
          setItem: vi.fn(),
          removeItem: vi.fn(),
        },
      })

      expect(createDefaultStorage()).toBeInstanceOf(InMemoryStorage)
    })

    it('returns LocalStorageAdapter without mutating host keys even when quota is full', () => {
      const store = new Map<string, string>([['existing', 'persisted']])
      const setItem = vi.fn(() => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      })
      const removeItem = vi.fn()
      vi.stubGlobal('window', {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem,
          removeItem,
        },
      })

      const storage = createDefaultStorage()
      expect(storage).toBeInstanceOf(LocalStorageAdapter)
      expect(setItem).not.toHaveBeenCalled()
      expect(removeItem).not.toHaveBeenCalled()
      expect(storage.get('existing')).toBe('persisted')
    })
  })

  describe('LocalStorageAdapter', () => {
    it('falls back to in-memory overlay when setItem or removeItem throws', () => {
      const store = new Map<string, string>([['k', 'old']])
      vi.stubGlobal('window', {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: () => {
            throw new DOMException('Quota exceeded', 'QuotaExceededError')
          },
          removeItem: () => {
            throw new DOMException('Blocked', 'SecurityError')
          },
        },
      })

      const adapter = new LocalStorageAdapter()
      expect(adapter.get('k')).toBe('old')

      adapter.set('k', 'new')
      expect(adapter.get('k')).toBe('new')

      adapter.remove('k')
      expect(adapter.get('k')).toBeNull()
    })

    it('reads and writes localStorage without an overlay entry when it works', () => {
      const store = new Map<string, string>()
      vi.stubGlobal('window', {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, value: string) => store.set(key, value),
          removeItem: (key: string) => store.delete(key),
        },
      })

      const adapter = new LocalStorageAdapter()
      adapter.set('k', 'v')
      expect(store.get('k')).toBe('v')

      store.set('k', 'external')
      expect(adapter.get('k')).toBe('external')

      adapter.remove('k')
      expect(store.has('k')).toBe(false)
      expect(adapter.get('k')).toBeNull()
      expect(console.warn).not.toHaveBeenCalled()
    })

    it('reads localStorage again once a failed set or remove succeeds', () => {
      const store = new Map<string, string>()
      let failing = true
      vi.stubGlobal('window', {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, value: string) => {
            if (failing) {
              throw new DOMException('Quota exceeded', 'QuotaExceededError')
            }
            store.set(key, value)
          },
          removeItem: (key: string) => {
            if (failing) {
              throw new DOMException('Blocked', 'SecurityError')
            }
            store.delete(key)
          },
        },
      })

      const adapter = new LocalStorageAdapter()
      adapter.set('a', 'memory')
      adapter.remove('b')
      expect(adapter.get('a')).toBe('memory')
      expect(adapter.get('b')).toBeNull()

      failing = false
      adapter.set('a', 'stored')
      adapter.remove('b')
      store.set('a', 'external')
      store.set('b', 'external')
      expect(adapter.get('a')).toBe('external')
      expect(adapter.get('b')).toBe('external')
    })

    it('warns only once when writes fall back to memory', () => {
      vi.stubGlobal('window', {
        localStorage: {
          getItem: () => null,
          setItem: () => {
            throw new DOMException('Quota exceeded', 'QuotaExceededError')
          },
          removeItem: () => {
            throw new DOMException('Blocked', 'SecurityError')
          },
        },
      })

      const adapter = new LocalStorageAdapter()
      adapter.set('a', '1')
      adapter.set('b', '2')
      adapter.remove('a')
      expect(console.warn).toHaveBeenCalledTimes(1)
    })

    it('works in memory when window is undefined', () => {
      vi.stubGlobal('window', undefined)

      const adapter = new LocalStorageAdapter()
      expect(adapter.get('k')).toBeNull()

      adapter.set('k', 'v')
      expect(adapter.get('k')).toBe('v')

      adapter.remove('k')
      expect(adapter.get('k')).toBeNull()
    })

    it('returns null when getItem throws SecurityError', () => {
      vi.stubGlobal('window', {
        localStorage: {
          getItem: () => {
            throw new DOMException('Blocked', 'SecurityError')
          },
          setItem: vi.fn(),
          removeItem: vi.fn(),
        },
      })

      const adapter = new LocalStorageAdapter()
      expect(adapter.get('k')).toBeNull()
    })
  })
})
