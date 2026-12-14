import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261214173000_coordinator_area_overtime_read.sql')
const page = read('../pages/sla/SLAPelayananTeknikPage.jsx')

assert(migration.includes("'CUSTOM_KOORDINATOR_AREA'"), 'Izin harus diberikan kepada Koordinator Area')
assert(migration.includes("'{lembur}'") && migration.includes('\'"read"\''), 'Menu Lembur harus hanya lihat')
assert(migration.includes("p.code='overtime.read'"), 'Role harus mendapat izin baca lembur')
assert(migration.includes("r.role_level='UP3'"), 'Izin harus mencakup semua ULP dalam UP3')
assert(migration.includes('cm.operational_up3_id=p_up3_id'), 'Batas UP3 wajib ditegakkan')
assert(page.includes('canMutate={canMutateLembur}'), 'UI harus memakai satu gate perubahan')
assert(page.includes('if (canMutateLembur) {'), 'Pembaca tidak boleh menjalankan kedaluwarsa draft')

console.log('Coordinator Area overtime: UP3-scoped read-only access passed.')
