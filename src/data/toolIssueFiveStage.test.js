import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261214190000_tool_issue_five_stage_handover.sql')
const bindingFix = read('../../supabase/migrations/20261214191000_fix_tool_workflow_note_binding.sql')
const clarification = read('../../supabase/migrations/20261216090000_clarify_tool_issue_workflow.sql')
const minuteGuard = read('../../supabase/migrations/20261216091000_tool_issue_minute_future_guard.sql')
const workflow = read('./toolIssueWorkflow.js')
const timeline = read('../components/sla/ToolIssueTimeline.jsx')
const coordinator = read('../components/sla/CoordinatorToolIssues.jsx')
const matrix = read('../components/sla/UlpToolInspectionMatrix.jsx')
const panel = read('../components/sla/UlpToolUnitPanel.jsx')
const report = read('../components/sla/UlpConditionReport.jsx')
const page = read('../pages/sla/SLAPelayananTeknikPage.jsx')
const repository = read('./toolInspectionRepository.js')
const previewGuard = read('../lib/previewWriteGuard.js')

for (const field of [
  'damage_verified_at', 'area_approved_at', 'area_handed_over_at',
  'ulp_received_at', 'ulp_handed_over_at',
]) assert(migration.includes(field), `Tahap ${field} hilang`)
for (const action of [
  'VERIFY_DAMAGE', 'AREA_APPROVE', 'AREA_HANDOVER', 'ULP_RECEIVE', 'ULP_HANDOVER',
]) {
  assert(migration.includes(`action='${action}'`), `Aksi ${action} hilang`)
  assert(workflow.includes(`${action}: {`), `Konfigurasi aksi ${action} hilang`)
}

assert(migration.includes("'alat.issue.area'"), 'Izin Koordinator Area hilang')
assert(migration.includes('old.ulp_handed_over_at is null'), 'K3 tidak boleh menutup sebelum penyerahan ULP')
assert(migration.includes('ops_tool_validate_photo_paths'), 'Bukti penyerahan harus divalidasi server')
assert(migration.includes("status='RESOLVED'"), 'Konfirmasi akhir harus menutup issue')
assert(bindingFix.includes("'=note','=v_note'"), 'Variabel catatan RPC harus bebas ambiguitas kolom')

// Validasi server diperketat dan keterangan tahap konsisten.
assert(clarification.includes("r.code='CUSTOM_K3'"), 'Konfirmasi akhir harus khusus role K3')
assert(!clarification.includes('public.auth_is_super_admin()'), 'Super Admin tidak boleh lagi menjadi pengecualian konfirmasi akhir')
assert(clarification.includes("if v_note='' then raise exception 'Catatan tahap wajib diisi'"), 'Catatan tahap harus wajib di server')
assert(clarification.includes("Catatan penerimaan akhir wajib diisi"), 'Catatan penerimaan akhir harus wajib di server')
assert(clarification.includes("date_trunc('minute',p_occurred_at)"), 'Urutan waktu harus memakai presisi menit formulir')
assert(clarification.includes("date_trunc('minute',p_resolved_at)"), 'Waktu konfirmasi akhir harus dibandingkan per menit')
assert(minuteGuard.includes("date_trunc(''minute'',p_occurred_at)>date_trunc(''minute'',now())"), 'Waktu menit berjalan tidak boleh ditolak karena selisih detik')
assert(minuteGuard.includes("date_trunc(''minute'',p_resolved_at)>date_trunc(''minute'',now())"), 'Waktu konfirmasi menit berjalan harus toleran selisih detik')
for (const note of [
  'damage_verification_note', 'area_approval_note', 'area_handover_note', 'ulp_receipt_note', 'ulp_handover_note',
]) assert(clarification.includes(note), `Catatan tahap ${note} harus tersedia di data workflow`)
for (const actor of [
  'damage_verified_by_name', 'area_approved_by_name', 'area_handed_over_by_name',
  'ulp_received_by_name', 'ulp_handed_over_by_name', 'resolved_by_name',
]) assert(clarification.includes(actor), `Nama pelaku ${actor} harus tersedia`)
for (const photo of [
  'damage_photo_paths', 'area_handover_photo_paths', 'ulp_handover_photo_paths', 'handover_photo_paths',
]) assert(clarification.includes(photo), `Bukti tahap ${photo} harus tersedia`)
assert(clarification.includes('ops_tool_issue_workflow_json'), 'Helper metadata workflow harus dipakai')
assert(clarification.includes('h||metadata'), 'Riwayat selesai harus membawa metadata tahap lengkap')
assert(clarification.includes('o||metadata'), 'Daftar laporan terbuka harus membawa metadata tahap lengkap')

