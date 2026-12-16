import { supabase } from '../lib/supabaseClient.js'

const UNRESOLVED_POSITION = 'Belum Ditentukan'
const UNRESOLVED_LOCATION = 'Belum Ditentukan'
const HISTORY_EMPLOYEE_CHUNK = 100

// Daftar UUID yang terlalu panjang membuat URL PostgREST membengkak. Pecah
// permintaan riwayat per 100 pegawai; RLS tetap membatasi hasil ke scope akun.
async function fetchHistoryRows(table, employeeIds) {
  const chunks = []
  for (let index = 0; index < employeeIds.length; index += HISTORY_EMPLOYEE_CHUNK) {
    chunks.push(employeeIds.slice(index, index + HISTORY_EMPLOYEE_CHUNK))
  }
  const results = await Promise.all(
    chunks.map((ids) => supabase.from(table).select('*').in('employee_id', ids)),
  )
  const rows = []
  for (const result of results) {
    if (result.error) throw result.error
    rows.push(...(result.data ?? []))
  }
  return { data: rows, error: null }
}

function mapEmployeeRow(row, { unitName, positionName, locationName }) {
  return {
    id: row.id,
    nip: row.nip,
    name: row.name,
    birthDate: row.birth_date ?? '',
    bank: row.bank ?? '',
    accountNumber: row.account_number ?? '',
    sourcePosition: row.source_position ?? null,
    retirementDateOverride: row.retirement_date_override ?? null,
    pensionOverrideReason: row.pension_override_reason ?? null,
    employmentType: row.employment_type ?? '',
    createdAt: row.created_at,
    _unitName: unitName,
    _positionName: positionName,
    _locationName: locationName,
  }
}

function mapHistoryEntry(row, fieldMap) {
  const mapped = { id: row.id }
  for (const [dbCol, jsProp] of Object.entries(fieldMap)) {
    mapped[jsProp] = row[dbCol] ?? null
  }
  mapped.validFrom = row.effective_from
  mapped.validTo = row.effective_to ?? null
  return mapped
}

function resolveCurrentEntry(history, today) {
  if (!history.length) return null
  const sorted = [...history].sort((a, b) =>
    (a.validFrom ?? '') < (b.validFrom ?? '') ? -1 : 1,
  )
  return (
    sorted.find((e) => {
      const from = e.validFrom ?? ''
      const to = e.validTo ?? ''
      return (from === '' || today >= from) && (to === '' || today < to)
    }) ?? sorted[sorted.length - 1]
  )
}

