/** Older runtimes and polyfills can abort a signal without a `reason`. */
export const getAbortError = (signal: AbortSignal): unknown =>
  signal.reason ??
  Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })

export const isAbortError = (
  error: unknown,
  visited: Set<object> = new Set()
): boolean => {
  if (typeof error !== 'object' || error === null) {
    return false
  }
  if (visited.has(error)) {
    return false
  }
  visited.add(error)
  if ('name' in error && error.name === 'AbortError') {
    return true
  }
  if ('cause' in error) {
    return isAbortError(error.cause, visited)
  }
  return false
}
