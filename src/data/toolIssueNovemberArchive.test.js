import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const migration = readFileSync(fileURLToPath(new URL(
  '../../supabase/migrations/20261214193000_archive_november_tool_trial_issues.sql',
  import.meta.url,
)), 'utf8')
const workflow = readFileSync(fileURLToPath(new URL(
  '../../supabase/migrations/20261214190000_tool_issue_five_stage_handover.sql',
  import.meta.url,
)), 'utf8')

assert(migration.includes("status in ('OPEN','RESOLVED','ARCHIVED')"), 'Status arsip harus eksplisit')
assert(migration.includes("target_count<>14"), 'Jumlah target November harus dilindungi')
assert(migration.includes("inspection.period_month=date '2026-11-01'"), 'Arsip harus terbatas November 2026')
assert(migration.includes("and i.status='OPEN'"), 'Kasus selesai tidak boleh diubah')
assert(migration.includes("archive_reason='Data uji coba implementasi November 2026'"), 'Alasan audit wajib disimpan')
assert(migration.includes('disable trigger trg_ops_tool_issues_guard')
  && migration.includes('enable trigger trg_ops_tool_issues_guard'), 'Trigger harus selalu dipulihkan dalam transaksi')
assert(!migration.match(/delete\s+from\s+public\.ops_tool_issues/i), 'Issue dan bukti tidak boleh dihapus')
assert(workflow.includes("i.status='OPEN'"), 'Antrean hanya boleh menampilkan issue terbuka')

console.log('November tool trial issues: guarded archive without deletion passed.')
