import assert from 'node:assert/strict'
import {
  buildKehadiranGroupsFromPayload,
  canEditGroup,
  computeGroupKhkRows,
  computePersonKhk,
  filterGroupRows,
  filterKhkRows,
  formatMonthLabel,
  formatWorkLocation,
  monthDayHeaders,
  orderScheduleRows,
  overtimePaidHours,
  summarizeKhkRows,
  visibleGroupsForAccess,
  workdayCount,
} from './kehadiranDomain.js'

const days = monthDayHeaders('2026-11')
assert.equal(days.length, 30)
assert.equal(days[0].day, 1)
assert.equal(days[0].weekday, 'MGU')
assert.equal(days[29].weekday, 'SEN')
assert.equal(formatMonthLabel('2026-11'), 'November 2026')
assert.equal(formatWorkLocation('SEJANGKUNG', 'KANTOR_JAGA'), 'KJ SEJANGKUNG')
assert.equal(formatWorkLocation('KJ Sejangkung', 'KANTOR_JAGA'), 'KJ Sejangkung')
assert.equal(formatWorkLocation('ULP Sambas', 'UNIT_OFFICE'), 'ULP Sambas')
assert.equal(formatWorkLocation(null, null), 'Belum ditetapkan')

assert.deepEqual(
  [0, 4, 8, 16, 24, 28, 32, 40, 64].map(overtimePaidHours),
  [0, 7.5, 15.5, 31.5, 47.5, 55.5, 63.5, 79.5, 127.5],
)

assert.equal(workdayCount(['P', 'S', 'M', 'SP', 'L', 'Sakit', 'PGC', '']), 4)

