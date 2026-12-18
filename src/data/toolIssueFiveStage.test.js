import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261214190000_tool_issue_five_stage_handover.sql')
const bindingFix = read('../../supabase/migrations/20261214191000_fix_tool_workflow_note_binding.sql')
const clarification = read('../../supabase/migrations/20261216090000_clarify_tool_issue_workflow.sql')
const minuteGuard = read('../../supabase/migrations/20261216091000_tool_issue_minute_future_guard.sql')
const localResolution = read('../../supabase/migrations/20261218042034_tool_issue_ulp_local_resolution.sql')
const workflow = read('./toolIssueWorkflow.js')
const timeline = read('../components/sla/ToolIssueTimeline.jsx')
const coordinator = read('../components/sla/CoordinatorToolIssues.jsx')
const matrix = read('../components/sla/UlpToolInspectionMatrix.jsx')
const panel = read('../components/sla/UlpToolUnitPanel.jsx')
const report = read('../components/sla/UlpConditionReport.jsx')
const page = read('../pages/sla/SLAPelayananTeknikPage.jsx')
const repository = read('./toolInspectionRepository.js')
const previewGuard = read('../lib/previewWriteGuard.js')

// Tahap Area lama tetap kompatibel.
for (const field of [
  'damage_verified_at', 'area_approved_at', 'area_handed_over_at',
  'ulp_received_at', 'ulp_handed_over_at',
]) assert(migration.includes(field), `Tahap ${field} hilang`)

// Kolom dan aturan cabang baru.
for (const field of [
  'workflow_route', 'routed_to_area_at', 'routed_to_area_by', 'routing_note',
  'ulp_local_completed_at', 'ulp_local_completed_by', 'ulp_local_completion_note', 'ulp_local_photo_paths',
]) assert(localResolution.includes(field), `Kolom cabang ${field} hilang`)

for (const action of [
  'VERIFY_DAMAGE', 'ULP_COMPLETE', 'FORWARD_AREA',
  'AREA_APPROVE', 'AREA_HANDOVER', 'ULP_RECEIVE', 'ULP_HANDOVER',
]) {
  assert(localResolution.includes(`v_action = '${action}'`), `Aksi ${action} hilang dari RPC`)
  assert(workflow.includes(`${action}: {`), `Konfigurasi aksi ${action} hilang`)
}
for (const action of [
  'VERIFY_DAMAGE', 'AREA_APPROVE', 'AREA_HANDOVER', 'ULP_RECEIVE', 'ULP_HANDOVER',
]) assert(migration.includes(`action='${action}'`), `Aksi lama ${action} hilang`)

assert(migration.includes("'alat.issue.area'"), 'Izin Koordinator Area hilang')
assert(migration.includes('old.ulp_handed_over_at is null'), 'K3 tidak boleh menutup sebelum penyerahan ULP')
assert(migration.includes('ops_tool_validate_photo_paths'), 'Bukti penyerahan harus divalidasi server')
assert(localResolution.includes('ops_tool_validate_photo_paths'), 'Bukti penyelesaian/penyerahan harus divalidasi server')
assert(localResolution.includes("set workflow_route = 'AREA'"), 'Penerusan ke Area harus menyimpan jalur')
assert(localResolution.includes("set workflow_route = 'ULP'"), 'Penyelesaian ULP harus menyimpan jalur')
assert(localResolution.includes("tool_issue_route_choice"), 'Constraint pilihan jalur hilang')
assert(localResolution.includes('disable trigger trg_ops_tool_issues_guard')
  && localResolution.includes('enable trigger trg_ops_tool_issues_guard'), 'Trigger guard harus dilepas sementara saat backfill lalu aktif kembali')
assert(localResolution.includes('workflow_route is null') && localResolution.includes('area_approved_at is not null'), 'Backfill laporan Area lama harus mempertahankan jalur Area')

// Guard Area/ULP dan konfirmasi akhir K3.
assert(localResolution.includes("old.workflow_route is null and new.workflow_route = 'AREA'"), 'Guard harus membatasi pemilihan jalur Area ke Koordinator ULP')
assert(localResolution.includes("old.workflow_route is null and new.workflow_route = 'ULP'"), 'Guard harus membatasi pemilihan jalur ULP ke Koordinator ULP')
assert(localResolution.includes('Hanya K3 yang dapat mengonfirmasi penerimaan akhir'), 'Konfirmasi akhir hanya boleh oleh K3')
assert(localResolution.includes("when old.workflow_route = 'ULP' then old.ulp_local_completed_at"), 'Jalur ULP harus siap dikonfirmasi setelah penyelesaian ULP')
assert(localResolution.includes('else old.ulp_handed_over_at'), 'Jalur Area harus siap dikonfirmasi setelah penyerahan ULP ke K3')
assert(localResolution.includes('ops_tool_can_resolve_scope'), 'Guard konfirmasi akhir harus memakai scope K3')
assert(localResolution.includes("ops_tool_can_area_issue_scope"), 'RPC Area harus memakai gate khusus Koordinator Area')

