import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261214200000_coordinator_ulp_read_modules.sql')
const app = read('../App.jsx')
const page = read('../pages/sla/SLAPelayananTeknikPage.jsx')
const overtime = read('../components/sla/SLALembur.jsx')

assert(migration.includes("'CUSTOM_KOORDINATOR_ULP'"), 'Role Koordinator ULP hilang')
assert(migration.includes("'{lembur}'") && migration.includes("'{bbm}'"), 'Menu Lembur dan BBM wajib aktif')
assert(migration.includes("'overtime.read','bbm.read','alat.read','alat.issue.verify'"), 'Permission wajib tidak lengkap')
assert(migration.includes('m.operational_unit_id=p_ulp_id'), 'Akses harus dibatasi ke ULP penugasan')
assert(migration.includes("not p_write"), 'Akses BBM Koordinator ULP harus hanya baca')
assert(migration.includes('bbm_private.can_manage_ulp') && !migration.includes("m.contract_role in ('ADMIN_ULP','CUSTOM_KOORDINATOR_ULP')\n      and m.status='ACTIVE'\n      and p_write"), 'Hak tulis tidak boleh diberikan')
assert(migration.includes('revoke all on function public.enforce_coordinator_required_menus()'), 'Fungsi trigger internal tidak boleh dapat dipanggil pengguna')
assert(app.includes('isCustomCoordinatorUlp || customCanView(\'bbm\')'), 'Menu BBM Koordinator ULP harus terlihat')
assert(page.includes('isCustomCoordinatorUlp ? selectedUnitUuid : null'), 'BBM harus memakai scope ULP sendiri')
assert(page.includes('canWrite={isAdminUlp}'), 'Hak tulis BBM tetap khusus Admin ULP')
assert(page.includes('isCustomCoordinatorArea || isCustomCoordinatorUlp'), 'Daftar kendaraan harus tersedia hanya-baca')
assert(page.includes("const lemburUnitUuid = role === 'ulp'"), 'Lembur harus memakai scope ULP akun')
assert(page.includes('canMutate={canMutateLembur}'), 'Mode baca Lembur harus diteruskan')
assert(overtime.includes("scope {unitId ? 'ULP' : 'UP3'}"), 'Label mode baca harus menampilkan scope ULP')

console.log('Coordinator ULP modules: scoped read-only Lembur, BBM, and tool access passed.')
