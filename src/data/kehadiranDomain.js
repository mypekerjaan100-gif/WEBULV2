// Aturan kehadiran & KHK untuk prototipe lokal menu Kehadiran.
// Rumus KHK mengikuti Form KHK: P/S/M/SP dihitung 1 hari, PGC menambah KHK,
// PGI/PGS hanya direkap, dan Jadwal KHK mengurangi Sakit/Cuti/Izin 1 jam per hari.

export const KEHADIRAN_MONTH_OPTIONS = Array.from({ length: 20 }, (_, index) => {
  const total = 2026 * 12 + index
  const year = Math.floor(total / 12)
  const month = String((total % 12) + 1).padStart(2, '0')
  return `${year}-${month}`
})

export const KEHADIRAN_SHIFT_CODES = ['P', 'S', 'M', 'SP', 'L']
export const KEHADIRAN_WORK_CODES = ['P', 'S', 'M', 'SP']
export const KEHADIRAN_ABSENCE_CODES = ['Sakit', 'Cuti', 'Izin', 'PGC', 'PGI', 'PGS']
export const KEHADIRAN_PRIMARY_CODES = [...KEHADIRAN_SHIFT_CODES, ...KEHADIRAN_ABSENCE_CODES]
export const KEHADIRAN_REPLACEMENT_CODES = ['PGC', 'PGI', 'PGS']

export const KEHADIRAN_CODE_INFO = {
  P: { label: 'Pagi', time: '08.00–16.00', kind: 'shift' },
  S: { label: 'Sore', time: '16.00–00.00', kind: 'shift' },
  M: { label: 'Malam', time: '00.00–08.00', kind: 'shift' },
  SP: { label: 'Sore–Pagi', time: '16.00–06.00', kind: 'shift' },
  L: { label: 'Libur', time: '—', kind: 'off' },
  Sakit: { label: 'Sakit', time: '—', kind: 'absence' },
  Cuti: { label: 'Cuti', time: '—', kind: 'absence' },
  Izin: { label: 'Izin', time: '—', kind: 'absence' },
  PGC: { label: 'Pengganti Cuti', time: '—', kind: 'replacement' },
  PGI: { label: 'Pengganti Izin', time: '—', kind: 'replacement' },
  PGS: { label: 'Pengganti Sakit', time: '—', kind: 'replacement' },
}

const WORK_CODE_SET = new Set(KEHADIRAN_WORK_CODES)
const PRIMARY_CODE_SET = new Set(KEHADIRAN_PRIMARY_CODES)
const REPLACEMENT_CODE_SET = new Set(KEHADIRAN_REPLACEMENT_CODES)
const WEEKDAY_CODES = ['MGU', 'SEN', 'SEL', 'RAB', 'KAM', 'JUM', 'SAB']
const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

export function normalizeKehadiranCode(value) {
  const raw = String(value ?? '').trim()
  const upper = raw.toUpperCase()
  if (!upper || upper === 'TK') return ''
  if (upper === 'SAKIT') return 'Sakit'
  if (upper === 'CUTI') return 'Cuti'
  if (upper === 'IZIN' || upper === 'IJIN') return 'Izin'
  if (['PGC', 'PGI', 'PGS', 'P', 'S', 'M', 'SP', 'L'].includes(upper)) return upper
  return raw
}

export function isPrimaryCode(code) {
  return PRIMARY_CODE_SET.has(code)
}

export function isReplacementCode(code) {
  return REPLACEMENT_CODE_SET.has(code)
}

export function isWorkCode(code) {
  return WORK_CODE_SET.has(code)
}

export function workdayCount(codes = []) {
  return codes.filter(isWorkCode).length
}

export function monthDayHeaders(month = '2026-11') {
  const [year, monthNumber] = String(month).split('-').map(Number)
  if (!Number.isInteger(year) || !Number.isInteger(monthNumber)) return []
  const total = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return Array.from({ length: total }, (_, index) => {
    const day = index + 1
    const weekdayIndex = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay()
    return {
      day,
      weekday: WEEKDAY_CODES[weekdayIndex],
      weekend: weekdayIndex === 0 || weekdayIndex === 6,
    }
  })
}

