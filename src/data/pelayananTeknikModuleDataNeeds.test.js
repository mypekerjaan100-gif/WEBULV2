import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { pelayananTeknikModuleDataNeeds } from './pelayananTeknikModuleDataNeeds.js'

for (const moduleId of ['kendaraan-ulp', 'sla', 'variable-cost', 'laporan-bbm', 'pengaturan-sla', 'master-penandatangan']) {
  const needs = pelayananTeknikModuleDataNeeds(moduleId)
  assert.equal(needs.employees, false, `${moduleId} tidak boleh memuat pegawai`)
  assert.equal(needs.locations, false, `${moduleId} tidak boleh memuat lokasi`)
  assert.equal(needs.changeRequests, false, `${moduleId} tidak boleh memuat pengajuan perubahan`)
  assert.equal(needs.positions, false, `${moduleId} tidak boleh memuat jabatan`)
  assert.equal(needs.pensionPolicies, false, `${moduleId} tidak boleh memuat kebijakan pensiun`)
  assert.equal(needs.pollEmployees, false, `${moduleId} tidak boleh polling pegawai`)
}
for (const moduleId of ['lembur', 'database-pegawai']) {
  const needs = pelayananTeknikModuleDataNeeds(moduleId)
  assert.equal(needs.employees && needs.locations && needs.positions && needs.pollEmployees, true, `${moduleId} harus memuat data pegawai yang dibutuhkan`)
}
assert.equal(pelayananTeknikModuleDataNeeds('master-organisasi').employees, true, 'Master organisasi memakai referensi pegawai')
assert.equal(pelayananTeknikModuleDataNeeds('master-organisasi').locations, false, 'Master organisasi tidak memakai lokasi')
assert.equal(pelayananTeknikModuleDataNeeds('master-lokasi').changeRequests, true, 'Master lokasi memakai referensi pengajuan')
assert.equal(pelayananTeknikModuleDataNeeds('master-jabatan').positions, true, 'Master jabatan memuat posisi')
assert.equal(pelayananTeknikModuleDataNeeds('master-jabatan').employees, false, 'Master jabatan tidak perlu seluruh data pegawai')
assert.equal(pelayananTeknikModuleDataNeeds('database-pegawai').pensionPolicies, true, 'Database pegawai memuat kebijakan pensiun')

const page = readFileSync(fileURLToPath(new URL('../pages/sla/SLAPelayananTeknikPage.jsx', import.meta.url)), 'utf8')
assert.ok(page.includes('} = pelayananTeknikModuleDataNeeds(moduleId)'), 'Halaman harus memakai kebutuhan data per modul')
assert.ok(page.includes('if (!authUserId || !needsEmployeeData) return'), 'Pemuatan pegawai harus mengikuti kebutuhan modul')
assert.ok(page.includes('if (!authUserId || !needsLocationData) return'), 'Pemuatan lokasi harus mengikuti kebutuhan modul')
assert.ok(page.includes('if (!needsChangeRequests) return'), 'Pengajuan perubahan harus dimuat sesuai kebutuhan modul')
assert.ok(page.includes('if (!needsPensionPolicies) return'), 'Kebijakan pensiun harus dimuat sesuai kebutuhan modul')
assert.ok(page.includes('if (!authUserId || !needsEmployeePolling) return undefined'), 'Polling pegawai hanya untuk modul yang membutuhkannya')
assert.ok(page.includes('}, 300000)'), 'Interval polling tetap 5 menit')
assert.ok(page.includes("document.visibilityState === 'visible'"), 'Polling hanya berjalan saat tab terlihat')
assert.ok(page.includes('hasSensitiveRead: true') && page.includes('includeHourlyRates: true'), 'Field sensitif dan tarif tetap dimuat saat pegawai dibutuhkan')

console.log('Pelayanan Teknik module data needs tests passed.')
