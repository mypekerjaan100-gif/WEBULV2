import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const migration = readFileSync(
  fileURLToPath(new URL('../../supabase/migrations/20261216140000_ignore_archived_tool_issues_in_condition_report.sql', import.meta.url)),
  'utf8',
)
assert.ok(migration.includes('create or replace function public.ops_get_vehicle_condition_report('), 'Fungsi laporan kondisi bulanan hilang')
assert.ok(migration.includes("and i.status <> 'ARCHIVED'"), 'Laporan arsip harus dikecualikan dari hitungan Rusak')
assert.ok(migration.includes('and i.opened_at<v_end and (i.resolved_at is null or i.resolved_at>=v_end)'), 'Aturan carryover kerusakan aktif harus dipertahankan')
assert.ok(migration.includes("h.status='RESOLVED' and h.resolved_at>=v_start and h.resolved_at<v_end"), 'Serah terima pengganti tetap dihitung pada bulannya')
assert.ok(migration.includes("then 'non_compliant' else 'compliant' end"), 'Status rekap tetap dihitung dari kondisi aktif')

console.log('Archived tool issues condition report test passed.')
