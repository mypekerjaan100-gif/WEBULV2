import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const page = read('../pages/sla/SLAPelayananTeknikPage.jsx')
const employees = read('../components/sla/SLADatabasePegawai.jsx')
const auth = read('../lib/AppAuth.jsx')
const repositories = [
  read('./employeePhotoRepository.js'),
  read('./overtimeEvidenceRepository.js'),
  read('./bbmRepository.js'),
  read('./toolInspectionRepository.js'),
  read('./variableCostRepository.js'),
]

assert(page.includes('}, 300000)'), 'Polling pegawai harus dibatasi menjadi 5 menit')
assert(page.includes('}, 120000)'), 'Polling versi lembur harus dibatasi menjadi 2 menit')
assert(page.includes("document.visibilityState === 'visible'"), 'Polling hanya boleh berjalan saat tab terlihat')
assert(!employees.includes('photoUrlToken'), 'Foto pegawai tidak boleh membuat URL baru setiap 4 menit')
assert(auth.includes('clearSignedUrlCache()'), 'Cache URL privat harus dibuang saat sesi berubah')
for (const repository of repositories) {
  assert(repository.includes('cachedSignedUrl'), 'Semua jalur preview utama harus memakai cache signed URL')
}
assert(repositories.every((repository) => repository.includes("cacheControl: '31536000'")), 'Upload objek immutable harus mengaktifkan cache jangka panjang')

console.log('Resource optimization: polling, signed URL cache, session isolation, and immutable object caching passed.')
