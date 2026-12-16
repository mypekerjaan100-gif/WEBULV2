import assert from 'node:assert/strict'
import {
  currentRangeStart,
  defaultRangeStartForMonth,
  isRangeStart,
  isRangeStartForMonth,
  pontianakToday,
  rangeEndDate,
  rangeLabel,
  rangeMonth,
  rangeStartForDate,
  rangesForMonth,
} from './inspectionRange.js'

assert.equal(rangeStartForDate('2026-12-01'), '2026-12-01', 'Tanggal 1 masuk rentang 1–7')
assert.equal(rangeStartForDate('2026-12-07'), '2026-12-01', 'Tanggal 7 masih rentang 1–7')
assert.equal(rangeStartForDate('2026-12-08'), '2026-12-08', 'Tanggal 8 memulai rentang berikutnya')
assert.equal(rangeStartForDate('2026-12-16'), '2026-12-15', 'Tanggal 16 masuk rentang 15–21')
assert.equal(rangeStartForDate('2026-12-31'), '2026-12-29', 'Tanggal 31 masuk rentang 29–akhir bulan')
assert.equal(pontianakToday().length, 10)
assert.equal(currentRangeStart('2026-12-16'), '2026-12-15')

assert.equal(rangeEndDate('2026-12-01'), '2026-12-07')
assert.equal(rangeEndDate('2026-12-29'), '2026-12-31', 'Rentang terakhir berakhir di akhir bulan 31 hari')
assert.equal(rangeEndDate('2026-11-29'), '2026-11-30', 'Rentang terakhir berakhir di akhir bulan 30 hari')
assert.equal(rangeEndDate('2026-02-22'), '2026-02-28', 'Rentang terakhir berakhir di akhir Februari 2026')
assert.equal(rangeEndDate('2028-02-22'), '2028-02-28', 'Rentang 22–28 tetap berakhir tanggal 28')
assert.equal(rangeEndDate('2028-02-29'), '2028-02-29', 'Februari kabisat memiliki rentang 29')
assert.equal(rangeMonth('2026-12-01'), '2026-12')

assert.deepEqual(rangesForMonth('2026-12'), ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'])
assert.deepEqual(rangesForMonth('2026-11'), ['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29'])
assert.deepEqual(rangesForMonth('2026-02'), ['2026-02-01', '2026-02-08', '2026-02-15', '2026-02-22'], 'Februari 28 hari hanya empat rentang')
assert.deepEqual(rangesForMonth('2028-02'), ['2028-02-01', '2028-02-08', '2028-02-15', '2028-02-22', '2028-02-29'], 'Februari kabisat memiliki lima rentang')

assert.equal(rangeLabel('2026-12-01'), '1–7 Desember 2026', 'Label rentang dalam bulan')
assert.equal(rangeLabel('2026-12-29'), '29–31 Desember 2026', 'Label rentang akhir bulan Desember')
assert.equal(rangeLabel('2026-11-29'), '29–30 November 2026', 'Label rentang akhir bulan November')
assert.equal(rangeLabel('2028-02-29'), '29 Februari 2028', 'Label satu hari pada Februari kabisat')

assert.equal(isRangeStart('2026-12-01'), true)
assert.equal(isRangeStart('2026-12-08'), true)
assert.equal(isRangeStart('2026-12-14'), false, 'Tanggal 14 bukan awal rentang')
assert.equal(isRangeStartForMonth('2026-12-15', '2026-12'), true)
assert.equal(isRangeStartForMonth('2026-11-29', '2026-12'), false, 'Rentang bulan lain tidak boleh dipakai di bulan terpilih')
assert.equal(defaultRangeStartForMonth('2026-12', '2026-12-16'), '2026-12-15', 'Bulan berjalan memilih rentang yang memuat hari ini')
assert.equal(defaultRangeStartForMonth('2026-11', '2026-12-16'), '2026-11-01', 'Bulan lampau memilih rentang pertama')
assert.equal(defaultRangeStartForMonth('2027-01', '2026-12-16'), '2027-01-01', 'Bulan mendatang memilih rentang pertama')

console.log('Inspection date range helper tests passed.')
