export interface SDKStorage {
  get(key: string): string | null | Promise<string | null>
  set(key: string, value: string): void | Promise<void>
  remove(key: string): void | Promise<void>
}

export class LocalStorageAdapter implements SDKStorage {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key)
    } catch {
      return null
    }
  }

  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // Ignore storage errors (e.g. QuotaExceededError, SecurityError)
    }
  }

  remove(key: string): void {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore storage errors (e.g. SecurityError)
    }
  }
}

export class InMemoryStorage implements SDKStorage {
  private store = new Map<string, string>()

  get(key: string): string | null {
    return this.store.get(key) ?? null
  }

  set(key: string, value: string): void {
    this.store.set(key, value)
  }

  remove(key: string): void {
    this.store.delete(key)
  }
}

const STORAGE_PROBE_KEY = '__lifi_storage_test__'

export function createDefaultStorage(): SDKStorage {
  if (typeof window !== 'undefined') {
    try {
      const storage = window.localStorage
      if (storage) {
        storage.setItem(STORAGE_PROBE_KEY, STORAGE_PROBE_KEY)
        storage.removeItem(STORAGE_PROBE_KEY)
        return new LocalStorageAdapter()
      }
    } catch {
      // Fall back to InMemoryStorage when localStorage is blocked or unavailable
    }
  }
  return new InMemoryStorage()
}
