// Pemuatan data pegawai/lokasi tidak perlu dilakukan untuk semua modul.
// Hanya modul yang benar-benar memakai data tersebut yang memicu request.
const EMPLOYEE_MODULES = new Set(['database-pegawai', 'lembur', 'master-organisasi', 'master-lokasi'])
const LOCATION_MODULES = new Set(['database-pegawai', 'lembur', 'master-lokasi'])
const CHANGE_REQUEST_MODULES = new Set(['database-pegawai', 'master-lokasi'])
const POSITION_MODULES = new Set(['database-pegawai', 'lembur', 'master-jabatan'])
const EMPLOYEE_POLL_MODULES = new Set(['database-pegawai', 'lembur'])

export function pelayananTeknikModuleDataNeeds(moduleId) {
  return {
    employees: EMPLOYEE_MODULES.has(moduleId),
    locations: LOCATION_MODULES.has(moduleId),
    changeRequests: CHANGE_REQUEST_MODULES.has(moduleId),
    positions: POSITION_MODULES.has(moduleId),
    pensionPolicies: moduleId === 'database-pegawai',
    pollEmployees: EMPLOYEE_POLL_MODULES.has(moduleId),
  }
}
