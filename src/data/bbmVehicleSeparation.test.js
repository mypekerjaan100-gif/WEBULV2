import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261209120000_separate_bbm_vehicle_assignments.sql')
const repository = read('./bbmRepository.js')
const report = read('../components/sla/BbmReport.jsx')

assert(migration.includes('create table public.bbm_vehicles'), 'Penempatan BBM harus memiliki tabel mandiri')
assert.match(migration, /select\s+id,contract_id,up3_id,ulp_id,template_id,location_id,label/)
assert.match(migration, /source_prescribed_vehicle_id,created_at/)
assert(migration.includes('foreign key(vehicle_id) references public.bbm_vehicles(id)'), 'Ledger lama harus dialihkan menggunakan ID yang sama')
assert(migration.includes('from public.ops_prescribed_vehicles;'), 'Kendaraan lama harus disalin sebelum pemisahan')
assert(migration.includes('from public.bbm_vehicles v'), 'RPC BBM harus membaca penempatan baru')
assert(migration.includes("replace(definition,'public.ops_prescribed_vehicles','public.bbm_vehicles')"), 'Penyimpanan laporan harus dialihkan ke kendaraan BBM baru')
assert(migration.includes('bbm_private.can_manage_ulp'), 'Admin ULP harus dibatasi ke ULP sendiri')
assert(repository.includes("rpc('bbm_create_vehicle'"), 'Repository harus menyediakan pembuatan kendaraan BBM')
assert(repository.includes("rpc('bbm_end_vehicle'"), 'Repository harus menyediakan akhir masa berlaku')
assert(report.includes('Kelola Kendaraan BBM'), 'UI BBM harus menyediakan tab pengelolaan kendaraan')

console.log('BBM vehicle separation: IDs and historical report links are preserved.')
