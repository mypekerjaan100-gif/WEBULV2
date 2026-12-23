import { supabase } from '../lib/supabaseClient.js'

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args).abortSignal(AbortSignal.timeout(30000))
  if (error) {
    let message = error.message
    if (error.code === '40001') {
      message = error.message || 'Data berubah di sesi lain. Muat ulang data terbaru.'
    } else if (error.code === '42501') {
      message = error.message || 'Anda tidak memiliki izin untuk mengelola kehadiran ini.'
    }
    const next = new Error(message)
    next.code = error.code
    throw next
  }
  return data
}

export const getKehadiranMonth = ({ contractId, up3Id, month }) => rpc('kehadiran_get_month', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
})

export const saveKehadiranCell = ({
  contractId,
  up3Id,
  month,
  groupKey,
  employeeId,
  sheetKind,
  day,
  code,
  expectedRevision,
}) => rpc('kehadiran_save_cell', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_group_key: groupKey,
  p_employee_id: employeeId,
  p_sheet_kind: sheetKind,
  p_day: day,
  p_code: code ?? null,
  p_expected_revision: expectedRevision,
})

export const publishKehadiranSchedule = ({ contractId, up3Id, month, groupKey, expectedRevision }) => rpc('kehadiran_publish_schedule', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_group_key: groupKey,
  p_expected_revision: expectedRevision,
})

export const continueKehadiranSchedule = ({ contractId, up3Id, month, groupKey, expectedRevision }) => rpc('kehadiran_continue_schedule', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_group_key: groupKey,
  p_expected_revision: expectedRevision,
})

export const setKehadiranScheduleRowOrder = ({
  contractId,
  up3Id,
  month,
  groupKey,
  employeeIds,
  expectedRevision,
}) => rpc('kehadiran_set_schedule_row_order', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_group_key: groupKey,
  p_employee_ids: employeeIds,
  p_expected_revision: expectedRevision,
})

export const finalizeKehadiranAttendance = ({ contractId, up3Id, month, groupKey, expectedRevision }) => rpc('kehadiran_finalize_attendance', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_group_key: groupKey,
  p_expected_revision: expectedRevision,
})

export const reopenKehadiranAttendance = ({ contractId, up3Id, month, groupKey, reason, expectedRevision }) => rpc('kehadiran_reopen_attendance', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_group_key: groupKey,
  p_reason: reason,
  p_expected_revision: expectedRevision,
})

export const clearKehadiranReview = ({ contractId, up3Id, month, groupKey, expectedRevision }) => rpc('kehadiran_clear_review', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_group_key: groupKey,
  p_expected_revision: expectedRevision,
})

export const setKehadiranStdDays = ({ contractId, up3Id, month, stdDays }) => rpc('kehadiran_set_std_days', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_std_days: stdDays,
})

export const setKehadiranShiftHours = ({ contractId, up3Id, month, groupKey, employeeId, shiftHours }) => rpc('kehadiran_set_shift_hours', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_group_key: groupKey,
  p_employee_id: employeeId,
  p_shift_hours: shiftHours,
})

export const setKehadiranScheduleLocation = ({
  contractId,
  up3Id,
  month,
  groupKey,
  employeeId,
  locationId,
  expectedRevision,
}) => rpc('kehadiran_set_schedule_location', {
  p_contract_id: contractId,
  p_up3_id: up3Id,
  p_month: `${month}-01`,
  p_group_key: groupKey,
  p_employee_id: employeeId,
  p_location_id: locationId || null,
  p_expected_revision: expectedRevision,
})
