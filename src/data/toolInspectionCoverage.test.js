import assert from 'node:assert/strict'
import {
  assetPeriodCoverage,
  inspectionMonthBounds,
  summarizeAssetCoverage,
} from './toolInspectionCoverage.js'

const december = inspectionMonthBounds('2026-12')
assert.equal(december.start.toISOString(), '2026-11-30T17:00:00.000Z', 'Awal Desember mengikuti WIB/Pontianak')
assert.equal(december.end.toISOString(), '2026-12-31T17:00:00.000Z', 'Akhir Desember mengikuti WIB/Pontianak')

const serverInspected = assetPeriodCoverage({
  id: 'a1',
  period_coverage: {
    present: true,
    inspected_in_period: true,
    handed_over_in_period: false,
    last_inspection_at: '2026-12-05T02:00:00Z',
    last_handover_at: null,
  },
}, '2026-12')
assert.equal(serverInspected.covered, true, 'Inspeksi pada periode dihitung sudah diinspeksi')
assert.equal(serverInspected.source, 'inspection', 'Sumber cakupan inspeksi harus dikenali')

const serverHandover = assetPeriodCoverage({
  id: 'a2',
  period_coverage: {
    present: true,
    inspected_in_period: false,
    handed_over_in_period: true,
    last_inspection_at: null,
    last_handover_at: '2026-12-08T03:00:00Z',
  },
}, '2026-12')
assert.equal(serverHandover.covered, true, 'Serah terima pengganti pada periode dihitung sudah diperiksa')
assert.equal(serverHandover.source, 'handover', 'Sumber cakupan serah terima harus dikenali')

const previousMonthInspection = assetPeriodCoverage({
  id: 'a3',
  latest_inspection: { inspected_at: '2026-11-20T03:00:00Z' },
}, '2026-12')
assert.equal(previousMonthInspection.covered, false, 'Inspeksi bulan sebelumnya tidak boleh dihitung untuk Desember')

const novemberInspection = assetPeriodCoverage({
  id: 'a3',
  latest_inspection: { inspected_at: '2026-11-20T03:00:00Z' },
}, '2026-11')
assert.equal(novemberInspection.covered, true, 'Inspeksi November dihitung untuk periode November')

const previousHandover = assetPeriodCoverage({
  id: 'a4',
  handover: { resolved_at: '2026-11-02T03:00:00Z' },
}, '2026-12')
assert.equal(previousHandover.covered, false, 'Serah terima bulan sebelumnya tidak dihitung untuk Desember')

const notPresent = assetPeriodCoverage({
  id: 'a5',
  commissioned_at: '2026-12-10T03:00:00Z',
  period_coverage: { present: false, inspected_in_period: false, handed_over_in_period: false },
}, '2026-11')
assert.equal(notPresent.present, false, 'Unit yang belum ada pada akhir periode tidak dihitung')
assert.equal(notPresent.covered, false, 'Unit belum ada tidak dihitung sudah diinspeksi')

const summary = summarizeAssetCoverage([
  { id: 'u1', period_coverage: { present: true, inspected_in_period: true } },
  { id: 'u2', period_coverage: { present: true, inspected_in_period: false, handed_over_in_period: false } },
  { id: 'u3', period_coverage: { present: true, inspected_in_period: false, handed_over_in_period: true } },
  { id: 'u4', commissioned_at: '2026-12-10T00:00:00Z', latest_inspection: { inspected_at: '2026-11-01T00:00:00Z' } },
], '2026-11')
assert.equal(summary.total, 3, 'Total alat harus unit fisik yang ada pada periode')
assert.equal(summary.inspected, 2, 'Jumlah sudah diinspeksi harus mencakup inspeksi dan serah terima periode')
assert.equal(summary.uninspected, 1, 'Jumlah belum diinspeksi harus sisa total')

console.log('Tool inspection period coverage tests passed.')
