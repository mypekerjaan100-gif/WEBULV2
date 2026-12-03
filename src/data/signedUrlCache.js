const signedUrlCache = new Map()
const pendingSignedUrls = new Map()
const EXPIRY_SAFETY_MS = 60_000
let cacheGeneration = 0

export async function cachedSignedUrl(cacheKey, expiresInSeconds, loader) {
  if (!cacheKey) return ''
  const now = Date.now()
  const cached = signedUrlCache.get(cacheKey)
  if (cached && cached.expiresAt > now + EXPIRY_SAFETY_MS) return cached.url

  const pending = pendingSignedUrls.get(cacheKey)
  if (pending) return pending

  const generation = cacheGeneration
  const request = Promise.resolve()
    .then(loader)
    .then((url) => {
      if (!url) return ''
      if (generation === cacheGeneration) {
        signedUrlCache.set(cacheKey, {
          url,
          expiresAt: Date.now() + Math.max(0, Number(expiresInSeconds) * 1000),
        })
      }
      return url
    })
    .finally(() => {
      if (pendingSignedUrls.get(cacheKey) === request) pendingSignedUrls.delete(cacheKey)
    })

  pendingSignedUrls.set(cacheKey, request)
  return request
}

export function clearSignedUrlCache() {
  cacheGeneration += 1
  signedUrlCache.clear()
  pendingSignedUrls.clear()
}
