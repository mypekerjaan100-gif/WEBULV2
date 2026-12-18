import assert from 'node:assert/strict'
import { KEHADIRAN_DEMO_GROUPS } from './kehadiranDemoData.js'
import {
  canEditGroup,
  cloneKehadiranGroups,
  computeGroupKhkRows,
  computePersonKhk,
  filterGroupRows,
  filterKhkRows,
  monthDayHeaders,
  overtimePaidHours,
  restoreKehadiranGroups,
  serializeKehadiranState,
  summarizeKhkRows,
  visibleGroupsForAccess,
  workdayCount,
} from './kehadiranDomain.js'

const days = monthDayHeaders('2026-11')
assert.equal(days.length, 30)
assert.equal(days[0].day, 1)
assert.equal(days[0].weekday, 'MGU')
assert.equal(days[29].weekday, 'SEN')

assert.deepEqual(
  [0, 4, 8, 16, 24, 28, 32, 40, 64].map(overtimePaidHours),
  [0, 7.5, 15.5, 31.5, 47.5, 55.5, 63.5, 79.5, 127.5],
)

assert.equal(workdayCount(['P', 'S', 'M', 'SP', 'L', 'Sakit', 'PGC', '']), 4)

// Rumus inti: 22 hari standar, 23 hari absensi, 2 PGC, 1 PGS, 1 Sakit, 1 Cuti.
const synthetic = computePersonKhk({
  attendance: [
    ...Array(23).fill('P'), 'Sakit', 'Cuti', 'L', 'L', 'L',
  ],
  replacements: ['PGC', 'PGC', 'PGS'],
}, { stdDays: 22, shiftHours: 8, rate: 100000 })
assert.equal(synthetic.attDays, 23)
assert.equal(synthetic.attHours, 184)
assert.equal(synthetic.pgc, 2)
assert.equal(synthetic.pgs, 1)
assert.equal(synthetic.sick, 1)
assert.equal(synthetic.leave, 1)
assert.equal(synthetic.permit, 0)
assert.equal(synthetic.totalAbsence, 2)
assert.equal(synthetic.excessDays, 3)
assert.equal(synthetic.kjkHours, 24)
assert.equal(synthetic.paidHours, 47.5)
assert.equal(synthetic.amount, 4750000)
assert.equal(synthetic.scheduleKhkDays, 0.75)
assert.equal(synthetic.scheduleKjkHours, 6)
assert.equal(synthetic.schedulePaidHours, 11.5)

// PGI/PGS tidak menambah KHK (hanya PGC).
const withPgiPgs = computePersonKhk({
  attendance: [...Array(22).fill('S'), 'L', 'L'],
  replacements: ['PGI', 'PGS'],
}, { stdDays: 22, shiftHours: 8, rate: 10000 })
assert.equal(withPgiPgs.attDays, 22)
assert.equal(withPgiPgs.pgc, 0)
assert.equal(withPgiPgs.pgi, 1)
assert.equal(withPgiPgs.pgs, 1)
assert.equal(withPgiPgs.excessDays, 0)
assert.equal(withPgiPgs.amount, 0)

// Shift 12 jam: semua hari absensi dikali 12, kelebihan 4 jam = 0,5 hari.
const shift12 = computePersonKhk({
  attendance: [...Array(15).fill('P'), ...Array(15).fill('L')],
  replacements: [],
}, { stdDays: 22, shiftHours: 12, rate: 20000 })
assert.equal(shift12.attHours, 180)
assert.equal(shift12.excessDays, 0.5)
assert.equal(shift12.kjkHours, 4)
assert.equal(shift12.paidHours, 7.5)

// Data contoh harus sama dengan nilai cache Form KHK (kecuali Risno yang stale di file).
const groups = KEHADIRAN_DEMO_GROUPS
const allKhk = groups.flatMap(computeGroupKhkRows)
assert.equal(allKhk.length, 261)
const byName = (name) => allKhk.find((row) => row.name === name)
const heny = byName('Heny Sari')
assert.equal(heny.result.attDays, 23)
assert.equal(heny.result.excessDays, 1)
assert.equal(heny.result.paidHours, 15.5)
assert.equal(heny.result.scheduleKhkDays, 1)
assert.equal(Math.round(heny.result.amount), 331684)

const randy = byName('Randy Ramadhan')
assert.equal(randy.result.pgc, 2)
assert.equal(randy.result.excessDays, 3)
assert.equal(randy.result.paidHours, 47.5)
assert.equal(randy.result.scheduleKhkDays, 1)
assert.equal(Math.round(randy.result.scheduleAmount), 325865)

const feriyadi = byName('FERIYADI')
assert.equal(feriyadi.result.pgs, 1)
assert.equal(feriyadi.result.pgc, 2)
assert.equal(feriyadi.result.excessDays, 3)
assert.equal(feriyadi.result.scheduleKhkDays, 1)

const splitRowPerson = byName('SAM AN')
assert.equal(splitRowPerson.result.attDays, 30)
assert.equal(splitRowPerson.result.excessDays, 8)

const summary = summarizeKhkRows(allKhk)
assert.equal(summary.people, 261)
assert.equal(summary.pgc, 156)
assert.equal(summary.pgs, 41)
assert.equal(summary.pgi, 4)
assert.ok(Math.abs(summary.amount - 99656909.20231222) < 0.01)
assert.ok(Math.abs(summary.scheduleAmount - 66757641.38150287) < 0.01)

// Akses dan scoping.
const ulpGroups = visibleGroupsForAccess(groups, 'admin-ulp', 'ulp-4')
assert.deepEqual(ulpGroups.map((group) => group.id), ['ulp-4'])
assert.equal(canEditGroup(ulpGroups[0], 'admin-ulp', 'ulp-4'), true)
assert.equal(canEditGroup(ulpGroups[0], 'admin-ulp', 'ulp-4', true), false)
assert.equal(visibleGroupsForAccess(groups, 'admin-up3').length, 8)
const up3Bs = groups.find((group) => group.id === 'up3-bs')
const ulpBengkayang = groups.find((group) => group.id === 'ulp-4')
assert.equal(canEditGroup(up3Bs, 'admin-up3'), true)
assert.equal(canEditGroup(ulpBengkayang, 'admin-up3'), false)
assert.equal(canEditGroup(ulpBengkayang, 'admin-up3', null, true), false)
assert.equal(canEditGroup(ulpBengkayang, 'super'), true)

// Filter pencarian dan pemulihan state lokal.
assert.ok(filterGroupRows(ulpBengkayang, 'RUDIS').some((row) => row.name === 'RUDIS'))
assert.ok(filterGroupRows(ulpBengkayang, '8519006SKW').some((row) => row.name === 'RUDIS'))
assert.equal(filterGroupRows(ulpBengkayang, 'tidak-ada').length, 0)
assert.ok(filterKhkRows(allKhk, 'Randy').some((row) => row.name === 'Randy Ramadhan'))

const cloned = cloneKehadiranGroups([up3Bs])
const serialized = serializeKehadiranState(cloned)
serialized.groups[0].rows[0].attendance[0] = 'TK'
serialized.groups[0].rows[0].attendance[1] = 'PGC'
const restored = restoreKehadiranGroups([up3Bs], serialized)[0]
assert.equal(restored.rows[0].attendance[0], up3Bs.rows[0].attendance[0], 'TK tidak boleh masuk state')
assert.equal(restored.rows[0].attendance[1], 'PGC')

console.log('Kehadiran domain: formulas, Excel KHK cache, access scope, and local state passed.')
