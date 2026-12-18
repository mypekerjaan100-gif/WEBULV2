import assert from 'node:assert/strict'
import {
  TOOL_ISSUE_ACTIONS,
  availableToolIssueActions,
  nextToolIssueAction,
  toolIssueReadyForK3At,
  toolIssueStatus,
  toolIssueTimeline,
} from './toolIssueWorkflow.js'

const base = {
  id: 'issue-1',
  status: 'OPEN',
  opened_at: '2026-12-16T01:00:00Z',
  opened_by_name: 'Petugas K3',
  note: 'Lensa retak setelah inspeksi.',
  damage_photo_paths: ['damage.jpg'],
}

// Belum diverifikasi: hanya Koordinator ULP yang dapat bertindak.
assert.deepEqual(availableToolIssueActions(base, 'ulp'), ['VERIFY_DAMAGE'])
assert.deepEqual(availableToolIssueActions(base, 'area'), [], 'Area tidak boleh bertindak atas laporan belum diverifikasi')
assert.equal(nextToolIssueAction(base, 'ulp'), 'VERIFY_DAMAGE', 'Koordinator ULP harus memverifikasi kerusakan terlebih dahulu')
assert.equal(nextToolIssueAction(base, 'area'), null, 'Koordinator Area belum boleh bertindak sebelum verifikasi ULP')
assert.equal(toolIssueStatus(base), 'Menunggu verifikasi kerusakan oleh Koordinator ULP')
assert.equal(toolIssueReadyForK3At(base), null)

// Sudah diverifikasi tanpa jalur: ULP memilih selesaikan sendiri atau teruskan.
const verified = {
  ...base,
  damage_verified_at: '2026-12-16T01:10:00Z',
  damage_verified_by_name: 'Koordinator ULP A',
  damage_verification_note: 'Alat benar-benar rusak.',
}
assert.deepEqual(availableToolIssueActions(verified, 'ulp'), ['ULP_COMPLETE', 'FORWARD_AREA'])
assert.deepEqual(availableToolIssueActions(verified, 'area'), [], 'Verifikasi ULP belum membuka laporan ke Area')
assert.equal(nextToolIssueAction(verified, 'ulp'), 'ULP_COMPLETE', 'Aksi utama setelah verifikasi adalah menyelesaikan di ULP')
assert.equal(nextToolIssueAction(verified, 'area'), null)
assert.equal(toolIssueStatus(verified), 'Terverifikasi · pilih selesai di ULP atau teruskan ke Area')
assert.equal(toolIssueReadyForK3At(verified), null, 'K3 belum dapat mengonfirmasi sebelum ULP menyerahkan alat atau memilih jalur')

// Cabang ULP: selesai di ULP, tanpa persetujuan Area, lalu dikonfirmasi K3.
const ulpCompleted = {
  ...verified,
  workflow_route: 'ULP',
  ulp_local_completed_at: '2026-12-16T01:30:00Z',
  ulp_local_completed_by_name: 'Koordinator ULP A',
  ulp_local_completion_note: 'Pengganti tersedia dan diserahkan kepada K3.',
  ulp_local_photo_paths: ['local-handover.jpg'],
}
assert.deepEqual(availableToolIssueActions(ulpCompleted, 'ulp'), [], 'Tahap ULP selesai; menunggu K3')
assert.deepEqual(availableToolIssueActions(ulpCompleted, 'area'), [], 'Laporan jalur ULP tidak boleh tampil untuk Area')
assert.equal(toolIssueStatus(ulpCompleted), 'Penggantian selesai di ULP · menunggu konfirmasi K3')
assert.equal(toolIssueReadyForK3At(ulpCompleted), '2026-12-16T01:30:00Z', 'K3 siap konfirmasi setelah penyelesaian ULP')

const ulpTimeline = toolIssueTimeline(ulpCompleted)
assert.deepEqual(ulpTimeline.map((stage) => stage.key), [
  'reported', 'damage_verified', 'ulp_local_completed',
])
assert.equal(ulpTimeline[2].note, 'Pengganti tersedia dan diserahkan kepada K3.')
assert.deepEqual(ulpTimeline[2].photos, ['local-handover.jpg'])
assert.equal(ulpTimeline[2].byName, 'Koordinator ULP A')