// Filter akses Area diterapkan di database.
assert.match(localResolution, /area_access\s+and\s+i\.workflow_route = 'AREA'/i, 'Antrean Area hanya boleh memuat laporan berjalur Area')
assert.match(localResolution, /i\.workflow_route = 'AREA'[\s\S]{0,120}ops_tool_can_area_issue_scope/i, 'Detail laporan hanya boleh dibuka Area untuk laporan berjalur Area')
assert(localResolution.includes("area_only and metadata->>'workflow_route' is distinct from 'AREA'"), 'Bundle Area harus membuang laporan yang belum diteruskan ke Area')
assert(localResolution.includes("public.ops_tool_issue_workflow_json(i.id) || jsonb_build_object("), 'Antrean harus membawa metadata workflow lengkap')
assert(localResolution.includes('create index if not exists ops_tool_issues_area_queue_idx'), 'Index antrean Area hilang')
assert(localResolution.includes("set search_path = ''"), 'RPC security definer harus memakai search_path tetap')
assert(/revoke all on function public\.ops_get_tool_issue_workflow\(uuid\) from public, anon/i.test(localResolution), 'RPC detail tidak boleh dapat dipanggil oleh anon')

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
  'damage_verification_note', 'routing_note', 'ulp_local_completion_note',
  'area_approval_note', 'area_handover_note', 'ulp_receipt_note', 'ulp_handover_note',
]) assert(localResolution.includes(note), `Catatan tahap ${note} harus tersedia di data workflow`)
for (const actor of [
  'damage_verified_by_name', 'routed_to_area_by_name', 'ulp_local_completed_by_name',
  'area_approved_by_name', 'area_handed_over_by_name',
  'ulp_received_by_name', 'ulp_handed_over_by_name', 'resolved_by_name',
]) assert(localResolution.includes(actor), `Nama pelaku ${actor} harus tersedia`)
for (const photo of [
  'damage_photo_paths', 'ulp_local_photo_paths', 'area_handover_photo_paths',
  'ulp_handover_photo_paths', 'handover_photo_paths',
]) assert(localResolution.includes(photo), `Bukti tahap ${photo} harus tersedia`)
assert(localResolution.includes('ops_tool_issue_workflow_json'), 'Helper metadata workflow harus dipakai')
assert(localResolution.includes('h || metadata'), 'Riwayat selesai harus membawa metadata tahap lengkap')

// UI memakai satu sumber status, aksi, dan timeline.
for (const label of [
  'Menunggu verifikasi kerusakan oleh Koordinator ULP',
  'Terverifikasi · pilih selesai di ULP atau teruskan ke Area',
  'Penggantian selesai di ULP · menunggu konfirmasi K3',
  'Menunggu persetujuan penggantian oleh Koordinator Area',
  'Penggantian disetujui · menunggu penyerahan alat oleh Koordinator Area',
  'Menunggu Koordinator ULP mengonfirmasi penerimaan alat',
  'Alat diterima Koordinator ULP · menunggu penyerahan kepada K3',
  'Menunggu konfirmasi penerimaan akhir oleh K3',
  'Selesai di ULP · alat pengganti sudah diterima K3',
  'Selesai · alat pengganti sudah diterima K3',
]) assert(workflow.includes(label), `Status alur hilang: ${label}`)
assert(workflow.includes('Kerusakan dilaporkan K3'), 'Judul tahap laporan hilang')
assert(workflow.includes('Laporan diteruskan ke Koordinator Area'), 'Judul tahap penerusan Area hilang')
assert(workflow.includes('Penggantian diselesaikan ULP dan diserahkan kepada K3'), 'Judul tahap penyelesaian ULP hilang')
assert(workflow.includes('Alat pengganti diserahkan Koordinator Area kepada Koordinator ULP'), 'Judul penyerahan Area hilang')
assert(workflow.includes('Alat pengganti diserahkan Koordinator ULP kepada K3'), 'Judul penyerahan ULP hilang')
assert(workflow.includes('Penerimaan akhir dikonfirmasi K3 · laporan selesai'), 'Judul konfirmasi akhir hilang')
assert(workflow.includes('Verifikasi penyerahan (data lama)'), 'Riwayat verifikasi lama harus dipertahankan')
assert(workflow.includes('photos: issue.ulp_local_photo_paths'), 'Bukti penyelesaian ULP harus tampil per tahap')
assert(workflow.includes('photos: issue.area_handover_photo_paths'), 'Bukti penyerahan Area harus tampil per tahap')
assert(workflow.includes('photos: issue.ulp_handover_photo_paths'), 'Bukti penyerahan ULP harus tampil per tahap')
assert(workflow.includes('photos: issue.handover_photo_paths'), 'Bukti penerimaan akhir harus tampil per tahap')
assert(workflow.includes('export function availableToolIssueActions'), 'Daftar aksi cabang hilang')
assert(workflow.includes('export function toolIssueReadyForK3At'), 'Helper kesiapan konfirmasi K3 hilang')
assert(timeline.includes('toolIssueTimeline') && timeline.includes('stage.note') && timeline.includes('stage.photos'), 'Timeline harus menampilkan catatan dan bukti tiap tahap')
assert(timeline.includes('oleh {stage.byName}'), 'Timeline harus menampilkan pelaku tahap')

