// Aturan kehadiran & KHK untuk prototipe lokal menu Kehadiran.
// Rumus KHK mengikuti Form KHK: P/S/M/SP dihitung 1 hari, PGC menambah KHK,
// PGI/PGS hanya direkap, dan Jadwal KHK mengurangi Sakit/Cuti/Izin 1 jam per hari.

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
  for (const [personId, personRows] of rowsByPerson.entries()) {
    const first = personRows[0]
    if (!first?.khk) continue
    const config = first.khk
    entries.push({
      key: personId,
      groupId: group.id,
      groupTitle: group.title,
      no: config.no,
      date: config.date,
      unitCode: config.unitCode,
      name: first.name,
      nip: first.nip,
      username: config.username,
      unit: config.unit,
      personnelCount: config.personnelCount,
      os: config.os,
      shiftHours: config.shiftHours,
      cico: config.cico,
      stdDays: config.stdDays,
      rate: config.rate,
      result: computePersonKhk(personRows, config),
    })
  }
  return entries.sort((a, b) => a.no - b.no)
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
    || row.unitCode.toLowerCase().includes(needle)
  ))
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

export function cloneKehadiranGroups(groups) {
  return groups.map((group) => ({
    ...group,
    rows: group.rows.map((row) => ({
      ...row,
      khk: row.khk ? { ...row.khk } : null,
      plan: [...row.plan],
      attendance: [...row.attendance],
      replacements: [...row.replacements],
    })),
  }))
}

function normalizeSavedArray(value, fallback, kind) {
  if (!Array.isArray(value)) return [...fallback]
  const allowed = kind === 'replacement'
    ? (code) => code === '' || REPLACEMENT_CODE_SET.has(code)
    : kind === 'plan'
      ? (code) => code === '' || KEHADIRAN_SHIFT_CODES.includes(code)
      : isPrimaryCode
  return fallback.map((oldValue, index) => {
    const candidate = normalizeKehadiranCode(value[index])
    return allowed(candidate) ? candidate : oldValue
  })
}

export function restoreKehadiranGroups(baseGroups, saved) {
  const groups = cloneKehadiranGroups(baseGroups)
  if (!saved || saved.version !== 1 || !Array.isArray(saved.groups)) return groups
  const savedRows = new Map()
  for (const group of saved.groups) {
    for (const row of group.rows ?? []) {
      if (row?.id) savedRows.set(row.id, row)
    }
  }
  for (const group of groups) {
    for (const row of group.rows) {
      const savedRow = savedRows.get(row.id)
      if (!savedRow) continue
      row.plan = normalizeSavedArray(savedRow.plan, row.plan, 'plan')
      row.attendance = normalizeSavedArray(savedRow.attendance, row.attendance, 'attendance')
      row.replacements = normalizeSavedArray(savedRow.replacements, row.replacements, 'replacement')
    }
  }
  return groups
}

export function serializeKehadiranState(groups) {
  return {
    version: 1,
    groups: groups.map((group) => ({
      id: group.id,
      rows: group.rows.map((row) => ({
        id: row.id,
        plan: row.plan,
        attendance: row.attendance,
        replacements: row.replacements,
      })),
    })),
  }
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
