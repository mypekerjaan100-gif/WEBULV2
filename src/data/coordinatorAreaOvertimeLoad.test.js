import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261216121000_optimize_employee_scope_auth_plpgsql.sql')
const priorMigration = read('../../supabase/migrations/20261216120000_optimize_employee_scope_auth.sql')
const repository = read('./employeeRepository.js')

assert(priorMigration.includes('create or replace function public.auth_can_access_operational_scope'), 'Fungsi scope operasional hilang')
assert(priorMigration.includes('create or replace function public.auth_can_read_employee'), 'Fungsi baca pegawai hilang')
assert(priorMigration.includes("p.code in ('sla.read', 'variable_cost.read', 'overtime.read', 'alat.read')"), 'Daftar izin baca scope harus dipertahankan')
assert(migration.includes('language plpgsql'), 'Fungsi scope harus memakai PL/pgSQL agar plan-nya di-cache')
assert(migration.includes('if public.auth_has_management_operational_scope(p_contract_id, p_up3_id, p_unit_id) then'), 'Cabang manajemen harus dievaluasi berurutan')
assert(migration.includes('return exists ('), 'Cabang izin custom harus short-circuit setelah cabang sebelumnya')
assert(migration.includes('from public.employee_unit_history euh'), 'Pembacaan pegawai harus memakai riwayat unit aktif')
assert(migration.includes('and public.auth_can_access_operational_scope('), 'Pembacaan pegawai harus tetap dibatasi scope operasional')

assert(repository.includes('const HISTORY_EMPLOYEE_CHUNK = 100'), 'Permintaan riwayat pegawai harus dipecah per 100 UUID')
assert(repository.includes('async function fetchHistoryRows(table, employeeIds)'), 'Helper permintaan riwayat pegawai hilang')
assert(repository.includes("fetchHistoryRows('employee_unit_history', employeeIds)"), 'Riwayat unit harus memakai helper chunk')
assert(repository.includes("fetchHistoryRows('employee_position_history', employeeIds)"), 'Riwayat jabatan harus memakai helper chunk')
assert(repository.includes("fetchHistoryRows('employee_status_history', employeeIds)"), 'Riwayat status harus memakai helper chunk')
assert(repository.includes("fetchHistoryRows('employee_hourly_rate_history', employeeIds)"), 'Riwayat tarif harus memakai helper chunk')
assert(repository.includes("fetchHistoryRows('employee_work_location_history', employeeIds)"), 'Riwayat lokasi harus memakai helper chunk')
assert(!repository.includes(".from('employee_unit_history').select('*').in('employee_id', employeeIds)"), 'URL daftar UUID panjang tidak boleh dikirim langsung')

console.log('Coordinator Area overtime load: scoped employee auth performance and chunked history requests passed.')