const ulpResolved = {
  ...ulpCompleted,
  status: 'RESOLVED',
  resolved_at: '2026-12-16T02:00:00Z',
  resolved_by_name: 'Petugas K3',
  resolution_note: 'Alat pengganti diterima lengkap.',
  handover_photo_paths: ['k3-receipt.jpg'],
}
assert.equal(toolIssueStatus(ulpResolved), 'Selesai di ULP · alat pengganti sudah diterima K3')
const ulpResolvedStages = toolIssueTimeline(ulpResolved)
assert.equal(ulpResolvedStages.length, 4)
assert.equal(ulpResolvedStages.at(-1).title, 'Penerimaan akhir dikonfirmasi K3 · laporan selesai')
assert.equal(ulpResolvedStages.at(-1).note, 'Alat pengganti diterima lengkap.')
assert.deepEqual(ulpResolvedStages.at(-1).photos, ['k3-receipt.jpg'])

// Cabang Area: baru terbuka setelah diteruskan, lalu lima tahap Area–ULP–K3.
const routed = {
  ...verified,
  workflow_route: 'AREA',
  routed_to_area_at: '2026-12-16T01:15:00Z',
  routed_to_area_by_name: 'Koordinator ULP A',
  routing_note: 'Membutuhkan bantuan Koordinator Area.',
}
assert.deepEqual(availableToolIssueActions(routed, 'ulp'), [], 'Setelah diteruskan, ULP menunggu Area')
assert.deepEqual(availableToolIssueActions(routed, 'area'), ['AREA_APPROVE'])
assert.equal(toolIssueStatus(routed), 'Menunggu persetujuan penggantian oleh Koordinator Area')
assert.equal(toolIssueReadyForK3At(routed), null)

const approved = {
  ...routed,
  area_approved_at: '2026-12-16T01:20:00Z',
  area_approved_by_name: 'Koordinator Area',
  area_approval_note: 'Penggantian disetujui.',
}
assert.deepEqual(availableToolIssueActions(approved, 'area'), ['AREA_HANDOVER'])
assert.deepEqual(availableToolIssueActions(approved, 'ulp'), [])
assert.equal(nextToolIssueAction(approved, 'area'), 'AREA_HANDOVER', 'Persetujuan dan penyerahan harus terpisah')
assert.equal(toolIssueStatus(approved), 'Penggantian disetujui · menunggu penyerahan alat oleh Koordinator Area')

const areaHanded = {
  ...approved,
  area_handed_over_at: '2026-12-16T01:30:00Z',
  area_handed_over_by_name: 'Koordinator Area',
  area_handover_note: 'Diserahkan kepada Koordinator ULP.',
  area_handover_photo_paths: ['area-handover.jpg'],
}
assert.deepEqual(availableToolIssueActions(areaHanded, 'area'), [])
assert.deepEqual(availableToolIssueActions(areaHanded, 'ulp'), ['ULP_RECEIVE'])
assert.equal(toolIssueStatus(areaHanded), 'Menunggu Koordinator ULP mengonfirmasi penerimaan alat')
assert.equal(toolIssueReadyForK3At(areaHanded), null)

const received = {
  ...areaHanded,
  ulp_received_at: '2026-12-16T01:40:00Z',
  ulp_received_by_name: 'Koordinator ULP A',
  ulp_receipt_note: 'Diterima dalam kondisi lengkap.',
}
assert.deepEqual(availableToolIssueActions(received, 'ulp'), ['ULP_HANDOVER'])
assert.equal(toolIssueStatus(received), 'Alat diterima Koordinator ULP · menunggu penyerahan kepada K3')

const handedToK3 = {
  ...received,
  ulp_handed_over_at: '2026-12-16T01:50:00Z',
  ulp_handed_over_by_name: 'Koordinator ULP A',
  ulp_handover_note: 'Diserahkan kepada K3.',
  ulp_handover_photo_paths: ['ulp-handover.jpg'],
}
assert.deepEqual(availableToolIssueActions(handedToK3, 'ulp'), [], 'K3 yang harus melakukan konfirmasi akhir')
assert.deepEqual(availableToolIssueActions(handedToK3, 'area'), [])
assert.equal(toolIssueStatus(handedToK3), 'Menunggu konfirmasi penerimaan akhir oleh K3')
assert.equal(toolIssueReadyForK3At(handedToK3), '2026-12-16T01:50:00Z', 'K3 siap konfirmasi setelah penyerahan ULP')