export function formatMonthLabel(month = '2026-11') {
  const [year, monthNumber] = String(month).split('-').map(Number)
  if (!Number.isInteger(year) || !Number.isInteger(monthNumber)) return ''
  return `${MONTH_NAMES[monthNumber - 1] ?? ''} ${year}`.trim()
}

export function formatExcelDate(value) {
  const text = String(value ?? '').trim()
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return text || '—'
  return `${match[3]}/${match[2]}/${match[1]}`
}

export function formatWorkLocation(name, type) {
  const location = String(name ?? '').trim()
  if (!location) return 'Belum ditetapkan'
  if (type === 'KANTOR_JAGA' && !/^KJ(?:\s|$)/i.test(location)) return `KJ ${location}`
  return location
}

// Tabel "Jam Lembur" pada Form KHK memetakan jam KJK ke jam dibayar.
// Semua pasangan pada file contoh mengikuti pola h × 2 − 0,5 untuk h > 0 (0 → 0).
export function overtimePaidHours(kjkHours) {
  const hours = Number(kjkHours)
  if (!Number.isFinite(hours) || hours <= 0) return 0
  return hours * 2 - 0.5
}

function countCode(codes, code) {
  return codes.filter((item) => item === code).length
}

export function computePersonKhk(rows, config = {}) {
  const personRows = Array.isArray(rows) ? rows : [rows]
  const daily = personRows.flatMap((row) => row.attendance ?? [])
  const replacements = personRows.flatMap((row) => row.replacements ?? [])
  const allCodes = [...daily, ...replacements]

  const stdDays = Number(config.stdDays ?? 22)
  const shiftHours = Number(config.shiftHours ?? 8)
  const rate = Number(config.rate ?? 0)
  const stdHours = stdDays * 8
  const attDays = daily.filter(isWorkCode).length
  const attHours = attDays * shiftHours
  const nationalHolidayDays = countCode(daily, 'Libur Nasional')

  const pgs = countCode(allCodes, 'PGS')
  const pgi = countCode(allCodes, 'PGI')
  const pgc = countCode(allCodes, 'PGC')
  const sick = countCode(allCodes, 'Sakit')
  const leave = countCode(allCodes, 'Cuti')
  const permit = countCode(allCodes, 'Izin')
  const totalAbsence = sick + leave + permit

  // Kelebihan Hari: MAX(0, ((Jam Absensi - Jam Seharusnya) + PGC x Shift) / 8)
  const excessDays = Math.max(0, ((attHours - stdHours) + pgc * shiftHours) / 8)
  const kjkHours = excessDays * 8
  const paidHours = overtimePaidHours(kjkHours)
  const amount = paidHours * rate

  // Jadwal KHK: MAX(0, ((Jam Absensi - Jam Seharusnya) - Jumlah Sakit/Cuti/Izin) / 8)
  // Pengurangan tetap 1 jam per hari sesuai rumus Excel.
  const scheduleKhkDays = Math.max(0, ((attHours - stdHours) - totalAbsence) / 8)
  const scheduleKjkHours = scheduleKhkDays * 8
  const schedulePaidHours = overtimePaidHours(scheduleKjkHours)
  const scheduleAmount = schedulePaidHours * rate

  return {
    stdDays,
    stdHours,
    attDays,
    attHours,
    nationalHolidayDays,
    pgs,
    pgi,
    pgc,
    sick,
    leave,
    permit,
    totalAbsence,
    excessDays,
    kjkHours,
    paidHours,
    hourlyRate: rate,
    amount,
    scheduleKhkDays,
    scheduleKjkHours,
    schedulePaidHours,
    scheduleRate: rate,
    scheduleAmount,
    control: 'KHK',
  }
}