// UI memakai satu sumber status, aksi, dan timeline.
for (const label of [
  'Menunggu verifikasi kerusakan oleh Koordinator ULP',
  'Menunggu persetujuan penggantian oleh Koordinator Area',
  'Penggantian disetujui · menunggu penyerahan alat oleh Koordinator Area',
  'Menunggu Koordinator ULP mengonfirmasi penerimaan alat',
  'Alat diterima Koordinator ULP · menunggu penyerahan kepada K3',
  'Menunggu konfirmasi penerimaan akhir oleh K3',
  'Selesai · alat pengganti sudah diterima K3',
]) assert(workflow.includes(label), `Status alur hilang: ${label}`)
assert(workflow.includes('Kerusakan dilaporkan K3'), 'Judul tahap laporan hilang')
assert(workflow.includes('Alat pengganti diserahkan Koordinator Area kepada Koordinator ULP'), 'Judul penyerahan Area hilang')
assert(workflow.includes('Alat pengganti diserahkan Koordinator ULP kepada K3'), 'Judul penyerahan ULP hilang')
assert(workflow.includes('Penerimaan akhir dikonfirmasi K3 · laporan selesai'), 'Judul konfirmasi akhir hilang')
assert(workflow.includes('Verifikasi penyerahan (data lama)'), 'Riwayat verifikasi lama harus dipertahankan')
assert(workflow.includes('photos: issue.area_handover_photo_paths'), 'Bukti penyerahan Area harus tampil per tahap')
assert(workflow.includes('photos: issue.ulp_handover_photo_paths'), 'Bukti penyerahan ULP harus tampil per tahap')
assert(workflow.includes('photos: issue.handover_photo_paths'), 'Bukti penerimaan akhir harus tampil per tahap')
assert(timeline.includes('toolIssueTimeline') && timeline.includes('stage.note') && timeline.includes('stage.photos'), 'Timeline harus menampilkan catatan dan bukti tiap tahap')
assert(timeline.includes('oleh {stage.byName}'), 'Timeline harus menampilkan pelaku tahap')

assert(coordinator.includes('TOOL_ISSUE_ACTIONS') && coordinator.includes('nextToolIssueAction'), 'Panel koordinator harus memakai definisi aksi bersama')
assert(coordinator.includes('toolIssuesForScope(rows, { ulpId: ulpId || null, vehicleId: vehicleId || null })'), 'Koordinator Area melihat seluruh UP3 di halaman awal dan hanya scope terpilih saat ULP/kendaraan dibuka')
assert(coordinator.includes('ToolIssueTimeline'), 'Kartu laporan harus menampilkan timeline tahap')
assert(coordinator.includes('required placeholder={config?.placeholder'), 'Form tahap harus mewajibkan catatan dengan petunjuk')
assert(coordinator.includes('minTime') && coordinator.includes('config?.minField'), 'Waktu minimum harus mengikuti tahap sebelumnya')
assert(coordinator.includes('PhotoPicker'), 'Form penyerahan harus menyediakan unggah bukti')
assert(coordinator.includes('Tidak ada laporan kerusakan terbuka'), 'Kosong koordinator harus memakai istilah laporan kerusakan')

assert(matrix.includes('toolIssueStatus') && matrix.includes('ToolIssueTimeline'), 'Matriks K3 harus memakai status dan timeline bersama')
assert(matrix.includes('issue.ulp_handed_over_at'), 'K3 harus menunggu penyerahan Koordinator ULP')
assert(matrix.includes('Konfirmasi Penerimaan'), 'Aksi konfirmasi akhir K3 hilang')
assert(matrix.includes('setelah Anda menerima alat pengganti dari Koordinator ULP'), 'Petunjuk arah penerimaan K3 harus benar')
assert(!matrix.includes('penyerahan dari K3 ke ULP'), 'Arah penyerahan lama yang terbalik harus dihapus')
assert(matrix.includes('min={editor.asset.open_issue?.ulp_handed_over_at'), 'Waktu minimum konfirmasi K3 harus mengikuti penyerahan ULP')
assert(panel.includes('toolIssueStatus') && panel.includes('ToolIssueTimeline'), 'Panel unit harus memakai status dan timeline bersama')
assert(panel.includes('setelah Anda menerima alat pengganti dari Koordinator ULP'), 'Panel konfirmasi harus menjelaskan arah penerimaan')
assert(panel.includes('min={resolveTarget?.ulp_handed_over_at'), 'Panel konfirmasi harus memakai waktu minimum penyerahan ULP')
assert(report.includes('toolIssueStatus'), 'Ringkasan laporan terbuka harus menampilkan status tahap')
assert(report.includes('setelah K3 mengonfirmasi alat diterima'), 'Petunjuk laporan harus menjelaskan konfirmasi akhir K3')
assert(report.includes('Koordinator Area menyetujui dan menyerahkan alat'), 'Alur lima tahap harus dijelaskan pada halaman')
assert(page.includes("canResolveIssue={isCustomK3 && customCanEdit('alat_kendaraan')}"), 'Konfirmasi akhir di UI hanya untuk K3')
assert(repository.includes("rpc('ops_advance_tool_issue'"), 'Repository alur issue hilang')
assert(!repository.includes("rpc('ops_get_tool_issue_workflow'"), 'Bundle tidak boleh memanggil workflow per issue (N+1)')
assert(previewGuard.includes('approve|advance|reject'), 'RPC tahapan issue harus diblokir saat pratinjau')

console.log('Tool issue five-stage workflow: roles, sequence, notes, evidence, and final confirmation passed.')
