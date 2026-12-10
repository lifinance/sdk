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
