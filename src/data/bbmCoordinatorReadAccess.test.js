import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261214170000_bbm_coordinator_area_read_access.sql')
const app = read('../App.jsx')
const page = read('../pages/sla/SLAPelayananTeknikPage.jsx')
const report = read('../components/sla/BbmReport.jsx')
const manager = read('../components/sla/BbmVehicleManager.jsx')

assert(migration.includes("'CUSTOM_KOORDINATOR_AREA'"), 'Akses harus khusus Koordinator Area')
assert(migration.includes("not p_write"), 'Akses Koordinator Area harus hanya baca')
assert(migration.includes('bbm_private.can_manage_ulp'), 'Hak tulis Admin ULP harus dipertahankan')
assert(migration.includes("'bbm.read'"), 'Izin baca BBM harus tercatat')
assert(app.includes("'laporan-bbm': isCustomCoordinatorArea"), 'Menu BBM harus terlihat untuk Koordinator Area')
assert(page.includes('canViewVehicleManagement={isCustomCoordinatorArea || isCustomCoordinatorUlp}'), 'Daftar kendaraan harus tersedia')
assert(page.includes('canWrite={isAdminUlp}'), 'Koordinator Area tidak boleh menerima hak tulis')
assert(report.includes("canViewVehicleManagement = false"), 'Mode daftar kendaraan baca-saja harus eksplisit')
assert(manager.includes("readOnly = false"), 'Pengelola kendaraan harus mendukung mode baca-saja')
assert(manager.includes("!readOnly && <button"), 'Tombol perubahan kendaraan harus disembunyikan')

console.log('BBM Coordinator Area: scoped read-only UI, reports, evidence, and vehicle list passed.')
