import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createDefaultStorage,
  InMemoryStorage,
  LocalStorageAdapter,
} from './storage.js'

describe('storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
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

    it('returns InMemoryStorage when localStorage.setItem throws QuotaExceededError', () => {
      vi.stubGlobal('window', {
        localStorage: {
          setItem: () => {
            throw new DOMException('Quota exceeded', 'QuotaExceededError')
          },
          removeItem: vi.fn(),
          getItem: vi.fn(),
        },
      })

      expect(createDefaultStorage()).toBeInstanceOf(InMemoryStorage)
    })

    it('returns LocalStorageAdapter when localStorage is accessible and writable', () => {
      const store = new Map<string, string>()
      vi.stubGlobal('window', {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, value: string) => store.set(key, value),
          removeItem: (key: string) => store.delete(key),
        },
      })

      const storage = createDefaultStorage()
      expect(storage).toBeInstanceOf(LocalStorageAdapter)
      expect(store.size).toBe(0)
    })
  })

  describe('LocalStorageAdapter', () => {
    it('handles get/set/remove safely when localStorage throws', () => {
      vi.stubGlobal('window', {
        localStorage: {
          getItem: () => {
            throw new DOMException('Blocked', 'SecurityError')
          },
          setItem: () => {
            throw new DOMException('Quota exceeded', 'QuotaExceededError')
          },
          removeItem: () => {
            throw new DOMException('Blocked', 'SecurityError')
          },
        },
      })

      const adapter = new LocalStorageAdapter()
      expect(adapter.get('k')).toBeNull()
      expect(() => adapter.set('k', 'v')).not.toThrow()
      expect(() => adapter.remove('k')).not.toThrow()
    })
  })
})
