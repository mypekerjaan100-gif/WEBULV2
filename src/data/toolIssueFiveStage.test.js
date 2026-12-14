import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261214190000_tool_issue_five_stage_handover.sql')
const bindingFix = read('../../supabase/migrations/20261214191000_fix_tool_workflow_note_binding.sql')
const coordinator = read('../components/sla/CoordinatorToolIssues.jsx')
const matrix = read('../components/sla/UlpToolInspectionMatrix.jsx')
const repository = read('./toolInspectionRepository.js')
const previewGuard = read('../lib/previewWriteGuard.js')

for (const field of [
  'damage_verified_at', 'area_approved_at', 'area_handed_over_at',
  'ulp_received_at', 'ulp_handed_over_at',
]) assert(migration.includes(field), `Tahap ${field} hilang`)
for (const action of [
  'VERIFY_DAMAGE', 'AREA_APPROVE', 'AREA_HANDOVER', 'ULP_RECEIVE', 'ULP_HANDOVER',
]) assert(migration.includes(`action='${action}'`), `Aksi ${action} hilang`)

assert(migration.includes("'alat.issue.area'"), 'Izin Koordinator Area hilang')
assert(migration.includes('old.ulp_handed_over_at is null'), 'K3 tidak boleh menutup sebelum penyerahan ULP')
assert(migration.includes('ops_tool_validate_photo_paths'), 'Bukti penyerahan harus divalidasi server')
assert(migration.includes("status='RESOLVED'"), 'Konfirmasi akhir harus menutup issue')
assert(bindingFix.includes("'=note','=v_note'"), 'Variabel catatan RPC harus bebas ambiguitas kolom')
assert(repository.includes("rpc('ops_advance_tool_issue'"), 'Repository alur issue hilang')
assert(coordinator.includes("mode === 'area'"), 'UI Koordinator Area hilang')
assert(coordinator.includes("mode === 'ulp'") || coordinator.includes("mode = 'ulp'"), 'UI Koordinator ULP hilang')
assert(coordinator.includes('PhotoPicker') && coordinator.includes('EvidenceThumbs'), 'Bukti penyerahan harus tersedia')
assert(matrix.includes('issue.ulp_handed_over_at'), 'K3 harus menunggu penyerahan Koordinator ULP')
assert(matrix.includes('Konfirmasi Diterima'), 'Aksi konfirmasi akhir K3 hilang')
assert(previewGuard.includes('approve|advance|reject'), 'RPC tahapan issue harus diblokir saat pratinjau')

console.log('Tool issue five-stage workflow: roles, sequence, evidence, and final confirmation passed.')