export function computeGroupKhkRows(group) {
  const rowsByPerson = new Map()
  for (const row of group.rows ?? []) {
    if (!rowsByPerson.has(row.personId)) rowsByPerson.set(row.personId, [])
    rowsByPerson.get(row.personId).push(row)
  }
  const entries = []
  let sequence = 0
  for (const [personId, personRows] of rowsByPerson.entries()) {
    const first = personRows[0]
    if (!first?.khk) continue
    sequence += 1
    const config = first.khk
    entries.push({
      key: personId,
      groupId: group.id,
      groupTitle: group.title,
      no: config.no ?? sequence,
      date: config.date ?? group.periodEndDate ?? '',
      unitCode: config.unitCode ?? first.unitCode ?? group.unitCode ?? '',
      name: first.name,
      nip: first.nip,
      username: config.username ?? '',
      unit: config.unit ?? first.unit ?? group.unitName ?? '',
      personnelCount: config.personnelCount ?? new Set((group.rows ?? []).map((row) => row.personId)).size,
      os: config.os ?? null,
      shiftHours: config.shiftHours ?? 8,
      cico: config.cico ?? '—',
      stdDays: config.stdDays ?? 22,
      rate: config.rate ?? 0,
      result: computePersonKhk(personRows, config),
    })
  }
  return entries.sort((a, b) => a.no - b.no)
}

export function buildKehadiranGroupsFromPayload(payload = {}) {
  const month = String(payload.month ?? '').slice(0, 7)
  const days = monthDayHeaders(month)
  const periodEndDate = month && days.length ? `${month}-${String(days.length).padStart(2, '0')}` : ''
  const stdDays = Number(payload.std_days ?? 22)
  const groups = (payload.groups ?? []).map((group) => {
    const schedulePublished = group.schedule?.status === 'PUBLISHED'
    const scheduleCells = group.schedule?.cells ?? {}
    const primaryCells = group.attendance?.primary ?? {}
    const replacementCells = group.attendance?.replacements ?? {}
    const rows = (group.employees ?? []).map((employee, index) => {
      const scheduleMap = scheduleCells[employee.employee_id] ?? {}
      const primaryMap = primaryCells[employee.employee_id] ?? {}
      const replacementMap = replacementCells[employee.employee_id] ?? {}
      const plan = days.map((day) => scheduleMap[String(day.day)] ?? '')
      const overrides = days.map((day) => primaryMap[String(day.day)] ?? '')
      const attendance = days.map((_, dayIndex) => overrides[dayIndex] || (schedulePublished ? plan[dayIndex] : ''))
      const replacements = days.map((day) => replacementMap[String(day.day)] ?? '')
      return {
        id: employee.employee_id,
        personId: employee.employee_id,
        no: index + 1,
        spanRows: 1,
        name: employee.name,
        nip: employee.nip,
        unitCode: group.unit_code ?? '',
        unitCode2: group.unit_code2 ?? '',
        unit: employee.position_name || employee.unit_name || group.unit_name || '',
        workLocation: formatWorkLocation(employee.work_location_name, employee.work_location_type),
        workLocationId: employee.work_location_id ?? null,
        workLocationSource: employee.work_location_source ?? 'MASTER',
        workLocationRevision: Number(employee.work_location_revision ?? 0),
        masterWorkLocation: formatWorkLocation(employee.master_work_location_name, employee.master_work_location_type),
        plan,
        overrides,
        attendance,
        replacements,
        khk: {
          stdDays,
          shiftHours: Number(employee.shift_hours ?? 8),
          date: periodEndDate,
          unitCode: group.unit_code ?? '',
          unit: employee.position_name || employee.unit_name || group.unit_name || '',
        },
      }
    })
    return {
      id: group.group_key,
      title: group.title,
      scheduleTitle: group.schedule_title ?? group.title,
      unitId: group.unit_legacy_key ?? group.unit_id ?? null,
      unitName: group.unit_name ?? '',
      shortTitle: group.short_title ?? group.unit_name ?? 'Kelompok',
      manageScope: group.group_type === 'ULP' ? 'ulp' : 'up3',
      unitCode: group.unit_code ?? '',
      unitCode2: group.unit_code2 ?? '',
      locationOptions: (group.location_options ?? []).map((location) => ({
        value: location.location_id,
        label: formatWorkLocation(location.location_name, location.location_type),
        description: location.location_type === 'KANTOR_JAGA' ? 'Kantor Jaga' : 'Kantor Unit',
      })),
      canManageServer: group.can_manage !== false,
      periodEndDate,
      scheduleStatus: group.schedule?.status ?? 'DRAFT',
      scheduleRevision: Number(group.schedule?.revision ?? 0),
      scheduleExists: group.schedule?.exists === true,
      schedulePublishedAt: group.schedule?.published_at ?? null,
      scheduleRowOrder: Array.isArray(group.schedule_row_order) ? group.schedule_row_order : [],
      scheduleRowOrderRevision: Number(group.schedule_row_order_revision ?? 0),
      attendanceStatus: group.attendance?.status ?? 'DRAFT',
      attendanceRevision: Number(group.attendance?.revision ?? 0),
      attendanceExists: group.attendance?.exists === true,
      attendanceNeedsReview: group.attendance?.needs_review === true,
      finalizedAt: group.attendance?.finalized_at ?? null,
      rows,
    }
  })
  return { groups, stdDays, canEditStdDays: payload.can_edit_std_days === true }
}