const stages = toolIssueTimeline(handedToK3)
assert.equal(stages.length, 7, 'Tujuh tahap cabang Area harus ditampilkan lengkap')
assert.deepEqual(stages.map((stage) => stage.key), [
  'reported', 'damage_verified', 'routed_to_area', 'area_approved',
  'area_handed_over', 'ulp_received', 'ulp_handed_over',
])
assert.equal(stages[0].byName, 'Petugas K3')
assert.deepEqual(stages[0].photos, ['damage.jpg'])
assert.equal(stages[2].note, 'Membutuhkan bantuan Koordinator Area.')
assert.equal(stages[4].note, 'Diserahkan kepada Koordinator ULP.')
assert.deepEqual(stages[4].photos, ['area-handover.jpg'])
assert.equal(stages[6].note, 'Diserahkan kepada K3.')
assert.deepEqual(stages[6].photos, ['ulp-handover.jpg'])

const resolved = {
  ...handedToK3,
  status: 'RESOLVED',
  resolved_at: '2026-12-16T02:00:00Z',
  resolved_by_name: 'Petugas K3',
  resolution_note: 'Alat pengganti diterima lengkap.',
  handover_photo_paths: ['k3-receipt.jpg'],
}
assert.equal(toolIssueStatus(resolved), 'Selesai · alat pengganti sudah diterima K3')
const resolvedStages = toolIssueTimeline(resolved)
assert.equal(resolvedStages.length, 8)
assert.equal(resolvedStages.at(-1).title, 'Penerimaan akhir dikonfirmasi K3 · laporan selesai')
assert.equal(resolvedStages.at(-1).note, 'Alat pengganti diterima lengkap.')
assert.deepEqual(resolvedStages.at(-1).photos, ['k3-receipt.jpg'])

const legacy = {
  status: 'RESOLVED',
  opened_at: '2026-10-08T01:00:00Z',
  note: 'Kerusakan lama.',
  inspection_photo_paths: ['legacy-damage.jpg'],
  handover_verified_at: '2026-10-08T03:00:00Z',
  handover_verified_by_name: 'Koordinator ULP Lama',
  resolved_at: '2026-10-08T04:00:00Z',
  resolved_by_name: 'K3 Lama',
  resolution_note: 'Selesai dengan alur lama.',
  handover_photo_paths: ['legacy-handover.jpg'],
}
const legacyStages = toolIssueTimeline(legacy)
assert.deepEqual(legacyStages.map((stage) => stage.key), [
  'reported', 'legacy_verification', 'resolved',
], 'Riwayat lama dipertahankan tanpa mengisi tahap baru yang tidak pernah dicatat')
assert.equal(legacyStages[1].title, 'Verifikasi penyerahan (data lama)')
assert.deepEqual(legacyStages[0].photos, ['legacy-damage.jpg'])
assert.deepEqual(legacyStages[2].photos, ['legacy-handover.jpg'])

for (const [action, config] of Object.entries(TOOL_ISSUE_ACTIONS)) {
  assert(config.title && config.cardLabel && config.submit, `Label aksi ${action} harus lengkap`)
  assert(config.noteLabel && config.placeholder && config.help, `Petunjuk catatan ${action} harus jelas`)
  assert(config.timeLabel && config.minField, `Waktu minimum ${action} harus mengikuti tahap sebelumnya`)
}
assert.equal(TOOL_ISSUE_ACTIONS.ULP_COMPLETE.photos, true, 'Penyelesaian di ULP wajib foto bukti')
assert.equal(TOOL_ISSUE_ACTIONS.FORWARD_AREA.photos, false, 'Penerusan ke Area tidak memerlukan foto bukti')
assert.equal(TOOL_ISSUE_ACTIONS.AREA_HANDOVER.photos, true)
assert.equal(TOOL_ISSUE_ACTIONS.ULP_HANDOVER.photos, true)
assert.equal(TOOL_ISSUE_ACTIONS.VERIFY_DAMAGE.minField, 'opened_at')
assert.equal(TOOL_ISSUE_ACTIONS.ULP_COMPLETE.minField, 'damage_verified_at')
assert.equal(TOOL_ISSUE_ACTIONS.FORWARD_AREA.minField, 'damage_verified_at')
assert.equal(TOOL_ISSUE_ACTIONS.AREA_APPROVE.minField, 'routed_to_area_at')
assert.equal(TOOL_ISSUE_ACTIONS.AREA_HANDOVER.minField, 'area_approved_at')
assert.equal(TOOL_ISSUE_ACTIONS.ULP_HANDOVER.minField, 'ulp_received_at')
assert.equal(TOOL_ISSUE_ACTIONS.ULP_COMPLETE.cardLabel, 'Selesaikan di ULP')
assert.equal(TOOL_ISSUE_ACTIONS.FORWARD_AREA.cardLabel, 'Teruskan ke Area')

console.log('toolIssueWorkflow.test.js: route branches, statuses, actions, notes, evidence, and legacy timeline passed')
