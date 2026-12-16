import assert from 'node:assert/strict'
import {
  TOOL_ISSUE_ACTIONS,
  nextToolIssueAction,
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

assert.equal(nextToolIssueAction(base, 'ulp'), 'VERIFY_DAMAGE', 'Koordinator ULP harus memverifikasi kerusakan terlebih dahulu')
assert.equal(nextToolIssueAction(base, 'area'), null, 'Koordinator Area belum boleh bertindak sebelum verifikasi ULP')
assert.equal(toolIssueStatus(base), 'Menunggu verifikasi kerusakan oleh Koordinator ULP')

const verified = {
  ...base,
  damage_verified_at: '2026-12-16T01:10:00Z',
  damage_verified_by_name: 'Koordinator ULP A',
  damage_verification_note: 'Alat benar-benar rusak.',
}
assert.equal(nextToolIssueAction(verified, 'ulp'), null, 'Koordinator ULP menunggu persetujuan Area')
assert.equal(nextToolIssueAction(verified, 'area'), 'AREA_APPROVE')
assert.equal(toolIssueStatus(verified), 'Menunggu persetujuan penggantian oleh Koordinator Area')

const approved = {
  ...verified,
  area_approved_at: '2026-12-16T01:20:00Z',
  area_approved_by_name: 'Koordinator Area',
  area_approval_note: 'Penggantian disetujui.',
}
assert.equal(nextToolIssueAction(approved, 'area'), 'AREA_HANDOVER', 'Persetujuan dan penyerahan harus terpisah')
assert.equal(nextToolIssueAction(approved, 'ulp'), null)
assert.equal(toolIssueStatus(approved), 'Penggantian disetujui · menunggu penyerahan alat oleh Koordinator Area')

const areaHanded = {
  ...approved,
  area_handed_over_at: '2026-12-16T01:30:00Z',
  area_handed_over_by_name: 'Koordinator Area',
  area_handover_note: 'Diserahkan kepada Koordinator ULP.',
  area_handover_photo_paths: ['area-handover.jpg'],
}
assert.equal(nextToolIssueAction(areaHanded, 'area'), null)
assert.equal(nextToolIssueAction(areaHanded, 'ulp'), 'ULP_RECEIVE')
assert.equal(toolIssueStatus(areaHanded), 'Menunggu Koordinator ULP mengonfirmasi penerimaan alat')

const received = {
  ...areaHanded,
  ulp_received_at: '2026-12-16T01:40:00Z',
  ulp_received_by_name: 'Koordinator ULP A',
  ulp_receipt_note: 'Diterima dalam kondisi lengkap.',
}
assert.equal(nextToolIssueAction(received, 'ulp'), 'ULP_HANDOVER', 'Penerimaan dan penyerahan ke K3 harus terpisah')
assert.equal(toolIssueStatus(received), 'Alat diterima Koordinator ULP · menunggu penyerahan kepada K3')

const handedToK3 = {
  ...received,
  ulp_handed_over_at: '2026-12-16T01:50:00Z',
  ulp_handed_over_by_name: 'Koordinator ULP A',
  ulp_handover_note: 'Diserahkan kepada K3.',
  ulp_handover_photo_paths: ['ulp-handover.jpg'],
}
assert.equal(nextToolIssueAction(handedToK3, 'ulp'), null, 'K3 yang harus melakukan konfirmasi akhir')
assert.equal(nextToolIssueAction(handedToK3, 'area'), null)
assert.equal(toolIssueStatus(handedToK3), 'Menunggu konfirmasi penerimaan akhir oleh K3')

const stages = toolIssueTimeline(handedToK3)
assert.equal(stages.length, 6, 'Enam tahap tercatat harus ditampilkan lengkap')
assert.deepEqual(stages.map((stage) => stage.key), [
  'reported', 'damage_verified', 'area_approved', 'area_handed_over', 'ulp_received', 'ulp_handed_over',
])
assert.equal(stages[0].byName, 'Petugas K3')
assert.deepEqual(stages[0].photos, ['damage.jpg'])
assert.equal(stages[3].note, 'Diserahkan kepada Koordinator ULP.')
assert.deepEqual(stages[3].photos, ['area-handover.jpg'])
assert.equal(stages[5].note, 'Diserahkan kepada K3.')
assert.deepEqual(stages[5].photos, ['ulp-handover.jpg'])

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
assert.equal(resolvedStages.length, 7)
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
assert.equal(TOOL_ISSUE_ACTIONS.AREA_HANDOVER.photos, true)
assert.equal(TOOL_ISSUE_ACTIONS.ULP_HANDOVER.photos, true)
assert.equal(TOOL_ISSUE_ACTIONS.VERIFY_DAMAGE.minField, 'opened_at')
assert.equal(TOOL_ISSUE_ACTIONS.AREA_HANDOVER.minField, 'area_approved_at')
assert.equal(TOOL_ISSUE_ACTIONS.ULP_HANDOVER.minField, 'ulp_received_at')

console.log('toolIssueWorkflow.test.js: status, five-stage actions, notes, evidence, and legacy timeline passed')