export function summarizeKhkRows(rows = []) {
  return rows.reduce((summary, row) => {
    const result = row.result
    summary.people += 1
    summary.excessDays += result.excessDays
    summary.scheduleKhkDays += result.scheduleKhkDays
    summary.amount += result.amount
    summary.scheduleAmount += result.scheduleAmount
    summary.pgc += result.pgc
    summary.pgs += result.pgs
    summary.pgi += result.pgi
    summary.attDays += result.attDays
    summary.attHours += result.attHours
    return summary
  }, { people: 0, excessDays: 0, scheduleKhkDays: 0, amount: 0, scheduleAmount: 0, pgc: 0, pgs: 0, pgi: 0, attDays: 0, attHours: 0 })
}

export function visibleGroupsForAccess(groups, accessRole = 'super', ownUnitId = null) {
  if (accessRole === 'admin-ulp') {
    return groups.filter((group) => group.unitId === ownUnitId)
  }
  return groups
}

export function canEditGroup(group, accessRole = 'super', ownUnitId = null, readOnly = false) {
  if (readOnly) return false
  if (accessRole === 'super') return true
  if (accessRole === 'admin-up3') return group.manageScope === 'up3'
  if (accessRole === 'admin-ulp') return group.manageScope === 'ulp' && group.unitId === ownUnitId
  return false
}

export function filterGroupRows(group, query = '') {
  const needle = String(query ?? '').trim().toLowerCase()
  if (!needle) return group.rows ?? []
  return (group.rows ?? []).filter((row) => (
    row.name.toLowerCase().includes(needle)
    || row.nip.toLowerCase().includes(needle)
    || row.unit.toLowerCase().includes(needle)
    || row.workLocation.toLowerCase().includes(needle)
    || row.unitCode.toLowerCase().includes(needle)
  ))
}

export function orderScheduleRows(rows, employeeIds = []) {
  if (!Array.isArray(employeeIds) || employeeIds.length === 0) return rows
  const rank = new Map(employeeIds.map((employeeId, index) => [employeeId, index]))
  return [...rows].sort((left, right) => {
    const leftRank = rank.get(left.id)
    const rightRank = rank.get(right.id)
    if (leftRank == null && rightRank == null) return 0
    if (leftRank == null) return 1
    if (rightRank == null) return -1
    return leftRank - rightRank
  })
}

export function filterKhkRows(rows, query = '') {
  const needle = String(query ?? '').trim().toLowerCase()
  if (!needle) return rows
  return rows.filter((row) => (
    row.name.toLowerCase().includes(needle)
    || row.nip.toLowerCase().includes(needle)
    || row.unit.toLowerCase().includes(needle)
    || row.unitCode.toLowerCase().includes(needle)
  ))
}

export function countPersonRows(group) {
  return new Set((group.rows ?? []).map((row) => row.personId)).size
}

export function formatKehadiranNumber(value, options = {}) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—'
  const { maximumFractionDigits = 2, minimumFractionDigits = 0 } = options
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits, minimumFractionDigits })
}

export function formatKehadiranDecimal(value) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—'
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 })
}

export function formatKehadiranRupiah(value) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—'
  return `Rp ${Math.round(Number(value)).toLocaleString('id-ID')}`
}
