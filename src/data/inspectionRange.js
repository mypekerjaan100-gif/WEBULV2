const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const RANGE_START_DAYS = [1, 8, 15, 22, 29]
const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

function parseDate(value) {
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function validDateParts(value) {
  if (!DATE_PATTERN.test(value || '')) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return { year, month, day, date }
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function pontianakToday() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Pontianak', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function isRangeStart(value) {
  const parts = validDateParts(value)
  return Boolean(parts && RANGE_START_DAYS.includes(parts.day))
}

export function rangeStartForDate(value) {
  const parts = validDateParts(String(value || '').slice(0, 10))
  if (!parts) return ''
  const startDay = RANGE_START_DAYS.filter((day) => day <= parts.day).pop() || 1
  return `${parts.year}-${pad(parts.month)}-${pad(startDay)}`
}

export function currentRangeStart(today = pontianakToday()) {
  return rangeStartForDate(today) || rangeStartForDate(pontianakToday())
}

export function rangeEndDate(rangeStart) {
  const parts = validDateParts(rangeStart)
  if (!parts) return ''
  const lastDay = daysInMonth(parts.year, parts.month)
  return `${parts.year}-${pad(parts.month)}-${pad(Math.min(parts.day + 6, lastDay))}`
}

export function rangeMonth(rangeStart) {
  return validDateParts(rangeStart) ? rangeStart.slice(0, 7) : ''
}

export function isRangeStartForMonth(value, month) {
  if (!MONTH_PATTERN.test(month || '') || !isRangeStart(value)) return false
  return value.slice(0, 7) === month
}

export function rangesForMonth(month) {
  if (!MONTH_PATTERN.test(month || '')) return []
  const [year, monthNumber] = month.split('-').map(Number)
  const lastDay = daysInMonth(year, monthNumber)
  return RANGE_START_DAYS
    .filter((day) => day <= lastDay)
    .map((day) => `${month}-${pad(day)}`)
}

export function defaultRangeStartForMonth(month, today = pontianakToday()) {
  const options = rangesForMonth(month)
  if (!options.length) return currentRangeStart(today)
  if (today.slice(0, 7) === month) {
    const current = rangeStartForDate(today)
    if (options.includes(current)) return current
  }
  return options[0]
}

export function rangeLabel(rangeStart) {
  const parts = validDateParts(rangeStart)
  if (!parts) return ''
  const end = parseDate(rangeEndDate(rangeStart))
  const monthName = MONTHS[parts.month - 1]
  if (end.getUTCDate() === parts.day) {
    return `${parts.day} ${monthName} ${parts.year}`
  }
  return `${parts.day}–${end.getUTCDate()} ${monthName} ${parts.year}`
}
