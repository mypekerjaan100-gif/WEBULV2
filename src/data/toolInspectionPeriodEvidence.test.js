import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { assetPeriodEvidence } from './toolInspectionCoverage.js'

const serverAsset = {
  id: 'a1',
  latest_inspection: { inspected_at: '2026-11-08T01:50:00Z', photo_paths: ['november.jpg'], inspected_by_name: 'Petugas Lama' },
  period_coverage: {
    present: true,
    inspected_in_period: true,
    handed_over_in_period: false,
    inspection: {
      id: 'i1',
      inspected_at: '2026-12-08T01:50:00Z',
      photo_paths: ['desember-1.jpg', 'desember-2.jpg'],
      inspected_by_name: 'TAUFIKUR ROHMAN',
    },
  },
}
const desember = assetPeriodEvidence(serverAsset, '2026-12')
assert.deepEqual(desember.inspectionPhotoPaths, ['desember-1.jpg', 'desember-2.jpg'], 'Foto harus milik periode terpilih')
assert.equal(desember.inspection?.inspected_by_name, 'TAUFIKUR ROHMAN', 'Petugas inspeksi periode harus terbawa')

const november = assetPeriodEvidence({
  ...serverAsset,
  period_coverage: {
    present: true,
    inspected_in_period: false,
    handed_over_in_period: false,
  },
}, '2026-11')
assert.deepEqual(november.inspectionPhotoPaths, [], 'Foto periode lain tidak boleh dipakai untuk periode ini')

const fallback = assetPeriodEvidence({
  latest_inspection: { inspected_at: '2026-12-08T01:50:00Z', photo_paths: ['fallback.jpg'] },
}, '2026-12')
assert.deepEqual(fallback.inspectionPhotoPaths, ['fallback.jpg'], 'Fallback data lama tetap memakai batas periode')

const handover = assetPeriodEvidence({
  period_coverage: {
    present: true,
    inspected_in_period: false,
    handed_over_in_period: true,
    handover: { resolved_at: '2026-12-10T02:00:00Z', photo_paths: ['serah.jpg'] },
  },
}, '2026-12')
assert.deepEqual(handover.inspectionPhotoPaths, [], 'Serah terima tidak boleh dianggap foto inspeksi')
assert.deepEqual(handover.handoverPhotoPaths, ['serah.jpg'], 'Bukti serah terima periode tetap terpisah')

const rangeFallback = assetPeriodEvidence({
  latest_inspection: { inspected_at: '2026-11-30T16:59:00Z', photo_paths: ['november.jpg'] },
}, '2026-12', '2026-12-01')
assert.deepEqual(rangeFallback.inspectionPhotoPaths, [], 'Foto 30 November tidak boleh tampil pada rentang Desember 1–7')

const rangeFirstDecember = assetPeriodEvidence({
  latest_inspection: { inspected_at: '2026-11-30T17:00:00Z', photo_paths: ['desember-awal.jpg'] },
}, '2026-12', '2026-12-01')
assert.deepEqual(rangeFirstDecember.inspectionPhotoPaths, ['desember-awal.jpg'], 'Foto 1 Desember WIB tampil pada rentang 1–7')

const rangeServer = assetPeriodEvidence({
  period_coverage: {
    present: true,
    inspected_in_period: true,
    handed_over_in_period: true,
    inspection: { inspected_at: '2026-12-05T02:00:00Z', photo_paths: ['inspeksi.jpg'] },
    handover: { resolved_at: '2026-12-06T02:00:00Z', photo_paths: ['serah.jpg'] },
  },
}, '2026-12', '2026-12-01')
assert.deepEqual(rangeServer.inspectionPhotoPaths, ['inspeksi.jpg'], 'Bukti inspeksi rentang memakai data server')
assert.deepEqual(rangeServer.handoverPhotoPaths, ['serah.jpg'], 'Bukti serah terima tetap terpisah dari inspeksi')

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261216170000_tool_inspection_period_evidence.sql')
const rangeMigration = read('../../supabase/migrations/20261216190000_inspection_date_ranges.sql')
const matrix = read('../components/sla/UlpToolInspectionMatrix.jsx')
assert.ok(migration.includes("'inspection', (") && migration.includes("'photo_paths', i.photo_paths"), 'RPC harus mengirim bukti inspeksi periode')
assert.ok(migration.includes("'handover', case when v_can_view_issues then ("), 'Bukti serah terima harus dibatasi hak lihat issue')
assert.ok(rangeMigration.includes('ops_get_tool_inspection_range_coverage') && rangeMigration.includes("'photo_paths', i.photo_paths"), 'RPC rentang tanggal harus mengirim bukti inspeksi pada rentang')
assert.ok(rangeMigration.includes("'handover', case when v_can_view_issues then ("), 'Bukti serah terima rentang tetap dibatasi hak lihat issue')
assert.ok(rangeMigration.includes("extract(day from p_range_start) not in (1, 8, 15, 22, 29)"), 'Server harus menolak awal rentang di luar tanggal yang ditetapkan')
assert.ok(rangeMigration.includes("p_range_start::timestamp at time zone 'Asia/Pontianak'"), 'Batas awal rentang harus memakai WIB/Pontianak')
assert.ok(matrix.includes('Foto inspeksi tidak tersedia.'), 'Keterangan foto tidak tersedia harus ada')
assert.ok(matrix.includes('periodEvidence?.inspectionPhotoPaths'), 'Tab unit harus memakai foto periode')
assert.ok(matrix.includes('periodEvidence?.handoverPhotoPaths'), 'Tab umur & bukti harus memakai bukti serah terima periode')
assert.ok(matrix.includes('Foto inspeksi{periodLabel'), 'Label foto inspeksi harus menyebut periode')

console.log('Tool inspection period evidence tests passed.')