export async function fetchEmployeesFromSupabase({
  hasSensitiveRead = false,
  includeHourlyRates = true,
} = {}) {
  const today = new Date().toISOString().slice(0, 10)

  const { data: employees, error: empErr } = await supabase
    .from('employees')
    .select(
      'id, nip, name, birth_date, source_position, retirement_date_override, pension_override_reason, employment_type, created_at',
    )
    .order('nip')

  if (empErr) throw empErr

  if (!employees?.length) {
    return { employees: [], total: 0 }
  }

  const employeeIds = employees.map((e) => e.id)

  let sensitiveByEmployee = new Map()
  if (hasSensitiveRead) {
    const { data: sensitiveRows, error: sensitiveError } = await supabase.rpc(
      'employee_sensitive_fields',
    )
    if (sensitiveError) throw sensitiveError
    sensitiveByEmployee = new Map(
      (sensitiveRows ?? []).map((row) => [row.employee_id, row]),
    )
  }

  const [unitHist, posHist, statusHist, rateHist, locHist] = await Promise.all([
    fetchHistoryRows('employee_unit_history', employeeIds),
    fetchHistoryRows('employee_position_history', employeeIds),
    fetchHistoryRows('employee_status_history', employeeIds),
    includeHourlyRates
      ? fetchHistoryRows('employee_hourly_rate_history', employeeIds)
      : Promise.resolve({ data: [], error: null }),
    fetchHistoryRows('employee_work_location_history', employeeIds),
  ])
  for (const result of [unitHist, posHist, statusHist, rateHist, locHist]) {
    if (result.error) throw result.error
  }

  const histByEmployee = (rows, fieldMap) => {
    const grouped = {}
    for (const row of (rows.data ?? [])) {
      ;(grouped[row.employee_id] ??= []).push(mapHistoryEntry(row, fieldMap))
    }
    return grouped
  }

  const unitHistByEmp = histByEmployee(unitHist, {
    contract_id: 'contractId',
    up3_id: 'up3Id',
    unit_id: 'unitId',
  })
  const posHistByEmp = histByEmployee(posHist, { position_id: 'positionId' })
  const statusHistByEmp = histByEmployee(statusHist, {
    status: 'status',
    reason: 'reason',
    reason_note: 'note',
    effective_from: 'effectiveDate',
  })
  const rateHistByEmp = histByEmployee(rateHist, { hourly_rate: 'rate' })
  const locHistByEmp = histByEmployee(locHist, { location_id: 'workLocationId' })

  const result = employees.map((emp) => {
    const unitHistory = (unitHistByEmp[emp.id] ?? []).sort((a, b) =>
      (a.validFrom ?? '') < (b.validFrom ?? '') ? -1 : 1,
    )
    const positionHistory = (posHistByEmp[emp.id] ?? []).sort((a, b) =>
      (a.validFrom ?? '') < (b.validFrom ?? '') ? -1 : 1,
    )
    const statusHistory = (statusHistByEmp[emp.id] ?? []).sort((a, b) =>
      (a.validFrom ?? '') < (b.validFrom ?? '') ? -1 : 1,
    )
    const hourlyRateHistory = (rateHistByEmp[emp.id] ?? []).sort((a, b) =>
      (a.validFrom ?? '') < (b.validFrom ?? '') ? -1 : 1,
    )
    const workLocationHistory = (locHistByEmp[emp.id] ?? []).sort((a, b) =>
      (a.validFrom ?? '') < (b.validFrom ?? '') ? -1 : 1,
    )

    const currentUnit = resolveCurrentEntry(unitHistory, today)
    const currentPosition = resolveCurrentEntry(positionHistory, today)
    const currentStatus = resolveCurrentEntry(statusHistory, today)
    const currentRate = resolveCurrentEntry(hourlyRateHistory, today)
    const currentLocation = resolveCurrentEntry(workLocationHistory, today)

    const sensitive = sensitiveByEmployee.get(emp.id)
    const mapped = mapEmployeeRow(
      {
        ...emp,
        bank: sensitive?.bank,
        account_number: sensitive?.account_number,
      },
      {
        unitName: currentUnit?.unitId ?? null,
        positionName: currentPosition?.positionId ?? null,
        locationName: currentLocation?.workLocationId ?? null,
      },
    )

    mapped.contractId = currentUnit?.contractId ?? null
    mapped.up3Id = currentUnit?.up3Id ?? null
    mapped.unitId = currentUnit?.unitId ?? null
    mapped.positionId = currentPosition?.positionId ?? null
    mapped.workLocationId = currentLocation?.workLocationId ?? null
    mapped.employmentStatus = currentStatus?.status ?? 'Aktif'
    mapped.statusReason = currentStatus?.reason ?? null
    mapped.statusReasonNote = currentStatus?.note ?? null
    // Tanggal status hanya berlaku untuk Nonaktif. Tanggal awal masa aktif
    // tidak boleh terbawa ke form edit sebagai tanggal resign.
    mapped.statusEffectiveDate =
      currentStatus?.status === 'Nonaktif' ? (currentStatus?.effectiveDate ?? null) : null
    mapped.hourlyRate = currentRate?.rate ?? 0

    mapped.unitHistory = unitHistory.map((e) => ({
      id: e.id,
      unitId: e.unitId,
      contractId: e.contractId,
      up3Id: e.up3Id,
      validFrom: e.validFrom,
      validTo: e.validTo,
    }))
    mapped.positionHistory = positionHistory.map((e) => ({
      id: e.id,
      positionId: e.positionId,
      validFrom: e.validFrom,
      validTo: e.validTo,
    }))
    mapped.workLocationHistory = workLocationHistory.map((e) => ({
      id: e.id,
      workLocationId: e.workLocationId,
      validFrom: e.validFrom,
      validTo: e.validTo,
    }))
    mapped.statusHistory = statusHistory.map((e) => ({
      id: e.id,
      status: e.status,
      reason: e.reason,
      note: e.note,
      effectiveDate: e.effectiveDate,
      validFrom: e.validFrom,
      validTo: e.validTo,
    }))
    mapped.hourlyRateHistory = hourlyRateHistory.map((e) => ({
      id: e.id,
      rate: e.rate,
      validFrom: e.validFrom,
      validTo: e.validTo,
    }))

    if (!hasSensitiveRead) {
      mapped.bank = ''
      mapped.accountNumber = ''
    }
    mapped._financialsLoaded = hasSensitiveRead && sensitive !== undefined

    return mapped
  })

  return { employees: result, total: result.length }
}

export async function fetchPositionsFromSupabase() {
  const { data, error } = await supabase
    .from('positions')
    .select('*')
    .order('name')
  if (error) throw error
  return data ?? []
}

export function mapSupabasePosition(row) {
  return {
    id: row.id,
    name: row.name,
    contractId: row.contract_id,
    up3Id: row.up3_id ?? null,
    legacyKey: row.legacy_key ?? null,
    keterangan: row.description ?? '',
    status: row.status ?? 'Aktif',
    order: row.sort_order ?? 0,
    fromSupabase: true,
  }
}

export async function savePositionToSupabase({ id = null, contractId, up3Id, name, description = '', status = 'Aktif' }) {
  const { data, error } = await supabase.rpc('save_position_l1', {
    p_position_id: id ?? null,
    p_contract_id: contractId,
    p_up3_id: up3Id,
    p_name: name,
    p_description: description ?? '',
    p_status: status,
  })
  if (error) throw new Error(error.message || 'Jabatan gagal disimpan.')
  return mapSupabasePosition(data)
}

export async function fetchOrganizationUnitsFromSupabase() {
  const { data, error } = await supabase
    .from('organization_units')
    .select('*')
    .order('name')
  if (error) throw error
  return data ?? []
}

export { UNRESOLVED_POSITION, UNRESOLVED_LOCATION }
