import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

let passed = 0
function assert(condition, message) {
  if (!condition) throw new Error(message)
  passed += 1
}

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

function functionBody(sql, name) {
  const start = sql.indexOf(`create or replace function public.${name}`)
  assert(start >= 0, `Function ${name} tidak ditemukan`)
  const end = sql.indexOf('\n$$;', start)
  assert(end > start, `Body function ${name} tidak lengkap`)
  return sql.slice(start, end)
}

// Migrasi final mengembalikan aturan awal batas pengajuan dan menambahkan
// penghapusan draf kedaluwarsa yang belum pernah diajukan.
const migration = read('../../supabase/migrations/20261223033917_restore_expired_draft_rule_with_delete.sql')

const enforce = functionBody(migration, 'enforce_overtime_initial_deadline_l6')
const oldDraftBranch = enforce.indexOf("old.status = 'DRAFT'")
const newDraftBranch = enforce.indexOf("new.status = 'DRAFT'")
assert(oldDraftBranch >= 0 && newDraftBranch > oldDraftBranch, 'Validasi harus mengecek draf lama lalu tanggal baru')
assert(/resolve_overtime_initial_deadline\(\s*old\.contract_id/.test(enforce), 'Validasi draf lama harus memakai tanggal lama')
assert(/resolve_overtime_initial_deadline\(\s*new\.contract_id/.test(enforce), 'Validasi draf baru harus memakai tanggal baru')
assert(enforce.includes('Draft Lembur sudah kedaluwarsa'), 'Penolakan perubahan draf kedaluwarsa hilang')
assert(enforce.includes('Pilih tanggal lembur yang masih berada dalam batas H+%'), 'Penolakan tanggal baru lewat batas hilang')

const expire = functionBody(migration, 'expire_overtime_initial_drafts_l6')
assert(expire.includes("set status = 'CLOSED'"), 'Expire harus menutup draf')
assert(expire.includes("closure_reason = 'EXPIRED'"), 'Expire harus mengisi closure_reason EXPIRED')
assert(expire.includes("activity.status = 'DRAFT'"), 'Expire hanya untuk aktivitas DRAFT')
assert(expire.includes('coalesce(activity.submission_count, 0) = 0'), 'Expire hanya untuk draf yang belum pernah diajukan')
assert(expire.includes('resolve_overtime_initial_deadline('), 'Expire harus memeriksa deadline efektif')
assert(expire.includes('auth_can_manage_overtime_scope('), 'Expire harus dibatasi scope pengguna')
assert(!expire.includes('return 0;'), 'Expire tidak boleh menjadi no-op')

const alias = functionBody(migration, 'expire_overtime_initial_drafts_l5')
assert(alias.includes('expire_overtime_initial_drafts_l6('), 'Alias L5 harus mendelegasikan fungsi canonical L6')

const softDelete = functionBody(migration, 'soft_delete_overtime_activity')
assert(softDelete.includes('v_is_expired_initial'), 'Soft-delete harus mengenali draf kedaluwarsa')
assert(softDelete.includes("v_activity.status = 'CLOSED'"), 'Soft-delete harus memeriksa status CLOSED')
assert(softDelete.includes("v_activity.closure_reason = 'EXPIRED'"), 'Soft-delete harus memeriksa closure_reason EXPIRED')
assert(softDelete.includes('coalesce(v_activity.submission_count, 0) = 0'), 'Soft-delete draf kedaluwarsa harus mensyaratkan belum pernah diajukan')
assert(softDelete.includes('auth_can_mutate_overtime_replacement_l2'), 'Soft-delete harus memeriksa scope replacement')
assert(softDelete.includes('auth_can_mutate_overtime_work_l3'), 'Soft-delete harus memeriksa scope work')
assert(softDelete.includes("approval_status = 'APPROVED'"), 'Soft-delete harus menolak jika ada peserta APPROVED')
assert(softDelete.includes('and not v_is_expired_initial'), 'Status final selain draf kedaluwarsa harus tetap ditolak')

const guard = functionBody(migration, 'guard_soft_deleted_overtime_activity')
assert(guard.includes('v_is_expired_initial'), 'Guard harus mengenali draf kedaluwarsa')
assert(guard.includes("old.status = 'CLOSED'"), 'Guard harus memeriksa status CLOSED')
assert(guard.includes("old.closure_reason = 'EXPIRED'"), 'Guard harus memeriksa closure_reason EXPIRED')
assert(guard.includes('coalesce(old.submission_count, 0) = 0'), 'Guard harus mensyaratkan draf belum pernah diajukan')
assert(guard.includes("approval_status = 'APPROVED'"), 'Guard harus menolak jika ada peserta APPROVED')
assert(guard.includes('and not v_is_expired_initial'), 'Guard harus menolak status final lain')

// UI: draf WORK yang aktivitasnya sudah CLOSED ditampilkan kedaluwarsa,
// dapat dihapus sebagai satu aktivitas, dan tidak menawarkan Lanjutkan Draft.
const component = read('../components/sla/SLALembur.jsx')
assert(component.includes("if (record.status === 'CLOSED' && record.entryStatus === 'DRAFT') return 'CLOSED'"), 'Status draf WORK kedaluwarsa harus dipetakan ke CLOSED')
assert(component.includes("record.closureReason === 'EXPIRED'"), 'Deteksi draf kedaluwarsa pengganti harus memakai closureReason EXPIRED')
assert(component.includes('Number(record.rejectionCount ?? 0) === 0'), 'Draf pengganti yang pernah diajukan tidak boleh dianggap draf awal')
assert(component.includes('|| recordIsExpiredInitialDraft(record)'), 'Tombol hapus harus mencakup draf kedaluwarsa')
assert(component.includes('await softDeleteOvertimeActivity(deleteTarget.id, reason)'), 'Hapus draf kedaluwarsa harus memanggil soft-delete aktivitas')
assert(component.includes("? 'Hapus Draft' : 'Hapus Peserta'"), 'Label tombol hapus draf kedaluwarsa hilang')
assert(component.includes("'Hapus Draft Lembur'"), 'Judul dialog hapus draf kedaluwarsa hilang')
assert(component.includes('const formReadOnly = activeInitialExpired || activeRevisionExpired'), 'Form draf kedaluwarsa harus kembali read-only')
assert(!component.includes('Ubah Tanggal Lembur ke tanggal'), 'Instruksi mengubah tanggal draf kedaluwarsa harus dihapus')

const page = read('../pages/sla/SLAPelayananTeknikPage.jsx')
assert(page.includes('await expireInitialOvertimeDrafts({'), 'Daftar Lembur harus menunggu sinkronisasi expire sebelum memuat data')
assert(page.includes('// Sinkronkan draf yang melewati batas sebelum daftar ditampilkan.'), 'Komentar sinkronisasi expire hilang')

console.log(`Overtime expired draft delete contract tests passed: ${passed}`)