// Rumus inti: 22 hari standar, 23 hari absensi, 2 PGC, 1 PGS, 1 Sakit, 1 Cuti.
const synthetic = computePersonKhk({
  attendance: [...Array(23).fill('P'), 'Sakit', 'Cuti', 'L', 'L', 'L'],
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

// Mapping payload RPC Supabase -> state UI, termasuk override absensi & pengganti.
const scheduleCells = {}
scheduleCells['emp-a'] = { 1: 'M', 2: 'S', 3: 'S', 4: 'M', 5: 'M', 6: 'L', 7: 'L', 8: 'M' }
const primaryCells = { 'emp-a': { 2: 'Sakit' } }
const replacementCells = { 'emp-a': { 3: 'PGC' } }
const payload = {
  month: '2026-11-01',
  std_days: 22,
  can_edit_std_days: true,
  groups: [{
    group_key: 'up3-bs',
    group_type: 'UP3_OPERATOR_BS',
    title: 'ABSENSI PIKET OPERATOR BASE STATION UP3 SINGKAWANG',
    schedule_title: 'JADWAL PIKET OPERATOR BASE STATION UP3 SINGKAWANG',
    short_title: 'Operator Base Station',
    unit_id: null,
    unit_legacy_key: 'up3',
    unit_name: 'UP3 Singkawang',
    unit_code: 'UP3_SINGKAWANG',
    unit_code2: 'UNIT_UP3_SINGKAWANG',
    can_manage: true,
    location_options: [
      { location_id: 'loc-up3', location_name: 'UP3 Singkawang', location_type: 'UNIT_OFFICE' },
      { location_id: 'loc-bs', location_name: 'Base Station Singkawang', location_type: 'UNIT_OFFICE' },
    ],
    employees: [{
      employee_id: 'emp-a',
      name: 'Petugas Contoh',
      nip: 'NIP-001',
      position_name: 'Operator BS',
      unit_name: 'UP3 Singkawang',
      work_location_name: 'Base Station Singkawang',
      work_location_type: 'UNIT_OFFICE',
      work_location_id: 'loc-bs',
      work_location_source: 'OVERRIDE',
      work_location_revision: 2,
      master_work_location_name: 'UP3 Singkawang',
      master_work_location_type: 'UNIT_OFFICE',
      shift_hours: 8,
    }],
    schedule: { exists: true, status: 'PUBLISHED', revision: 4, cells: scheduleCells },
    attendance: {
      exists: true, status: 'DRAFT', revision: 2, needs_review: false,
      primary: primaryCells, replacements: replacementCells,
    },
  }],
}
const mapped = buildKehadiranGroupsFromPayload(payload)
assert.equal(mapped.stdDays, 22)
assert.equal(mapped.canEditStdDays, true)
assert.equal(mapped.groups.length, 1)
assert.equal(mapped.groups[0].id, 'up3-bs')
assert.equal(mapped.groups[0].manageScope, 'up3')
assert.equal(mapped.groups[0].unitId, 'up3')
assert.equal(mapped.groups[0].rows[0].attendance[0], 'M')
assert.equal(mapped.groups[0].rows[0].attendance[1], 'Sakit', 'override absensi menggantikan jadwal')
assert.equal(mapped.groups[0].rows[0].overrides[1], 'Sakit')
assert.equal(mapped.groups[0].rows[0].replacements[2], 'PGC')
assert.equal(mapped.groups[0].rows[0].workLocation, 'Base Station Singkawang')
assert.equal(mapped.groups[0].rows[0].workLocationId, 'loc-bs')
assert.equal(mapped.groups[0].rows[0].workLocationSource, 'OVERRIDE')
assert.equal(mapped.groups[0].rows[0].workLocationRevision, 2)
assert.deepEqual(mapped.groups[0].scheduleRowOrder, [])
assert.equal(mapped.groups[0].scheduleRowOrderRevision, 0)
assert.equal(mapped.groups[0].rows[0].masterWorkLocation, 'UP3 Singkawang')
assert.deepEqual(mapped.groups[0].locationOptions.map((option) => option.label), ['UP3 Singkawang', 'Base Station Singkawang'])
const khkRows = computeGroupKhkRows(mapped.groups[0])
assert.equal(khkRows.length, 1)
assert.equal(khkRows[0].result.attDays, 5, 'M,S,S,M,M = 5 hari kerja (Sakit dan PGC pengganti tidak dihitung sebagai hari utama)')
assert.equal(khkRows[0].result.sick, 1)
assert.equal(khkRows[0].result.pgc, 1)
assert.equal(khkRows[0].date, '2026-11-30')
const summary = summarizeKhkRows(khkRows)
assert.equal(summary.people, 1)
assert.equal(summary.pgc, 1)

// Akses dan scoping.
assert.deepEqual(visibleGroupsForAccess([{ id: 'up3-bs', unitId: 'up3', manageScope: 'up3' }], 'admin-up3').map((group) => group.id), ['up3-bs'])
const up3Bs = mapped.groups[0]
const ulp = { id: 'ulp:unit-4', unitId: 'ulp-4', manageScope: 'ulp' }
assert.equal(canEditGroup(up3Bs, 'admin-up3'), true)
assert.equal(canEditGroup(ulp, 'admin-up3'), false)
assert.equal(visibleGroupsForAccess([up3Bs, ulp], 'admin-ulp', 'ulp-4').map((group) => group.id).join(','), 'ulp:unit-4')
assert.equal(canEditGroup(ulp, 'admin-ulp', 'ulp-4'), true)
assert.equal(canEditGroup(ulp, 'admin-ulp', 'ulp-4', true), false)
assert.equal(canEditGroup(ulp, 'super'), true)

// Filter pencarian.
assert.ok(filterGroupRows(mapped.groups[0], 'contoh').some((row) => row.name === 'Petugas Contoh'))
assert.ok(filterGroupRows(mapped.groups[0], 'NIP-001').some((row) => row.name === 'Petugas Contoh'))
assert.ok(filterGroupRows(mapped.groups[0], 'base station').some((row) => row.name === 'Petugas Contoh'))
assert.equal(filterGroupRows(mapped.groups[0], 'tidak-ada').length, 0)
assert.ok(filterKhkRows(khkRows, 'contoh').length === 1)

// Urutan khusus Jadwal tidak mengubah array sumber yang dipakai Absensi/KHK.
const originalRows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
assert.deepEqual(orderScheduleRows(originalRows, ['c', 'a', 'b']).map((row) => row.id), ['c', 'a', 'b'])
assert.deepEqual(originalRows.map((row) => row.id), ['a', 'b', 'c'])

console.log('Kehadiran domain: formulas, RPC payload mapping, access scope, and KHK passed.')