assert(coordinator.includes('TOOL_ISSUE_ACTIONS') && coordinator.includes('availableToolIssueActions'), 'Panel koordinator harus memakai definisi aksi bersama')
assert(coordinator.includes('Selesaikan di ULP') && coordinator.includes('Teruskan ke Area'), 'Panel ULP harus menawarkan dua pilihan cabang')
assert(
  coordinator.includes('toolIssuesForScope(rows, {')
    && coordinator.includes('vehicleId: vehicleId || null,')
    && coordinator.includes('mode,'),
  'Panel koordinator harus memfilter scope ULP/kendaraan dan jalur Area',
)
assert(coordinator.includes('ToolIssueTimeline'), 'Kartu laporan harus menampilkan timeline tahap')
assert(coordinator.includes('required placeholder={config?.placeholder'), 'Form tahap harus mewajibkan catatan dengan petunjuk')
assert(coordinator.includes('minTime') && coordinator.includes('config?.minField'), 'Waktu minimum harus mengikuti tahap sebelumnya')
assert(coordinator.includes('PhotoPicker'), 'Form penyerahan harus menyediakan unggah bukti')
assert(coordinator.includes('Tidak ada laporan kerusakan terbuka'), 'Kosong koordinator harus memakai istilah laporan kerusakan')

assert(matrix.includes('toolIssueStatus') && matrix.includes('ToolIssueTimeline'), 'Matriks K3 harus memakai status dan timeline bersama')
assert(matrix.includes('toolIssueReadyForK3At(issue)'), 'Tombol K3 harus memakai kesiapan jalur ULP/Area')
assert(matrix.includes('toolIssueReadyForK3At(editor.asset.open_issue)'), 'Form K3 harus memakai kesiapan jalur ULP/Area')
assert(matrix.includes('Konfirmasi Penerimaan'), 'Aksi konfirmasi akhir K3 hilang')
assert(matrix.includes('setelah Anda menerima alat pengganti dari Koordinator ULP'), 'Petunjuk arah penerimaan K3 harus benar')
assert(!matrix.includes('penyerahan dari K3 ke ULP'), 'Arah penyerahan lama yang terbalik harus dihapus')
assert(matrix.includes('penyelesaian ULP maupun bantuan Area'), 'Form K3 harus menjelaskan kedua jalur')
assert(panel.includes('toolIssueStatus') && panel.includes('ToolIssueTimeline'), 'Panel unit harus memakai status dan timeline bersama')
assert(panel.includes('toolIssueReadyForK3At(issue)'), 'Panel unit harus memakai kesiapan jalur ULP/Area')
assert(panel.includes('setelah Anda menerima alat pengganti dari Koordinator ULP'), 'Panel konfirmasi harus menjelaskan arah penerimaan')
assert(panel.includes('penyelesaian ULP maupun bantuan Area'), 'Panel K3 harus menjelaskan kedua jalur')
assert(report.includes('toolIssueStatus'), 'Ringkasan laporan terbuka harus menampilkan status tahap')
assert(report.includes('setelah K3 mengonfirmasi alat diterima'), 'Petunjuk laporan harus menjelaskan konfirmasi akhir K3')
assert(report.includes('Koordinator Area menyetujui dan menyerahkan alat'), 'Alur Area harus dijelaskan pada halaman')
assert(report.includes('mode={issueWorkflowRole}') && report.includes('vehicleId={selectedVehicleId}'), 'Panel workflow harus menerima mode dan kendaraan terpilih')
assert(page.includes("canResolveIssue={isCustomK3 && customCanEdit('alat_kendaraan')}"), 'Konfirmasi akhir di UI hanya untuk K3')
assert(page.includes("issueWorkflowRole={isCustomCoordinatorArea ? 'area' : isCustomCoordinatorUlp ? 'ulp' : null}"), 'Mode panel harus mengikuti role Koordinator Area/ULP')
assert(repository.includes("rpc('ops_advance_tool_issue'"), 'Repository alur issue hilang')
assert(!repository.includes("rpc('ops_get_tool_issue_workflow'"), 'Bundle tidak boleh memanggil workflow per issue (N+1)')
assert(previewGuard.includes('approve|advance|reject'), 'RPC tahapan issue harus diblokir saat pratinjau')

console.log('Tool issue workflow: Area/ULP branches, database filter, roles, sequence, notes, evidence, and final confirmation passed.')
