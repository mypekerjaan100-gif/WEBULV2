const DAY_MS = 86400000
const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

function parseDate(value) {
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function formatDate(date) {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(value, days) {
  const date = parseDate(value)
  date.setUTCDate(date.getUTCDate() + days)
  return formatDate(date)
}

export function pontianakToday() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Pontianak', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function weekStartForDate(value) {
  const date = parseDate(value)
  const day = date.getUTCDay() || 7
  return addDays(formatDate(date), 1 - day)
}

export function currentWeekStart(today = pontianakToday()) {
  return weekStartForDate(today)
}

export function weekEndDate(weekStart) {
  return addDays(weekStart, 6)
}

export function weekMonth(weekStart) {
  // Pekan dimiliki bulan yang memuat hari Kamis (mayoritas hari kerja).
  return addDays(weekStart, 3).slice(0, 7)
}

export function weeksForMonth(month) {
  if (!/^\d{4}-\d{2}$/.test(month || '')) return []
  const firstMonday = weekStartForDate(`${month}-01`)
  const weeks = []
  for (let offset = -7; offset <= 42; offset += 7) {
    const candidate = addDays(firstMonday, offset)
    if (weekMonth(candidate) === month) weeks.push(candidate)
  }
  return [...new Set(weeks)]
}

export function defaultWeekStartForMonth(month, today = pontianakToday()) {
  const weeks = weeksForMonth(month)
  const current = currentWeekStart(today)
  if (today.slice(0, 7) === month && weeks.includes(current)) return current
  return weeks[0] ?? current
}

export function weekLabel(weekStart) {
  const start = parseDate(weekStart)
  const end = parseDate(addDays(weekStart, 6))
  const startMonth = start.getUTCMonth()
  const endMonth = end.getUTCMonth()
  const startYear = start.getUTCFullYear()
  const endYear = end.getUTCFullYear()
  if (startMonth === endMonth && startYear === endYear) {
    return `${start.getUTCDate()}–${end.getUTCDate()} ${MONTHS[startMonth]} ${startYear}`
  }
  if (startYear === endYear) {
    return `${start.getUTCDate()} ${MONTHS[startMonth]}–${end.getUTCDate()} ${MONTHS[endMonth]} ${startYear}`
  }
  return `${start.getUTCDate()} ${MONTHS[startMonth]} ${startYear}–${end.getUTCDate()} ${MONTHS[endMonth]} ${endYear}`
}

export function isWeekStart(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  return parseDate(value).getUTCDay() === 1
}
