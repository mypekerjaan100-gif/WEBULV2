import { currentConditionMonth } from './ulpConditionDomain.js'

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

export function inspectionMonthBounds(month) {
  const normalized = MONTH_PATTERN.test(month || '') ? month : currentConditionMonth()
  const [year, monthNumber] = normalized.split('-').map(Number)
  const nextYear = monthNumber === 12 ? year + 1 : year
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1
  return {
    month: normalized,
    start: new Date(`${normalized}-01T00:00:00+07:00`),
    end: new Date(`${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+07:00`),
  }
}

function withinPeriod(value, bounds) {
  if (!value) return false
  const time = new Date(value).getTime()
  return Number.isFinite(time) && time >= bounds.start.getTime() && time < bounds.end.getTime()
}

export function assetPeriodCoverage(asset, month) {
  const bounds = inspectionMonthBounds(month)
  const period = asset?.period_coverage
  if (period && typeof period === 'object') {
    const present = period.present !== false
    const inspectedInPeriod = Boolean(period.inspected_in_period)
    const handedOverInPeriod = Boolean(period.handed_over_in_period)
    const covered = present && (inspectedInPeriod || handedOverInPeriod)
    const times = [period.last_inspection_at, period.last_handover_at]
      .map((value) => (value ? new Date(value).getTime() : Number.NaN))
      .filter(Number.isFinite)
    return {
      present,
      covered,
      source: !covered ? null : inspectedInPeriod ? 'inspection' : 'handover',
      coveredAt: times.length ? new Date(Math.max(...times)).toISOString() : null,
    }
  }

  const commissionedAt = asset?.commissioned_at ? new Date(asset.commissioned_at).getTime() : Number.NaN
  const present = !(Number.isFinite(commissionedAt) && commissionedAt >= bounds.end.getTime())
  const inspectedInPeriod = withinPeriod(asset?.latest_inspection?.inspected_at, bounds)
  const handedOverInPeriod = withinPeriod(asset?.handover?.resolved_at, bounds)
  const covered = present && (inspectedInPeriod || handedOverInPeriod)
  const coveredTimes = []
  if (inspectedInPeriod) coveredTimes.push(new Date(asset.latest_inspection.inspected_at).getTime())
  if (handedOverInPeriod) coveredTimes.push(new Date(asset.handover.resolved_at).getTime())
  return {
    present,
    covered,
    source: !covered ? null : inspectedInPeriod ? 'inspection' : 'handover',
    coveredAt: coveredTimes.length ? new Date(Math.max(...coveredTimes)).toISOString() : null,
  }
}

export function assetPeriodEvidence(asset, month) {
  const bounds = inspectionMonthBounds(month)
  const period = asset?.period_coverage
  if (period && typeof period === 'object') {
    const inspectionFromPeriod = period.inspection && typeof period.inspection === 'object'
      ? period.inspection
      : (period.inspected_in_period && withinPeriod(asset?.latest_inspection?.inspected_at, bounds)
        ? asset.latest_inspection
        : null)
    const handoverFromPeriod = period.handover && typeof period.handover === 'object'
      ? period.handover
      : (period.handed_over_in_period && withinPeriod(asset?.handover?.resolved_at, bounds)
        ? asset.handover
        : null)
    const inspection = period.inspected_in_period ? inspectionFromPeriod : null
    const handover = period.handed_over_in_period ? handoverFromPeriod : null
    return {
      inspection,
      handover,
      inspectionPhotoPaths: Array.isArray(inspection?.photo_paths) ? inspection.photo_paths : [],
      handoverPhotoPaths: Array.isArray(handover?.photo_paths) ? handover.photo_paths : [],
    }
  }
  const inspection = withinPeriod(asset?.latest_inspection?.inspected_at, bounds) ? asset.latest_inspection : null
  const handover = withinPeriod(asset?.handover?.resolved_at, bounds) ? asset.handover : null
  return {
    inspection,
    handover,
    inspectionPhotoPaths: Array.isArray(inspection?.photo_paths) ? inspection.photo_paths : [],
    handoverPhotoPaths: Array.isArray(handover?.photo_paths) ? handover.photo_paths : [],
  }
}

export function summarizeAssetCoverage(assets = [], month) {
  const bounds = inspectionMonthBounds(month)
  const rows = assets.map((asset) => ({ asset, coverage: assetPeriodCoverage(asset, bounds.month) }))
  const presentRows = rows.filter((row) => row.coverage.present)
  const inspected = presentRows.filter((row) => row.coverage.covered).length
  return {
    month: bounds.month,
    total: presentRows.length,
    inspected,
    uninspected: presentRows.length - inspected,
    rows,
  }
}
