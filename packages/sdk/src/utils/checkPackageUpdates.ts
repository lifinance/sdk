import { name, version } from '../version.js'

const VERSION_CHECK_TIMEOUT_MS = 5000
const SEMVER_RE =
  /^v?(\d+)\.(\d+)\.(\d+)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

interface ParsedSemver {
  major: number
  minor: number
  patch: number
  prerelease: string[]
}

const parseSemver = (value: string): ParsedSemver | undefined => {
  const match = SEMVER_RE.exec(value.trim())
  if (!match) {
    return undefined
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  }
}

const comparePrerelease = (a: string[], b: string[]): number => {
  if (a.length === 0 && b.length === 0) {
    return 0
  }
  if (a.length === 0) {
    return 1
  }
  if (b.length === 0) {
    return -1
  }
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    if (i >= a.length) {
      return -1
    }
    if (i >= b.length) {
      return 1
    }
    const aPart = a[i]
    const bPart = b[i]
    if (aPart === bPart) {
      continue
    }
    const aNum = /^\d+$/.test(aPart)
    const bNum = /^\d+$/.test(bPart)
    if (aNum && bNum) {
      const aBig = BigInt(aPart)
      const bBig = BigInt(bPart)
      if (aBig !== bBig) {
        return aBig < bBig ? -1 : 1
      }
      continue
    }
    if (aNum) {
      return -1
    }
    if (bNum) {
      return 1
    }
    return aPart < bPart ? -1 : 1
  }
  return 0
}

export const isNewerVersion = (latest: string, current: string): boolean => {
  const parsedLatest = parseSemver(latest)
  const parsedCurrent = parseSemver(current)
  if (!parsedLatest || !parsedCurrent) {
    return false
  }
  if (parsedLatest.major !== parsedCurrent.major) {
    return parsedLatest.major > parsedCurrent.major
  }
  if (parsedLatest.minor !== parsedCurrent.minor) {
    return parsedLatest.minor > parsedCurrent.minor
  }
  if (parsedLatest.patch !== parsedCurrent.patch) {
    return parsedLatest.patch > parsedCurrent.patch
  }
  return (
    comparePrerelease(parsedLatest.prerelease, parsedCurrent.prerelease) > 0
  )
}

export const checkPackageUpdates = async (
  packageName?: string,
  packageVersion?: string
): Promise<void> => {
  const controller = new AbortController()
  const timeoutId = setTimeout(
    () => controller.abort(),
    VERSION_CHECK_TIMEOUT_MS
  )
  try {
    const pkgName = packageName ?? name
    const response = await fetch(
      `https://registry.npmjs.org/${pkgName}/latest`,
      { signal: controller.signal }
    )
    if (!response.ok) {
      return
    }
    const responseBody = await response.json()
    const latestVersion = responseBody?.version
    const currentVersion = packageVersion ?? version

    if (
      typeof latestVersion === 'string' &&
      isNewerVersion(latestVersion, currentVersion)
    ) {
      console.warn(
        `${pkgName}: new package version is available. Please update as soon as possible to enjoy the newest features. Current version: ${currentVersion}. Latest version: ${latestVersion}.`
      )
    }
  } catch {
    // Cannot verify version, might be network error etc. We don't bother showing anything in that case
  } finally {
    clearTimeout(timeoutId)
  }
}
