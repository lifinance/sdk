export interface SDKStorage {
  get(key: string): string | null | Promise<string | null>
  set(key: string, value: string): void | Promise<void>
  remove(key: string): void | Promise<void>
}

export class LocalStorageAdapter implements SDKStorage {
  // In-memory overlay for writes/removals that fail (e.g. QuotaExceededError).
  // `null` acts as a tombstone when `removeItem` fails.
  private fallback = new Map<string, string | null>()
  private warned = false

  get(key: string): string | null {
    if (this.fallback.has(key)) {
      return this.fallback.get(key) ?? null
    }
    try {
      return window.localStorage.getItem(key)
    } catch {
      return null
    }
  }

  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value)
      this.fallback.delete(key)
    } catch {
      this.setFallback(key, value)
    }
  }

  remove(key: string): void {
    try {
      window.localStorage.removeItem(key)
      this.fallback.delete(key)
    } catch {
      this.setFallback(key, null)
    }
  }

  private setFallback(key: string, value: string | null): void {
    if (!this.warned) {
      this.warned = true
      console.warn(
        '@lifi/sdk: localStorage write failed, falling back to in-memory storage.'
      )
    }
    this.fallback.set(key, value)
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

export function createDefaultStorage(): SDKStorage {
  if (typeof window !== 'undefined') {
    try {
      const storage = window.localStorage
      if (storage) {
        // Read-only probe: detects blocked storage (SecurityError) without
        // mutating host origin keys or hiding existing keys when quota is full.
        storage.getItem('')
        return new LocalStorageAdapter()
      }
    } catch {
      // Fall back to InMemoryStorage when localStorage is blocked or unavailable
    }
  }
  return new InMemoryStorage()
}
