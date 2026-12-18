import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const migration = readFileSync(
  fileURLToPath(new URL(
    '../../supabase/migrations/20261218040732_hide_unverified_tool_issues_from_area.sql',
    import.meta.url,
  )),
  'utf8',
)

assert.match(
  migration,
  /area_access\s+and\s+i\.damage_verified_at is not null/i,
  'Antrean Area harus mensyaratkan verifikasi Koordinator ULP',
)
assert.match(
  migration,
  /area_only and metadata->>'damage_verified_at' is null/i,
  'Bundle kendaraan Area harus membuang laporan yang belum diverifikasi',
)
assert.match(
  migration,
  /ops_tool_can_verify_issue_scope[\s\S]+ops_tool_can_resolve_scope[\s\S]+damage_verified_at is not null[\s\S]+ops_tool_can_area_issue_scope/i,
  'Detail laporan harus tetap tersedia untuk ULP/K3 dan hanya tersedia bagi Area setelah verifikasi',
)
assert.match(
  migration,
  /set search_path = ''/i,
  'RPC security definer harus memakai search_path tetap',
)
assert.match(
  migration,
  /revoke all on function public\.ops_get_tool_issue_workflow\(uuid\) from public, anon/i,
  'RPC detail tidak boleh dapat dipanggil oleh anon',
)

console.log('Tool issue Area queue security checks passed.')
