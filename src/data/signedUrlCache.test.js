import assert from 'node:assert/strict'
import { cachedSignedUrl, clearSignedUrlCache } from './signedUrlCache.js'

clearSignedUrlCache()
let loads = 0
const loader = async () => {
  loads += 1
  return `https://private.example.test/photo?load=${loads}`
}

const [first, concurrent] = await Promise.all([
  cachedSignedUrl('photo:one', 3600, loader),
  cachedSignedUrl('photo:one', 3600, loader),
])
assert.equal(first, concurrent, 'Request URL yang bersamaan harus dideduplikasi')
assert.equal(loads, 1)

const reused = await cachedSignedUrl('photo:one', 3600, loader)
assert.equal(reused, first, 'URL yang belum kedaluwarsa harus digunakan ulang')
assert.equal(loads, 1)

clearSignedUrlCache()
const afterClear = await cachedSignedUrl('photo:one', 3600, loader)
assert.notEqual(afterClear, first, 'Cache harus dibuang saat sesi pengguna berubah')
assert.equal(loads, 2)

let resolveOldSession
const oldSessionRequest = cachedSignedUrl('photo:session-race', 3600, () => new Promise((resolve) => {
  resolveOldSession = resolve
}))
await Promise.resolve()
clearSignedUrlCache()
resolveOldSession('https://private.example.test/old-session')
await oldSessionRequest
let freshSessionLoads = 0
const freshSessionUrl = await cachedSignedUrl('photo:session-race', 3600, async () => {
  freshSessionLoads += 1
  return 'https://private.example.test/fresh-session'
})
assert.equal(freshSessionUrl, 'https://private.example.test/fresh-session')
assert.equal(freshSessionLoads, 1, 'Hasil request sesi lama tidak boleh masuk kembali ke cache')

console.log('Signed URL cache: concurrent dedupe, reuse, auth clear, and session-race isolation passed.')
