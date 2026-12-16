import assert from 'node:assert/strict'
import {
  currentWeekStart,
  defaultWeekStartForMonth,
  isWeekStart,
  pontianakToday,
  weekEndDate,
  weekLabel,
  weekMonth,
  weekStartForDate,
  weeksForMonth,
} from './inspectionWeek.js'

assert.equal(weekStartForDate('2026-12-16'), '2026-12-14', 'Rabu masuk pekan Senin 14 Desember')
assert.equal(weekStartForDate('2026-12-14'), '2026-12-14', 'Senin tetap awal pekan')
assert.equal(weekStartForDate('2026-12-13'), '2026-12-07', 'Minggu masuk pekan sebelumnya')
assert.equal(weekEndDate('2026-12-14'), '2026-12-20', 'Pekan berakhir Minggu')
assert.equal(weekMonth('2026-11-30'), '2026-12', 'Pekan lintas bulan dimiliki bulan Kamis')
assert.deepEqual(weeksForMonth('2026-12'), ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'])
assert.deepEqual(weeksForMonth('2026-11'), ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'])
assert.equal(weekLabel('2026-12-07'), '7–13 Desember 2026', 'Label pekan dalam satu bulan')
assert.equal(weekLabel('2026-11-30'), '30 November–6 Desember 2026', 'Label pekan lintas bulan')
assert.equal(weekLabel('2026-12-28'), '28 Desember 2026–3 Januari 2027', 'Label pekan lintas tahun')
assert.equal(isWeekStart('2026-12-14'), true)
assert.equal(isWeekStart('2026-12-15'), false, 'Selasa bukan awal pekan')
assert.equal(currentWeekStart('2026-12-16'), '2026-12-14')
assert.equal(defaultWeekStartForMonth('2026-12', '2026-12-16'), '2026-12-14', 'Bulan berjalan memilih pekan berjalan')
assert.equal(defaultWeekStartForMonth('2026-11', '2026-12-16'), '2026-11-02', 'Bulan lampau memilih pekan pertama')
assert.equal(pontianakToday().length, 10)

console.log('Inspection week helper tests passed.')
