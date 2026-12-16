import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261216160000_overtime_correction_admin_ulp.sql')
const component = read('../components/sla/SLALembur.jsx')

assert.ok(migration.includes("cm.contract_role = 'ADMIN_ULP'"), 'Admin ULP harus dikenali sebagai pelaksana koreksi')
assert.ok(migration.includes('cm.contract_id = a.contract_id'), 'Koreksi Admin ULP harus dibatasi pada kontrak terkait')
assert.ok(migration.includes('cm.operational_up3_id = a.up3_id'), 'Koreksi Admin ULP harus dibatasi pada UP3 terkait')
assert.ok(migration.includes('cm.operational_unit_id = a.unit_id'), 'Koreksi Admin ULP harus dibatasi pada ULP sendiri')
assert.ok(migration.includes("cm.status = 'ACTIVE'"), 'Keanggotaan Admin ULP harus aktif')
assert.ok(migration.includes("cm.effective_from <= current_date"), 'Keanggotaan Admin ULP harus berlaku pada tanggal berjalan')
assert.ok(migration.includes("cm.effective_to is null or current_date < cm.effective_to"), 'Keanggotaan Admin ULP yang berakhir harus ditolak')
assert.ok(migration.includes("v_activity.status <> 'SUBMITTED'"), 'Admin ULP hanya boleh mengoreksi pengajuan yang menunggu persetujuan')
assert.ok(migration.includes("e.approval_status = 'APPROVED'"), 'Koreksi harus dikunci bila sudah ada peserta yang disetujui')
assert.ok(migration.includes('Hanya Super Admin atau Admin ULP pada ULP terkait'), 'Pesan otorisasi koreksi Admin ULP harus jelas')
assert.ok(migration.includes('execute v_def'), 'Patch fungsi koreksi harus diterapkan')

assert.ok(component.includes('if (!isAdminUlp || !canMutate) return false'), 'UI harus memeriksa hak Admin ULP')
assert.ok(component.includes('record.unitId !== unitId'), 'UI harus membatasi koreksi pada ULP Admin ULP')
assert.ok(component.includes("recordReviewStatus(record) !== 'SUBMITTED' || record.status !== 'SUBMITTED'"), 'UI harus membatasi pada status Menunggu Approval')
assert.ok(component.includes('recordReviewStatus(row) === \'APPROVED\' || row.approvalStatus === \'APPROVED\''), 'UI harus mengunci bila peserta lain sudah disetujui')
assert.ok(component.includes("isSuperAdmin ? 'SUPER ADMIN' : 'ADMIN ULP'"), 'Modal koreksi harus menyesuaikan peran')
assert.ok(component.includes('Admin ULP hanya dapat mengoreksi pengajuan berstatus Menunggu Approval di ULP sendiri'), 'Peringatan Admin ULP harus jelas')

console.log('Admin ULP overtime correction rules test passed.')
