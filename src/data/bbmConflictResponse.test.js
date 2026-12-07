import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const repository = read('./bbmRepository.js')
const migration = read('../../supabase/migrations/20261207090000_bbm_conflict_response_no_error.sql')

assert(repository.includes('result?._conflict'), 'Repository harus mengenali respons konflik terstruktur')
assert(repository.includes('throw new Error(result._conflict_message'), 'Konflik harus tetap terlihat oleh pengguna')
assert(migration.includes("'_conflict', true"), 'RPC harus mengembalikan marker konflik')
assert(migration.includes('return public.ops_get_bbm_sheet'), 'Respons konflik harus membawa snapshot terbaru')
assert(!migration.includes("raise exception 'Laporan berubah. Muat ulang sebelum menyimpan.'"), 'Konflik revisi tidak boleh memenuhi log PostgreSQL dengan ERROR')
assert(migration.includes('p_expected_revision is distinct from coalesce(l.revision,0)'), 'Optimistic concurrency guard tidak boleh dihapus')

console.log('BBM conflict response: concurrency guard preserved without PostgreSQL error flood.')
