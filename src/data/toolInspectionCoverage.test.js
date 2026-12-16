import assert from 'node:assert/strict'
import {
  assetPeriodCoverage,
  inspectionMonthBounds,
  inspectionRangeBounds,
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

// Rentang tanggal tetap di dalam bulan, memakai batas hari WIB/Pontianak.
const firstWeekRange = inspectionRangeBounds('2026-12-01')
assert.equal(firstWeekRange.start.toISOString(), '2026-11-30T17:00:00.000Z', 'Awal 1–7 Desember mengikuti WIB')
assert.equal(firstWeekRange.end.toISOString(), '2026-12-07T17:00:00.000Z', 'Akhir 1–7 Desember adalah awal 8 Desember WIB')
assert.equal(firstWeekRange.rangeEnd, '2026-12-07')
const monthEndRange = inspectionRangeBounds('2026-12-29')
assert.equal(monthEndRange.rangeEnd, '2026-12-31', 'Rentang 29 berakhir di akhir bulan')
assert.equal(monthEndRange.end.toISOString(), '2026-12-31T17:00:00.000Z', 'Batas akhir Desember WIB')

const november30 = { inspected_at: '2026-11-30T16:59:00Z' } // 30 November 23.59 WIB
assert.equal(assetPeriodCoverage({ latest_inspection: november30 }, '2026-12', '2026-12-01').covered, false, 'Inspeksi 30 November tidak boleh masuk Desember 1–7')
assert.equal(assetPeriodCoverage({ latest_inspection: november30 }, '2026-11', '2026-11-29').covered, true, 'Inspeksi 30 November tetap masuk November 29–30')
const decemberFirst = { inspected_at: '2026-11-30T17:00:00Z' } // 1 Desember 00.00 WIB
assert.equal(assetPeriodCoverage({ latest_inspection: decemberFirst }, '2026-12', '2026-12-01').covered, true, 'Awal 1 Desember WIB masuk rentang 1–7')
assert.equal(assetPeriodCoverage({ latest_inspection: decemberFirst }, '2026-11', '2026-11-29').covered, false, 'Awal 1 Desember WIB tidak masuk November')
const decemberSeventh = { inspected_at: '2026-12-07T16:59:00Z' } // 7 Desember 23.59 WIB
assert.equal(assetPeriodCoverage({ latest_inspection: decemberSeventh }, '2026-12', '2026-12-01').covered, true, 'Akhir 7 Desember WIB masih rentang 1–7')
const decemberEighth = { inspected_at: '2026-12-07T17:00:00Z' } // 8 Desember 00.00 WIB
assert.equal(assetPeriodCoverage({ latest_inspection: decemberEighth }, '2026-12', '2026-12-01').covered, false, '8 Desember tidak masuk rentang 1–7')
assert.equal(assetPeriodCoverage({ latest_inspection: decemberEighth }, '2026-12', '2026-12-08').covered, true, '8 Desember masuk rentang 8–14')

const rangeHandover = assetPeriodCoverage({
  period_coverage: {
    present: true,
    inspected_in_period: false,
    handed_over_in_period: true,
    last_handover_at: '2026-12-05T03:00:00Z',
  },
}, '2026-12', '2026-12-01')
assert.equal(rangeHandover.covered, false, 'Serah terima tidak boleh dihitung sebagai inspeksi rentang tanggal')

const rangeSummary = summarizeAssetCoverage([
  { id: 'r1', period_coverage: { present: true, inspected_in_period: true, handed_over_in_period: false } },
  { id: 'r2', latest_inspection: november30 },
  { id: 'r3', latest_inspection: decemberFirst },
], '2026-12', '2026-12-01')
assert.equal(rangeSummary.total, 3)
assert.equal(rangeSummary.inspected, 2, 'Hanya inspeksi di dalam rentang yang dihitung selesai')
assert.equal(rangeSummary.uninspected, 1)
assert.equal(rangeSummary.rangeStart, '2026-12-01')

console.log('Tool inspection period coverage tests passed.')
