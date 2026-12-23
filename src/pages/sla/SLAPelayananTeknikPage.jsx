import { useEffect, useState, useCallback, useRef } from 'react'
import { useAuth } from '../../lib/AppAuth.jsx'
import Icon from '../../components/Icon.jsx'
import BbmReport from '../../components/sla/BbmReport.jsx'
import KehadiranReport from '../../components/sla/KehadiranReport.jsx'
import { Alert, Button, ConfirmationDialog, StatePanel } from '../../components/ui/Primitives.jsx'
import {
  fetchEmployeesFromSupabase,
  fetchPositionsFromSupabase,
  mapSupabasePosition,
} from '../../data/employeeRepository.js'
import {
  fetchEmployeeChangeRequests,
  fetchPensionPolicies,
} from '../../data/employeeMutationRepository.js'
import { pelayananTeknikModuleDataNeeds } from '../../data/pelayananTeknikModuleDataNeeds.js'
import {
  createKantorJaga,
  deleteKantorJaga,
  fetchLocationsFromSupabase,
  renameKantorJaga,
  reorderLocations,
  reorderOrganizationUnits,
  setKantorJagaStatus,
} from '../../data/locationRepository.js'
import SLAContextBar from '../../components/sla/SLAContextBar.jsx'
import SLAIndicatorTable from '../../components/sla/SLAIndicatorTable.jsx'
import SLAExportPreview from '../../components/sla/SLAExportPreview.jsx'
import SLAMasterOrganisasi from '../../components/sla/SLAMasterOrganisasi.jsx'
import SLAMasterLokasi from '../../components/sla/SLAMasterLokasi.jsx'
import SLAMasterJabatan from '../../components/sla/SLAMasterJabatan.jsx'
import AlatKendaraanMaster from '../../components/sla/AlatKendaraanMaster.jsx'
import UlpConditionReport from '../../components/sla/UlpConditionReport.jsx'
import SLADatabasePegawai from '../../components/sla/SLADatabasePegawai.jsx'
import SLAMasterPenandatangan from '../../components/sla/SLAMasterPenandatangan.jsx'
import SLAPengaturanSLA from '../../components/sla/SLAPengaturanSLA.jsx'
import SLAPengaturanLembur from '../../components/sla/SLAPengaturanLembur.jsx'
import SLAVariableCost from '../../components/sla/SLAVariableCost.jsx'
import SLALembur from '../../components/sla/SLALembur.jsx'
import {
  buildVersionSections,
  flattenVersionIndicators,
  pelayananTeknikModules,
  defaultSlaPeriod,
  slaContractScope,
  slaIndicators,
  slaPeriods,
  slaSignatureGroups,
  variableCostPoints,
} from '../../data/slaPelayananTeknik.js'
import { setManualSlaTarget } from '../../data/variableCostRepository.js'
import { aggregateLinkedSlaValues } from '../../data/variableMonthlyActuals.js'
import {
  fetchSlaEntries,
  fetchSlaIndicators,
  fetchSlaTargets,
  fetchSlaVersions,
  resolveReportingVersionByMonth,
  saveManualSlaEntry,
  setManualSlaUp3Target,
} from '../../data/slaRepository.js'
import {
  currentNameOf,
  ulpIdsOfUp3,
} from '../../data/organisasiPelayananTeknik.js'
import { initialJabatanForUp3 } from '../../data/jabatanPelayananTeknik.js'
import { getOrganizationScope, invalidateOrganizationMap } from '../../data/orgIdMap.js'
import { initialPensionPoliciesForUp3 } from '../../data/pensiunPelayananTeknik.js'
import {
  expireInitialOvertimeDrafts,
  getOvertimeSyncVersion,
  listOvertimeReplacements,
  listOvertimeWork,
  saveOvertimeReplacementDraft,
  saveOvertimeWorkDraft,
  submitOvertimeReplacement,
  submitOvertimeWork,
} from '../../data/overtimeReplacementRepository.js'
import { periodKeyFromLabel, periodLabelFromMonth } from '../../data/versiSlaPelayananTeknik.js'


const ROLE_NOTES = {
  up3: 'Admin UP3 - konsolidasi operasional UP3 read-only. Target Manual dapat dikelola untuk UP3 atau ULP; target Variable Cost otomatis.',
  ulp: 'Admin ULP - Target read-only. Indikator Manual dapat diedit pada ULP sendiri. Seluruh field 8 indikator Variable Cost read-only otomatis.',
}

const SLA_VARIABLE_COUNT = slaIndicators.filter((indicator) => indicator.inputMode === 'variable-cost').length
const SLA_MANUAL_COUNT = slaIndicators.length - SLA_VARIABLE_COUNT

const MANAGEMENT_ROLE_LABELS = {
  TEAM_LEADER: 'Team Leader',
  MANAGER_UNIT: 'Manager Unit',
  MANAGER_UP: 'Manager Unit Pelaksana',
  ASMAN_OPERASI: 'Asman Operasi',
  ASMAN_KEUANGAN: 'Asman Keuangan',
}

const VERSION_STATUS_LABEL = {
  ACTIVE: 'Aktif',
  ARCHIVED: 'Arsip',
  DRAFT: 'Draft',
}

function mapDatabaseVersion(version, uiUp3Id) {
  return {
    ...version,
    id: version.id,
    legacyKey: version.legacy_key,
    contractId: slaContractScope.contractId,
    up3Id: uiUp3Id,
    databaseContractId: version.contract_id,
    databaseUp3Id: version.up3_id,
    status: VERSION_STATUS_LABEL[version.status] ?? version.status,
    databaseStatus: version.status,
    period: `${version.period_start} - ${version.period_end}`,
    periodStart: version.period_start,
    periodEnd: version.period_end,
    effectiveDate: version.effective_date,
    agreementName: version.addendum_number || version.parent_contract_number,
    parentContractNumber: version.parent_contract_number,
    addendumNumber: version.addendum_number,
    metadataNote: version.notes,
    used: Boolean(version.first_used_at),
    sections: buildVersionSections(),
    targets: {},
  }
}

function versionCoversMonth(version, periodMonth) {
  if (!periodMonth || !['ACTIVE', 'ARCHIVED'].includes(version.databaseStatus)) return false
  const end = new Date(`${periodMonth}T00:00:00Z`)
  end.setUTCMonth(end.getUTCMonth() + 1)
  end.setUTCDate(0)
  const monthEnd = end.toISOString().slice(0, 10)
  return version.periodStart <= monthEnd && version.periodEnd >= periodMonth
}

// Gabung posisi database ke state lokal: baris lama selalu di-refresh
// (nama/status bisa berubah), baris baru ditambahkan. Entri lokal
// (prototype) dipertahankan.
function mergeSupabasePositions(prev, posRows) {
  const supabasePositions = (posRows ?? []).map(mapSupabasePosition)
  const incomingById = new Map(supabasePositions.map((p) => [p.id, p]))
  const existing = new Set(prev.map((j) => j.id))
  return prev
    .map((j) => (incomingById.has(j.id) ? { ...j, ...incomingById.get(j.id) } : j))
    .concat(supabasePositions.filter((p) => !existing.has(p.id)))
}

const VEHICLE_TAB_DISABLED = false

export default function SLAPelayananTeknikPage({
  onBack,
  contractId,
  role,
  onRoleChange,
  unitId,
  onUnitChange,
  up3Id,
  units,
  onUnitsChange,
  isRealScopedUser = false,
  isManagementUser = false,
  organizationAccess = [],
  managementScopes = [],
  selectedManagementScopeKey = '',
  onManagementScopeChange,
  approvalTarget = null,
  onApprovalTargetHandled,
  revisionTarget = null,
  onRevisionTargetHandled,
  revisionNotificationCount = 0,
  revisionNotifications = [],
  onOpenRevisionNotification,
  onApprovalChange,
  initialModule = null,
  initialPeriode = null,
  routeRequest = null,
  onRouteChange = null,
  customMenuAccess = null,
  customScopeLevel = 'ULP',
  customRoleCode = null,
  viewAsRoleCode = null,
  viewAsLabel = '',
}) {
  const [moduleId, setModuleId] = useState(() => {
    if (customMenuAccess) {
      const allowed = ['sla', 'variable-cost', 'lembur', 'kendaraan-ulp', 'laporan-bbm'].filter((id) => {
        if (id === 'laporan-bbm') return customRoleCode === 'CUSTOM_KOORDINATOR_AREA'
          || customRoleCode === 'CUSTOM_KOORDINATOR_ULP'
          || ['read', 'edit', 'verify'].includes(customMenuAccess?.bbm ?? 'none')
        const menu = { 'sla': 'sla', 'variable-cost': 'variable_cost', 'lembur': 'lembur', 'kendaraan-ulp': 'alat_kendaraan' }[id]
        return ['read', 'edit', 'verify'].includes(customMenuAccess?.[menu] ?? 'none')
      })
      return initialModule && allowed.includes(initialModule) ? initialModule : (allowed[0] ?? 'sla')
    }
    return VEHICLE_TAB_DISABLED && initialModule === 'kendaraan-ulp' ? 'sla' : (initialModule ?? 'sla')
  })
  const {
    employees: needsEmployeeData,
    locations: needsLocationData,
    changeRequests: needsChangeRequests,
    positions: needsPositionData,
    pensionPolicies: needsPensionPolicies,
    pollEmployees: needsEmployeePolling,
    slaVersions: needsSlaVersions,
    slaReporting: needsSlaReporting,
  } = pelayananTeknikModuleDataNeeds(moduleId)
  const [period, setPeriod] = useState(() => (
    initialModule === 'kehadiran' ? defaultSlaPeriod() : (initialPeriode ?? defaultSlaPeriod())
  ))
  // Token revisi yang sudah dikonfirmasi (termasuk lolos prompt perubahan
  // belum disimpan) sebelum form revisi boleh dibuka.
  const [activeRevisionToken, setActiveRevisionToken] = useState(null)
  const [versionId, setVersionId] = useState('')
  const [exportOpen, setExportOpen] = useState(false)
  const [changeRequests, setChangeRequests] = useState([])
  const auth = useAuth()
  const authUserId = auth?.session?.user?.id
  const [employees, setEmployees] = useState([])
  const [employeesLoaded, setEmployeesLoaded] = useState(false)
  const [employeeLoadError, setEmployeeLoadError] = useState('')
  const [employeeReloadToken, setEmployeeReloadToken] = useState(0)
  const [employeeLocations, setEmployeeLocations] = useState([])
  const [locationLoadStatus, setLocationLoadStatus] = useState('loading')
  const [locationLoadError, setLocationLoadError] = useState('')
  const [orgMap, setOrgMap] = useState(null)
  const [orgMapStatus, setOrgMapStatus] = useState('loading')
  const [orgMapError, setOrgMapError] = useState('')
  const [variableSlaTargets, setVariableSlaTargets] = useState({})
  const [slaManualSaveMessage, setSlaManualSaveMessage] = useState('')
  const [slaManualSaveError, setSlaManualSaveError] = useState('')
  const [slaManualSaving, setSlaManualSaving] = useState(false)
  const [slaLoadStatus, setSlaLoadStatus] = useState('loading')
  const [slaLoadError, setSlaLoadError] = useState('')
  const [slaReloadToken, setSlaReloadToken] = useState(0)
  const handleVariableSaved = useCallback(() => setSlaReloadToken((value) => value + 1), [])
  const [databaseIndicators, setDatabaseIndicators] = useState([])
  const [savedEntriesByUnit, setSavedEntriesByUnit] = useState({})
  const [savedTargets, setSavedTargets] = useState({})
  const actor = auth?.authority?.actor
  const previewActive = Boolean(viewAsRoleCode)
  const isSuperAdmin = !previewActive && actor?.is_super_admin === true
  const contractAccess = actor?.contract_access ?? []
  const isAdminUp3 = previewActive
    ? viewAsRoleCode === 'ADMIN_UP3'
    : contractAccess.some(
      (access) =>
        access.role === 'ADMIN_UP3' &&
        access.contract_id === orgMap?.contractUuid &&
        access.operational_up3_id === orgMap?.up3Uuid,
    )
  const isAdminUlp = previewActive
    ? viewAsRoleCode === 'ADMIN_ULP'
    : contractAccess.some(
      (access) =>
        access.role === 'ADMIN_ULP' &&
        access.contract_id === orgMap?.contractUuid &&
        access.operational_up3_id === orgMap?.up3Uuid &&
        access.operational_unit_id != null,
    )
  const managementRoles = ['TEAM_LEADER','MANAGER_UNIT','MANAGER_UP','ASMAN_OPERASI','ASMAN_KEUANGAN']
  const isManagement = isManagementUser || (actor?.organization_access ?? []).some((a) => managementRoles.includes(a.organization_role))
  const managementAccess = (actor?.organization_access ?? organizationAccess ?? []).filter((a) => managementRoles.includes(a.organization_role))
  const isUpManagement = managementAccess.some((a) => ['MANAGER_UP','ASMAN_OPERASI','ASMAN_KEUANGAN'].includes(a.organization_role))
  const managementRole = managementAccess[0]?.organization_role ?? null
  const selectedManagementScope = managementScopes.find((scope) => scope.key === selectedManagementScopeKey)
    ?? managementScopes[0]
    ?? null
  const canManageUp3Operations = isSuperAdmin || isAdminUp3 || isManagement
  const managementScopeLabel = isManagement && selectedManagementScope
    ? isUpManagement
      ? `${MANAGEMENT_ROLE_LABELS[managementRole]} · ${selectedManagementScope.internalUpName} · ${managementScopes.length} Unit Layanan terpetakan`
      : `${MANAGEMENT_ROLE_LABELS[managementRole]} · ${selectedManagementScope.internalUlName} · ${selectedManagementScope.up3Name} · ${selectedManagementScope.childUlpCount} ULP`
    : null
  const canViewAdminUp3Modules = canManageUp3Operations
  const canViewReadOnlyMasterLocations = isAdminUlp
  const isCustomRole = Boolean(customMenuAccess)
  const customMenuLevel = (menu) => customMenuAccess?.[menu] ?? 'none'
  const customCanRead = (menu) => ['read', 'edit', 'verify'].includes(customMenuLevel(menu))
  const isCustomUp3 = Boolean(customMenuAccess) && customScopeLevel === 'UP3'
  const isCustomK3 = customRoleCode === 'CUSTOM_K3' && customScopeLevel === 'ULP'
  const isCustomCoordinatorUlp = customRoleCode === 'CUSTOM_KOORDINATOR_ULP' && customScopeLevel === 'ULP'
  const isCustomCoordinatorArea = customRoleCode === 'CUSTOM_KOORDINATOR_AREA' && customScopeLevel === 'UP3'
  const canViewCustomBbm = isCustomCoordinatorArea || (isCustomCoordinatorUlp && customCanRead('bbm'))
  const canViewBbm = isSuperAdmin || isAdminUp3 || isAdminUlp || canViewCustomBbm
  const canViewKehadiran = isSuperAdmin || isAdminUp3 || isAdminUlp
  const kehadiranAccessRole = previewActive
    ? (viewAsRoleCode === 'ADMIN_UP3' ? 'admin-up3' : viewAsRoleCode === 'ADMIN_ULP' ? 'admin-ulp' : null)
    : isSuperAdmin ? 'super' : isAdminUp3 ? 'admin-up3' : isAdminUlp ? 'admin-ulp' : null
  const canViewToolIssues = isCustomK3 || isCustomCoordinatorUlp || isCustomCoordinatorArea
  const customCanEdit = (menu) => customMenuLevel(menu) === 'edit'
  const canMutateLembur = isSuperAdmin || (isAdminUlp && role === 'ulp') || isAdminUp3 || (isCustomRole && customCanEdit('lembur'))
  const canViewVehicles = isSuperAdmin || isAdminUp3 || isAdminUlp || isManagement || customCanRead('alat_kendaraan')
  const canMutateMasterLocations = isSuperAdmin
  const canReorderMasterLocations = isSuperAdmin || canManageUp3Operations
  const moduleEditorState = useRef({ dirty: false, busy: false })
  const [leavePrompt, setLeavePrompt] = useState(null)
  const handleEditorStateChange = useCallback((state) => { moduleEditorState.current = state }, [])
  const requestLeaveEditor = (action, options = {}) => {
    const { dirty, busy } = moduleEditorState.current
    if (busy) return false
    if (!dirty) { action(); return true }
    setLeavePrompt({
      description: options.description || 'Perubahan belum disimpan. Tinggalkan halaman ini?',
      onConfirm: () => {
        moduleEditorState.current = { dirty: false, busy: false }
        action()
      },
      onCancel: options.onCancel,
    })
    return false
  }
  const selectModule = (nextModule) => {
    if (nextModule === moduleId) return true
    return requestLeaveEditor(() => {
      setModuleId(nextModule)
      if (nextModule === 'kehadiran') setPeriod(defaultSlaPeriod())
    }, {
      description: 'Perubahan belum disimpan. Tinggalkan halaman ini?',
      onCancel: () => onRouteChange?.({ module: moduleId, periode: period }),
    })
  }

  useEffect(() => {
    if (!canManageUp3Operations || !approvalTarget) return
    if (approvalTarget.source === 'lembur') {
      const targetPeriod = slaPeriods.find((label) => periodKeyFromLabel(label) === approvalTarget.periodMonth) ?? periodLabelFromMonth(approvalTarget.periodMonth)
      requestLeaveEditor(() => {
        setModuleId('lembur')
        if (targetPeriod) setPeriod(targetPeriod)
      }, { description: 'Perubahan belum disimpan. Buka target persetujuan lembur?' })
    }
  }, [canManageUp3Operations, approvalTarget?.token]) // eslint-disable-line react-hooks/exhaustive-deps

  // Notifikasi revisi Admin ULP: pindahkan modul/periode ke record yang
  // dikembalikan, lalu SLALembur membuka form revisinya.
  useEffect(() => {
    if (!revisionTarget?.token) return
    if (orgMapStatus === 'loading') return
    if (!(isAdminUlp || isSuperAdmin)) {
      onRevisionTargetHandled?.()
      return
    }
    const targetPeriod = slaPeriods.find((label) => periodKeyFromLabel(label) === revisionTarget.periodMonth)
      ?? periodLabelFromMonth(revisionTarget.periodMonth)
    if (!targetPeriod) {
      onRevisionTargetHandled?.()
      return
    }
    requestLeaveEditor(() => {
      setModuleId('lembur')
      setPeriod(targetPeriod)
      setActiveRevisionToken(revisionTarget.token)
    }, { description: 'Perubahan belum disimpan. Buka revisi Lembur?' })
  }, [revisionTarget?.token, orgMapStatus]) // eslint-disable-line react-hooks/exhaustive-deps

  // Laporkan tab/periode ke URL (ditulis sebagai replace, tanpa loop).
  const routeChangeRef = useRef(onRouteChange)
  routeChangeRef.current = onRouteChange
  useEffect(() => {
    routeChangeRef.current?.({ module: moduleId, periode: period })
  }, [moduleId, period])

  const refreshLocations = useCallback(async ({ preserveOnError = false } = {}) => {
    if (!preserveOnError) setLocationLoadStatus('loading')
    setLocationLoadError('')
    try {
      const locationRows = await fetchLocationsFromSupabase()
      setEmployeeLocations(locationRows)
      setLocationLoadStatus('ready')
      return locationRows
    } catch (error) {
      setLocationLoadError(error.message || 'Gagal memuat lokasi. Data tersinkron tidak tersedia.')
      if (!preserveOnError) {
        setEmployeeLocations([])
        setLocationLoadStatus('error')
      }
      throw error
    }
  }, [])

  useEffect(() => {
    // Pemuatan data pegawai ditunda sampai modul yang membutuhkannya dibuka.
    if (!authUserId || !needsEmployeeData) return
    let cancelled = false
    // Semua role memuat bank/rekening/tarif; server (RLS + employee_sensitive_fields)
    // membatasi ke pegawai yang boleh dibaca role tersebut. Tanpa ini, form ULP
    // akan mengirim snapshot kosong dan approval menghapus data finansial valid.
    fetchEmployeesFromSupabase({
      hasSensitiveRead: true,
      includeHourlyRates: true,
    })
      .then((empResult) => {
        if (cancelled) return
        setEmployeeLoadError('')
        setEmployees(empResult.employees)
        setEmployeesLoaded(true)
      })
      .catch((error) => {
        if (!cancelled) {
          setEmployeeLoadError(error.message || 'Gagal memuat pegawai. Data tersinkron tidak tersedia.')
          setEmployeesLoaded(true)
        }
      })
    return () => { cancelled = true }
  }, [authUserId, employeeReloadToken, needsEmployeeData])

  useEffect(() => {
    // Jabatan/master posisi hanya dimuat saat modul yang memakainya dibuka.
    if (!authUserId || !needsPositionData) return
    let cancelled = false
    fetchPositionsFromSupabase()
      .then((posRows) => {
        if (!cancelled && posRows.length) {
          setJabatan((prev) => mergeSupabasePositions(prev, posRows))
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [authUserId, needsPositionData])

  useEffect(() => {
    if (!authUserId || !needsLocationData) return
    refreshLocations().catch(() => {})
  }, [authUserId, refreshLocations, needsLocationData])

  useEffect(() => {
    if (!authUserId) {
      setOrgMap(null)
      setOrgMapStatus('loading')
      setOrgMapError('')
      return undefined
    }
    let cancelled = false
    setOrgMap(null)
    setOrgMapStatus('loading')
    setOrgMapError('')
    const displayNameByLegacyKey = Object.fromEntries(
      units.map((unit) => [unit.id, currentNameOf(unit)]),
    )
    getOrganizationScope({
      up3Id,
      contractCode: slaContractScope.contractId,
      displayNameByLegacyKey,
    })
      .then((scope) => {
        if (cancelled) return
        setOrgMap(scope)
        setOrgMapStatus('ready')
      })
      .catch((error) => {
        if (cancelled) return
        setOrgMapError(error.message || 'Gagal memuat organisasi. Data tersinkron tidak tersedia.')
        setOrgMapStatus('error')
      })
    return () => { cancelled = true }
  }, [authUserId, up3Id, units])

  const refreshEmployeeChangeRequests = useCallback(async () => {
    if (!orgMap?.contractUuid || !orgMap?.up3Uuid) return
    try {
      const rows = await fetchEmployeeChangeRequests({
        contractId: orgMap.contractUuid,
        up3Id: orgMap.up3Uuid,
      })
      setChangeRequests(rows)
    } catch {
      // biarkan state lama agar UI tidak kosong saat RLS menolak
    }
  }, [orgMap?.contractUuid, orgMap?.up3Uuid])

  useEffect(() => {
    if (!needsChangeRequests) return
    refreshEmployeeChangeRequests().catch(() => {})
  }, [needsChangeRequests, refreshEmployeeChangeRequests])

  const refreshPensionPolicies = useCallback(async () => {
    if (!orgMap?.contractUuid || !orgMap?.up3Uuid) return
    try {
      const rows = await fetchPensionPolicies({
        contractId: orgMap.contractUuid,
        up3Id: orgMap.up3Uuid,
      })
      if (rows.length) setPensionPolicies(rows)
    } catch {
      // fallback ke policy lokal
    }
  }, [orgMap?.contractUuid, orgMap?.up3Uuid])

  useEffect(() => {
    if (!needsPensionPolicies) return
    refreshPensionPolicies().catch(() => {})
  }, [needsPensionPolicies, refreshPensionPolicies])

  const refreshEmployees = useCallback(async () => {
    setEmployeeReloadToken((t) => t + 1)
    await refreshEmployeeChangeRequests()
  }, [refreshEmployeeChangeRequests])

  const refreshPositions = useCallback(async () => {
    const posRows = await fetchPositionsFromSupabase()
    setJabatan((prev) => mergeSupabasePositions(prev, posRows))
    return posRows
  }, [])

  const employeeSyncAtRef = useRef(0)
  // Sinkron lintas sesi/role tetap berjalan, tetapi dibatasi agar tab yang
  // dibiarkan terbuka tidak membanjiri Data API dan log Supabase.
  useEffect(() => {
    if (!authUserId || !needsEmployeePolling) return undefined
    employeeSyncAtRef.current = Date.now()
    const onFocus = () => {
      if (Date.now() - employeeSyncAtRef.current < 60000) return
      employeeSyncAtRef.current = Date.now()
      refreshEmployees().catch(() => {})
    }
    window.addEventListener('focus', onFocus)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        employeeSyncAtRef.current = Date.now()
        refreshEmployees().catch(() => {})
      }
    }, 300000)
    return () => {
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
  }, [authUserId, refreshEmployees, needsEmployeePolling])
  const [pensionPolicies, setPensionPolicies] = useState(() =>
    initialPensionPoliciesForUp3(slaContractScope.contractId, up3Id),
  )
  const [jabatan, setJabatan] = useState(() =>
    initialJabatanForUp3(slaContractScope.contractId, up3Id),
  )
  const [signatureGroups, setSignatureGroups] = useState(() =>
    slaSignatureGroups.map((group) => ({
      ...group,
      signatories: group.signatories.map((signatory) => ({ ...signatory })),
    })),
  )
  const [versions, setVersions] = useState([])
  const [entriesByUnit, setEntriesByUnit] = useState({})
  const [targets, setTargets] = useState({})
  const [lemburRecords, setLemburRecords] = useState([])
  const [lemburLoadStatus, setLemburLoadStatus] = useState('idle')
  const [lemburLoadedPeriod, setLemburLoadedPeriod] = useState('')
  const [lemburLoadError, setLemburLoadError] = useState('')
  const lemburRequestId = useRef(0)

  const activeModule = pelayananTeknikModules.find((module) => module.id === moduleId)
  const up3Unit = units.find((unit) => unit.type === 'UP3' && unit.id === up3Id) ?? null
  const ulpUnits = units.filter(
    (unit) => unit.type === 'ULP' && unit.parentUnitId === up3Id,
  )
  const scopedUnits = [up3Unit, ...ulpUnits].filter(Boolean)
  const scopedVersions = versions.filter(
    (version) =>
      version.contractId === slaContractScope.contractId &&
      version.up3Id === up3Id,
  )
  const scopedUnitIds = [up3Id, ...ulpIdsOfUp3(units, up3Id)]
  const effectiveUnitId = scopedUnitIds.includes(unitId)
    ? unitId
    : role === 'ulp'
      ? null
      : (ulpUnits[0]?.id ?? up3Id)
  const selectedUnitUuid = orgMap?.units.find(
    (entry) => entry.uuid === effectiveUnitId || entry.legacyKey === effectiveUnitId,
  )?.uuid ?? null
  const adminUlpAccess = isAdminUlp && previewActive
    ? { operational_unit_id: selectedUnitUuid }
    : contractAccess.find(
      (access) =>
        access.role === 'ADMIN_ULP' &&
        access.contract_id === orgMap?.contractUuid &&
        access.operational_up3_id === orgMap?.up3Uuid,
    )
  const lemburUnitUuid = role === 'ulp'
    ? isAdminUlp
      ? adminUlpAccess?.operational_unit_id ?? null
      : selectedUnitUuid
    : null
  const lemburPeriodMonth = periodKeyFromLabel(period)
  const selectedUnit = units.find((unit) => unit.id === effectiveUnitId)
  const isUp3View = effectiveUnitId === up3Id

  const masterLocationUnits = (orgMap?.units ?? []).map((unit) => ({
    id: unit.uuid,
    type: unit.type,
    parentUnitId: unit.parentUuid,
    status: unit.status,
    nameHistory: [
      {
        id: `org-name-${unit.uuid}`,
        name: unit.displayName,
        validFrom: null,
        validTo: null,
      },
    ],
  }))
  const masterLocationUnitId = orgMap?.units.find(
    (unit) => unit.uuid === effectiveUnitId || unit.legacyKey === effectiveUnitId,
  )?.uuid ?? null
  const masterLocationContractScope = orgMap
    ? { ...slaContractScope, contractId: orgMap.contractUuid }
    : slaContractScope
  const slaUnitIds = [
    ...new Set([
      ...units.map((unit) => unit.id),
      ...versions.map((version) => version.up3Id).filter(Boolean),
      slaContractScope.up3.id,
    ]),
  ]

  const periodMonth = periodKeyFromLabel(period)
  const reportingVersions = scopedVersions.filter((version) => versionCoversMonth(version, periodMonth))
  const selectedVersion = reportingVersions.find((version) => version.id === versionId) ?? null
  const flatIndicators = selectedVersion
    ? flattenVersionIndicators(selectedVersion)
    : []

  const slaReportingPeriodMonth = needsSlaReporting ? periodMonth : null
  useEffect(() => {
    if (!needsSlaVersions) return undefined
    if (!orgMap?.contractUuid || !orgMap?.up3Uuid || (needsSlaReporting && !slaReportingPeriodMonth)) {
      setVersions([])
      setVersionId('')
      return undefined
    }
    let cancelled = false
    if (needsSlaReporting) {
      setSlaLoadStatus('loading')
      setSlaLoadError('')
    }
    const requests = [fetchSlaVersions({ contractId: orgMap.contractUuid, up3Id: orgMap.up3Uuid })]
    if (needsSlaReporting) {
      requests.push(resolveReportingVersionByMonth({
        contractId: orgMap.contractUuid,
        up3Id: orgMap.up3Uuid,
        periodMonth: slaReportingPeriodMonth,
      }))
    }
    Promise.all(requests)
      .then(([versionRows, reportingVersion]) => {
        if (cancelled) return
        setVersions(versionRows.map((row) => mapDatabaseVersion(row, up3Id)))
        setVersionId(reportingVersion?.id ?? '')
        if (needsSlaReporting && !reportingVersion) setSlaLoadStatus('ready')
      })
      .catch((error) => {
        if (cancelled) return
        setVersions([])
        setVersionId('')
        if (needsSlaReporting) {
          setSlaLoadError(error.message || 'Gagal memuat versi SLA. Data tersinkron tidak tersedia.')
          setSlaLoadStatus('error')
        }
      })
    return () => { cancelled = true }
  }, [orgMap?.contractUuid, orgMap?.up3Uuid, slaReportingPeriodMonth, up3Id, needsSlaVersions, needsSlaReporting])

  useEffect(() => {
    if (!needsSlaReporting || !selectedVersion || !orgMap?.contractUuid || !orgMap?.up3Uuid) {
      setEntriesByUnit({})
      setSavedEntriesByUnit({})
      setTargets({})
      setSavedTargets({})
      setDatabaseIndicators([])
      setVariableSlaTargets({})
      return undefined
    }
    let cancelled = false
    setSlaLoadStatus('loading')
    setSlaLoadError('')
    const ulpOrgUnits = (orgMap.units ?? []).filter((unit) => unit.type === 'ULP')
    const unitIds = ulpOrgUnits.map((unit) => unit.uuid)
    Promise.all([
      fetchSlaIndicators({ versionId: selectedVersion.id }),
      fetchSlaTargets({
        contractId: orgMap.contractUuid,
        up3Id: orgMap.up3Uuid,
        versionId: selectedVersion.id,
        periodMonth,
      }),
      fetchSlaEntries({
        contractId: orgMap.contractUuid,
        up3Id: orgMap.up3Uuid,
        versionId: selectedVersion.id,
        periodMonth,
        unitIds,
      }),
    ])
      .then(([indicatorRows, targetRows, entryRows]) => {
        if (cancelled) return
        const legacyByIndicatorId = new Map(indicatorRows.map((row) => [row.id, row.legacy_key]))
        const pointByIndicatorId = new Map(indicatorRows.map((row) => [row.id, row.point_code]))
        const uiUnitByUuid = new Map(ulpOrgUnits.map((unit) => [unit.uuid, unit.legacyKey ?? unit.uuid]))
        const nextEntries = {}
        entryRows.forEach((row) => {
          const uiUnitId = uiUnitByUuid.get(row.unit_id)
          const indicatorId = legacyByIndicatorId.get(row.indicator_id)
          if (!uiUnitId || !indicatorId) return
          nextEntries[uiUnitId] ??= {}
          nextEntries[uiUnitId][indicatorId] = {
            unit: row.measurement_unit,
            wo: row.work_order,
            realization: row.realization,
            achievement: row.achievement,
          }
        })
        const consolidated = {}
        ulpOrgUnits.forEach((unit) => {
          const unitEntries = nextEntries[unit.legacyKey ?? unit.uuid] ?? {}
          Object.entries(unitEntries).forEach(([indicatorId, entry]) => {
            const aggregate = consolidated[indicatorId] ?? { unit: null, wo: 0, realization: 0, achievement: null }
            const candidateUnit = String(entry.unit ?? '').trim()
            if (candidateUnit && (!aggregate.unit || candidateUnit.localeCompare(aggregate.unit) < 0)) aggregate.unit = candidateUnit
            aggregate.wo += Number(entry.wo ?? 0)
            aggregate.realization += Number(entry.realization ?? 0)
            consolidated[indicatorId] = aggregate
          })
        })
        nextEntries[up3Id] = consolidated

        const nextTargets = {}
        targetRows.forEach((row) => {
          const indicatorId = legacyByIndicatorId.get(row.indicator_id)
          if (!indicatorId) return
          const target = nextTargets[indicatorId] ?? { up3: null, ulp: null, ulpTargets: {} }
          if (row.target_scope === 'UP3') target.up3 = row.target_value
          else {
            const uiUnitId = uiUnitByUuid.get(row.unit_id)
            if (uiUnitId) target.ulpTargets[uiUnitId] = row.target_value
          }
          nextTargets[indicatorId] = target
        })
        const nextVariableTargets = {}
        const activeUlpOrgUnits = ulpOrgUnits.filter((unit) => unit.status === 'Aktif')
        indicatorRows.forEach((row) => {
          if (!variableCostPoints.has(row.point_code) || row.input_mode !== 'VARIABLE_COST') return
          const indicatorTarget = nextTargets[row.legacy_key] ?? { up3: null, ulp: null, ulpTargets: {} }
          const values = activeUlpOrgUnits.map((unit) => indicatorTarget.ulpTargets[unit.legacyKey ?? unit.uuid]).filter((value) => value != null)
          indicatorTarget.up3 = values.length ? values.reduce((sum, value) => sum + Number(value), 0) : null
          consolidated[row.legacy_key] = {
            unit: row.measurement_unit,
            ...aggregateLinkedSlaValues(
              activeUlpOrgUnits.map((unit) => nextEntries[unit.legacyKey ?? unit.uuid]?.[row.legacy_key]),
              values.length === activeUlpOrgUnits.length ? indicatorTarget.up3 : null,
            ),
          }
          nextTargets[row.legacy_key] = indicatorTarget
          nextVariableTargets[row.point_code] = isUp3View
            ? indicatorTarget.up3
            : indicatorTarget.ulpTargets[effectiveUnitId] ?? null
        })
        setDatabaseIndicators(indicatorRows)
        setEntriesByUnit(nextEntries)
        setSavedEntriesByUnit(nextEntries)
        setTargets(nextTargets)
        setSavedTargets(nextTargets)
        setVariableSlaTargets(nextVariableTargets)
        setSlaLoadStatus('ready')
      })
      .catch((error) => {
        if (cancelled) return
        setEntriesByUnit({})
        setTargets({})
        setVariableSlaTargets({})
        setSlaLoadError(error.message || 'Gagal memuat snapshot SLA. Data tersinkron tidak tersedia.')
        setSlaLoadStatus('error')
      })
    return () => { cancelled = true }
  }, [needsSlaReporting, selectedVersion?.id, orgMap?.contractUuid, orgMap?.up3Uuid, periodMonth, up3Id, isUp3View, effectiveUnitId, slaReloadToken])
  const authorizedModules = pelayananTeknikModules.filter((module) => {
    if (isCustomRole) {
      if (module.id === 'laporan-bbm') return canViewCustomBbm
      const menuKey = {
        sla: 'sla',
        'variable-cost': 'variable_cost',
        lembur: 'lembur',
        'kendaraan-ulp': 'alat_kendaraan',
      }[module.id]
      return Boolean(menuKey && customCanRead(menuKey))
    }
    if (module.id === 'kendaraan-ulp') return canViewVehicles
    if (module.id === 'laporan-bbm') return canViewBbm
    if (module.id === 'kehadiran') return canViewKehadiran
    return (
      !module.adminOnly ||
      canViewAdminUp3Modules ||
      (module.id === 'master-lokasi' && canViewReadOnlyMasterLocations)
    )
  })
  const visibleModules =
    canViewReadOnlyMasterLocations && !canViewAdminUp3Modules
      ? [
          ...authorizedModules.filter((module) => module.id !== 'master-lokasi'),
          authorizedModules.find((module) => module.id === 'master-lokasi'),
        ].filter(Boolean)
      : authorizedModules

  // Terapkan rute dari URL (refresh / Back-Forward); modul tak dikenal/diizinkan diabaikan.
  // Validasi modul menunggu orgMap karena izin modul admin bergantung padanya.
  const primaryModuleIds = ['sla', 'variable-cost', 'lembur', 'kendaraan-ulp', 'laporan-bbm', 'kehadiran']
  const isCustomMenuVisible = (id) => {
    if (!isCustomRole) return true
    if (id === 'laporan-bbm') return canViewCustomBbm
    if (id === 'kehadiran') return false
    const menu = { sla: 'sla', 'variable-cost': 'variable_cost', lembur: 'lembur', 'kendaraan-ulp': 'alat_kendaraan' }[id]
    return Boolean(menu && customCanRead(menu))
  }
  const defaultVisibleModule = isCustomRole
    ? (primaryModuleIds.find((id) => isCustomMenuVisible(id)) ?? 'sla')
    : 'sla'
  const initialModuleCheckedRef = useRef(false)
  useEffect(() => {
    if (initialModuleCheckedRef.current || visibleModules.length === 0) return
    if (orgMapStatus === 'loading') return
    initialModuleCheckedRef.current = true
    if (initialModule && !visibleModules.some((module) => module.id === initialModule)) {
      setModuleId(defaultVisibleModule)
    }
  }, [defaultVisibleModule, initialModule, visibleModules, orgMapStatus])
  useEffect(() => {
    if (!routeRequest) return
    if (VEHICLE_TAB_DISABLED && routeRequest.module === 'kendaraan-ulp') {
      selectModule(defaultVisibleModule)
      return
    }
    if (routeRequest.module && orgMapStatus === 'loading') return
    if (routeRequest.module && routeRequest.module !== moduleId
      && visibleModules.some((module) => module.id === routeRequest.module)) {
      if (!selectModule(routeRequest.module)) return
    } else if (!routeRequest.module && moduleId !== defaultVisibleModule) {
      if (!selectModule(defaultVisibleModule)) return
    }
    if ((routeRequest.module || moduleId) !== 'kehadiran'
      && routeRequest.periode
      && slaPeriods.includes(routeRequest.periode)
      && routeRequest.periode !== period) {
      requestLeaveEditor(() => setPeriod(routeRequest.periode), {
        description: 'Perubahan belum disimpan. Ganti periode aktif?',
        onCancel: () => onRouteChange?.({ module: moduleId, periode: period }),
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeRequest?.token, orgMapStatus])

  const lemburRefreshInFlight = useRef(false)

  const refreshLembur = useCallback(async (options = {}) => {
    if (!orgMap?.contractUuid || !orgMap?.up3Uuid || (role === 'ulp' && !lemburUnitUuid)) {
      setLemburRecords([])
      setLemburLoadStatus('idle')
      setLemburLoadedPeriod('')
      return
    }
    // Refresh latar (sinkron/fokus) tidak boleh menumpuk dengan request berjalan;
    // request foreground (simpan/coba lagi) tetap jalan, state dijaga requestId.
    if (options.background && lemburRefreshInFlight.current) return
    const requestId = ++lemburRequestId.current
    lemburRefreshInFlight.current = true
    if (!options.background) {
      setLemburLoadStatus('loading')
      setLemburLoadedPeriod('')
    }
    setLemburLoadError('')
    if (!options.background) setLemburRecords([])
    try {
      // Sinkronkan draf yang melewati batas sebelum daftar ditampilkan.
      if (canMutateLembur) {
        await expireInitialOvertimeDrafts({
          contractId: orgMap.contractUuid,
          up3Id: orgMap.up3Uuid,
          unitId: lemburUnitUuid,
        }).catch(() => {})
      }
      const [repRows, workRows] = await Promise.all([
        listOvertimeReplacements({
          contractId: orgMap.contractUuid,
          up3Id: orgMap.up3Uuid,
          unitId: lemburUnitUuid,
          periodMonth: lemburPeriodMonth,
        }),
        listOvertimeWork({
          contractId: orgMap.contractUuid,
          up3Id: orgMap.up3Uuid,
          unitId: lemburUnitUuid,
          periodMonth: lemburPeriodMonth,
        }),
      ])
      if (requestId !== lemburRequestId.current) return
      setLemburRecords([...repRows, ...workRows])
      setLemburLoadedPeriod(lemburPeriodMonth)
      setLemburLoadStatus('ready')
    } catch (error) {
      if (requestId !== lemburRequestId.current) return
      setLemburLoadError(error.message || 'Gagal memuat data lembur. Data tersinkron tidak tersedia.')
      if (!options.background) {
        setLemburLoadStatus('error')
        setLemburLoadedPeriod('')
      }
    } finally {
      if (requestId === lemburRequestId.current) lemburRefreshInFlight.current = false
    }
  }, [orgMap?.contractUuid, orgMap?.up3Uuid, role, lemburUnitUuid, lemburPeriodMonth, canMutateLembur])

  const refreshLemburAndApprovals = useCallback(async (options = {}) => {
    await refreshLembur(options)
    await onApprovalChange?.()
  }, [refreshLembur, onApprovalChange])

  const lemburSyncKeyRef = useRef(null)
  const lemburSyncAtRef = useRef(0)
  useEffect(() => {
    if (moduleId !== 'lembur' || !authUserId) return undefined
    lemburSyncAtRef.current = Date.now()
    refreshLembur()
    // Sinkron lintas role: cek versi ringan dulu, refresh penuh hanya bila
    // ada perubahan (approval/revisi/upload di sesi lain).
    const syncOnce = async () => {
      lemburSyncAtRef.current = Date.now()
      try {
        const version = await getOvertimeSyncVersion({
          contractId: orgMap?.contractUuid,
          up3Id: orgMap?.up3Uuid,
          unitId: lemburUnitUuid,
          periodMonth: lemburPeriodMonth,
        })
        const key = `${version.version ?? 'none'}|${version.activityCount}|${version.submittedCount}`
        if (lemburSyncKeyRef.current !== key) {
          lemburSyncKeyRef.current = key
          await refreshLembur({ background: true })
        }
      } catch {
        // Abaikan; dicoba lagi pada tick berikutnya.
      }
    }
    const onFocus = () => {
      if (Date.now() - lemburSyncAtRef.current < 60000) return
      syncOnce().catch(() => {})
    }
    window.addEventListener('focus', onFocus)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncOnce().catch(() => {})
      }
    }, 120000)
    return () => {
      lemburRequestId.current += 1
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleId, authUserId, refreshLembur])

  const saveLembur = async (id, draft, options = {}) => {
    try {
      const activityId = await saveOvertimeReplacementDraft({
        activityId: id,
        contractId: orgMap.contractUuid,
        up3Id: orgMap.up3Uuid,
        ...draft,
      })
      if (!options.skipRefresh) await refreshLembur()
      return {
        ok: true,
        activityId,
        message: id ? 'Draft diperbarui — Data tersinkron.' : 'Draft disimpan — Data tersinkron. Lengkapi evidence sebelum mengajukan.',
      }
    } catch (error) {
      return { ok: false, message: error.message || 'Gagal menyimpan Draft. Data tersinkron tidak tersedia.' }
    }
  }

  const saveWorkLembur = async (id, draft, options = {}) => {
    try {
      const activityId = await saveOvertimeWorkDraft({
        activityId: id,
        contractId: orgMap.contractUuid,
        up3Id: orgMap.up3Uuid,
        ...draft,
      })
      if (!options.skipRefresh) await refreshLembur()
      return {
        ok: true,
        activityId,
        message: id ? 'Draft diperbarui — Data tersinkron.' : 'Draft disimpan — Data tersinkron. Lengkapi evidence sebelum mengajukan.',
      }
    } catch (error) {
      return { ok: false, message: error.message || 'Gagal menyimpan Draft. Data tersinkron tidak tersedia.' }
    }
  }

  const submitLembur = async (activityId, options = {}) => {
    try {
      await submitOvertimeReplacement(activityId)
      if (!options.skipRefresh) await refreshLembur()
      return { ok: true, message: 'Lembur diajukan dan menunggu approval.' }
    } catch (error) {
      return { ok: false, message: error.message || 'Gagal mengajukan Lembur.' }
    }
  }

  const submitWorkLembur = async (activityId, options = {}) => {
    try {
      await submitOvertimeWork(activityId)
      if (!options.skipRefresh) await refreshLembur()
      return { ok: true, message: 'Lembur diajukan dan menunggu approval.' }
    } catch (error) {
      return { ok: false, message: error.message || 'Gagal mengajukan Lembur.' }
    }
  }

  useEffect(() => {
    setJabatan((prev) =>
      prev.some(
        (item) =>
          item.contractId === slaContractScope.contractId &&
          item.up3Id === up3Id,
      )
        ? prev
        : [...prev, ...initialJabatanForUp3(slaContractScope.contractId, up3Id)],
    )
  }, [up3Id])

  useEffect(() => {
    setPensionPolicies((prev) =>
      prev.some(
        (policy) =>
          policy.contractId === slaContractScope.contractId &&
          policy.up3Id === up3Id,
      )
        ? prev
        : [...prev, ...initialPensionPoliciesForUp3(slaContractScope.contractId, up3Id)],
    )
  }, [up3Id])

  useEffect(() => {
    if (orgMapStatus === 'loading') return
    const canViewActiveModule =
      isCustomRole
        ? isCustomMenuVisible(activeModule?.id)
        : activeModule?.id === 'kendaraan-ulp'
          ? canViewVehicles && !VEHICLE_TAB_DISABLED
          : !activeModule?.adminOnly ||
            canViewAdminUp3Modules ||
            (activeModule?.id === 'master-lokasi' && canViewReadOnlyMasterLocations)
    if (!canViewActiveModule) {
      setModuleId(defaultVisibleModule)
    }
  }, [activeModule, canViewAdminUp3Modules, canViewReadOnlyMasterLocations, canViewVehicles, defaultVisibleModule, isCustomRole, orgMapStatus])

  const isActiveReportingVersion = selectedVersion?.databaseStatus === 'ACTIVE'
  const isOwnAdminUlp = isAdminUlp && selectedUnitUuid === adminUlpAccess?.operational_unit_id
  const canEditManualOperations = Boolean(
    isActiveReportingVersion && !isUp3View && (isOwnAdminUlp || isSuperAdmin || (isCustomRole && customCanEdit('sla'))),
  )
  const canEditTarget = Boolean(isActiveReportingVersion && canManageUp3Operations)

  const updateEntries = (nextEntries) => {
    if (!canEditManualOperations) return
    setEntriesByUnit((current) => ({ ...current, [effectiveUnitId]: nextEntries }))
  }

  const manualIndicators = flatIndicators.filter(
    (indicator) => indicator.inputMode !== 'variable-cost' && !variableCostPoints.has(indicator.point),
  )

  const handleSaveManualSlaEntries = async () => {
    if (!canEditManualOperations || !selectedVersion || !selectedUnitUuid) return
    const currentEntries = entriesByUnit[effectiveUnitId] ?? {}
    const persistedEntries = savedEntriesByUnit[effectiveUnitId] ?? {}
    const changes = manualIndicators.filter((indicator) => {
      const current = currentEntries[indicator.id] ?? {}
      const persisted = persistedEntries[indicator.id] ?? {}
      return ['unit', 'wo', 'realization', 'achievement'].some((field) => (current[field] ?? null) !== (persisted[field] ?? null))
    })
    setSlaManualSaveError('')
    setSlaManualSaveMessage('')
    if (!changes.length) {
      setSlaManualSaveMessage('Tidak ada perubahan data SLA.')
      return
    }
    setSlaManualSaving(true)
    try {
      await Promise.all(changes.map((indicator) => {
        const databaseIndicator = databaseIndicators.find((row) => row.legacy_key === indicator.id)
        if (!databaseIndicator) throw new Error(`Indikator ${indicator.point} tidak ditemukan pada versi database.`)
        const entry = currentEntries[indicator.id] ?? {}
        return saveManualSlaEntry({
          contractId: orgMap.contractUuid,
          up3Id: orgMap.up3Uuid,
          unitId: selectedUnitUuid,
          versionId: selectedVersion.id,
          indicatorId: databaseIndicator.id,
          periodMonth,
          measurementUnit: entry.unit,
          workOrder: entry.wo ?? null,
          realization: entry.realization ?? null,
          achievement: entry.achievement ?? null,
        })
      }))
      setSlaManualSaveMessage(`${changes.length} baris SLA berhasil disimpan.`)
      setSlaReloadToken((value) => value + 1)
    } catch (error) {
      setSlaManualSaveError(error.message || 'Gagal menyimpan data SLA.')
    } finally {
      setSlaManualSaving(false)
    }
  }

  const handleSaveManualSlaTargets = async () => {
    if (!canEditTarget || (!isUp3View && !selectedUnitUuid) || !orgMap?.contractUuid || !orgMap?.up3Uuid || !selectedVersion) return
    setSlaManualSaveError(''); setSlaManualSaveMessage('')
    try {
      const changes = manualIndicators.flatMap((indicator) => {
        const current = targets[indicator.id] ?? { up3: null, ulpTargets: {} }
        const persisted = savedTargets[indicator.id] ?? { up3: null, ulpTargets: {} }
        const value = isUp3View ? current.up3 : current.ulpTargets?.[effectiveUnitId]
        const oldValue = isUp3View ? persisted.up3 : persisted.ulpTargets?.[effectiveUnitId]
        return (value ?? null) === (oldValue ?? null) ? [] : [{ indicator, value }]
      })
      if (!changes.length) {
        setSlaManualSaveMessage('Tidak ada perubahan target.')
        return
      }
      if (changes.some(({ value }) => value == null || !Number.isFinite(Number(value)))) {
        throw new Error('Target yang diubah wajib berupa angka.')
      }
      setSlaManualSaving(true)
      await Promise.all(changes.map(({ indicator, value }) => {
        const databaseIndicator = databaseIndicators.find((row) => row.legacy_key === indicator.id)
        if (!databaseIndicator) throw new Error(`Indikator ${indicator.point} tidak ditemukan pada versi database.`)
        const common = {
          contractId: orgMap.contractUuid,
          up3Id: orgMap.up3Uuid,
          versionId: selectedVersion.id,
          indicatorId: databaseIndicator.id,
          periodMonth,
          targetValue: Number(value),
        }
        return isUp3View
          ? setManualSlaUp3Target(common)
          : setManualSlaTarget({ ...common, unitId: selectedUnitUuid })
      }))
      setSlaManualSaveMessage(`${changes.length} target berhasil disimpan.`)
      setSlaReloadToken((value) => value + 1)
    } catch (e) {
      setSlaManualSaveError(e.message || 'Gagal menyimpan target.')
    } finally {
      setSlaManualSaving(false)
    }
  }

  const exportScopeLabel = isUp3View
    ? `SLA UP3 ${(currentNameOf(up3Unit) ?? '').replace(/^UP3\s+/, '')}`
    : `SLA ULP ${(currentNameOf(selectedUnit) ?? '').replace(/^ULP\s+/, '')}`
  const slaScopeLabel = isUp3View
    ? 'Konsolidasi UP3'
    : currentNameOf(selectedUnit) ?? effectiveUnitId

  return (
    <div className={`page page-sla${moduleId === 'kehadiran' ? ' page-kehadiran' : ''}`}>
      <header className={`pt-page-header${moduleId === 'kendaraan-ulp' ? ' pt-page-header-vehicle' : ''}`}>
        <div>
          <h1 className="page-title">Pelayanan Teknik</h1>
        </div>
        <button type="button" className="back-button pt-back-button" onClick={() => requestLeaveEditor(() => onBack?.(), { description: 'Perubahan belum disimpan. Kembali ke dashboard?' })}>
          <Icon name="arrow-left" size={16} /> Dashboard
        </button>
      </header>

      {previewActive && (
        <div className="sla-preview-banner" role="status">
          <strong>Pratinjau akses: {viewAsLabel || viewAsRoleCode}</strong>
          <span>Menu dan tombol mengikuti role ini. Perubahan data dinonaktifkan selama pratinjau.</span>
        </div>
      )}

      {isManagement && managementScopeLabel && moduleId !== 'sla' && (
        <div className="sla-role-banner sla-role-banner-mgmt" style={{ marginTop: 8 }}>{managementScopeLabel}</div>
      )}
      {isUpManagement && managementScopes.length > 1 && (
        <label className="sla-context-field" style={{ marginTop: 8, maxWidth: 360 }}>
          <span className="sla-context-label">Scope Unit Layanan</span>
          <select
            className="sla-context-select"
            value={selectedManagementScope?.key ?? ''}
            onChange={(event) => { const value = event.target.value; requestLeaveEditor(() => onManagementScopeChange?.(value), { description: 'Perubahan belum disimpan. Ganti scope unit layanan?' }) }}
          >
            {managementScopes.map((scope) => (
              <option key={scope.key} value={scope.key}>{scope.internalUlName}</option>
            ))}
          </select>
        </label>
      )}

      {isCustomRole && visibleModules.length === 0 ? (
        <StatePanel state="empty" title="Belum ada akses menu">
          <p>Role Anda belum memiliki akses ke menu Pelayanan Teknik. Hubungi Super Admin.</p>
        </StatePanel>
      ) : moduleId === 'pengaturan-lembur' && orgMapStatus === 'loading' ? (
        <StatePanel state="loading" title="Memuat pengaturan Lembur" />
      ) : moduleId === 'pengaturan-lembur' && (orgMapStatus === 'error' || !orgMap) ? (
        <StatePanel state="error" title="Pengaturan Lembur tidak tersedia">
          {orgMapError || 'Organisasi tidak tersedia.'}
        </StatePanel>
      ) : moduleId === 'pengaturan-lembur' ? (
        <SLAPengaturanLembur
          contractId={orgMap.contractUuid}
          up3Id={orgMap.up3Uuid}
          up3Name={orgMap.units.find((unit) => unit.uuid === orgMap.up3Uuid)?.displayName}
          isSuperAdmin={isSuperAdmin}
        />
      ) : moduleId === 'pengaturan-sla' ? (
        <SLAPengaturanSLA
          versions={scopedVersions}
          units={scopedUnits}
          contractScope={slaContractScope}
          orgMap={orgMap}
          lifecycleReadOnly
        />
      ) : moduleId === 'master-penandatangan' ? (
        <SLAMasterPenandatangan
          contractScope={slaContractScope}
          up3Id={up3Id}
          units={scopedUnits}
          signatureGroups={signatureGroups}
          onSignatureGroupsChange={setSignatureGroups}
        />
      ) : moduleId === 'master-organisasi' ? (
        <SLAMasterOrganisasi
          contractScope={slaContractScope}
          up3Id={up3Id}
          role={role}
          units={units}
          onUnitsChange={isRealScopedUser ? () => {} : onUnitsChange}
          referencesContext={{ employees, signatureGroups, slaUnitIds }}
        />
      ) : moduleId === 'master-lokasi' && orgMapStatus === 'loading' ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Memuat organisasi</h2>
          <p className="placeholder-text">Menyiapkan hierarki Master Lokasi — Data tersinkron.</p>
        </section>
      ) : moduleId === 'master-lokasi' && orgMapStatus === 'error' ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Organisasi tidak dapat dimuat</h2>
          <p className="sla-blocked-note">{orgMapError}</p>
        </section>
      ) : moduleId === 'master-lokasi' && locationLoadStatus === 'loading' ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Memuat lokasi</h2>
          <p className="placeholder-text">Menyiapkan Master Lokasi — Data tersinkron.</p>
        </section>
      ) : moduleId === 'master-lokasi' && locationLoadStatus === 'error' ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Lokasi tidak dapat dimuat</h2>
          <p className="sla-blocked-note">{locationLoadError}</p>
        </section>
      ) : moduleId === 'master-lokasi' ? (
        <SLAMasterLokasi
          contractScope={masterLocationContractScope}
          up3Id={orgMap.up3Uuid}
          units={masterLocationUnits}
          locations={employeeLocations}
          role={role}
          unitId={masterLocationUnitId}
          canMutate={canMutateMasterLocations}
          canReorder={canReorderMasterLocations}
          onCreateLocation={async (draft) => {
            await createKantorJaga({
              ...draft,
              contractId: orgMap.contractUuid,
            })
            await refreshLocations()
          }}
          onRenameLocation={async (draft) => {
            await renameKantorJaga(draft)
            await refreshLocations()
          }}
          onStatusLocation={async (draft) => {
            await setKantorJagaStatus(draft)
            await refreshLocations()
          }}
          onDeleteLocation={async (locationId) => {
            await deleteKantorJaga(locationId)
            await refreshLocations()
          }}
          onReorderUnits={async (unitIds) => {
            await reorderOrganizationUnits(unitIds)
          }}
          onRefreshUnits={async () => {
            invalidateOrganizationMap()
            const scope = await getOrganizationScope({
              up3Id,
              contractCode: slaContractScope.contractId,
              displayNameByLegacyKey: Object.fromEntries(
                units.map((unit) => [unit.id, currentNameOf(unit)]),
              ),
            })
            setOrgMap(scope)
          }}
          onReorderLocations={async (locationIds) => {
            await reorderLocations(locationIds)
          }}
          onRefreshLocations={async () => {
            await refreshLocations({ preserveOnError: true })
          }}
          referencesContext={{ employees, changeRequests }}
        />
      ) : moduleId === 'master-jabatan' ? (
        <SLAMasterJabatan
          contractScope={slaContractScope}
          up3Id={up3Id}
          contractUuid={orgMap?.contractUuid ?? null}
          up3Uuid={orgMap?.up3Uuid ?? null}
          jabatan={jabatan}
          onJabatanChange={setJabatan}
          onRefreshPositions={refreshPositions}
        />
      ) : moduleId === 'database-pegawai' && orgMapStatus === 'loading' ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Memuat organisasi</h2>
          <p className="placeholder-text">Menyiapkan unit dan lokasi Master Pegawai — Data tersinkron.</p>
        </section>
      ) : moduleId === 'database-pegawai' && orgMapStatus === 'error' ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Organisasi tidak dapat dimuat</h2>
          <p className="sla-blocked-note">{orgMapError}</p>
        </section>
      ) : moduleId === 'database-pegawai' && locationLoadStatus === 'loading' ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Memuat lokasi</h2>
          <p className="placeholder-text">Menyiapkan lokasi penempatan — Data tersinkron.</p>
        </section>
      ) : moduleId === 'database-pegawai' && locationLoadStatus === 'error' ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Lokasi tidak dapat dimuat</h2>
          <p className="sla-blocked-note">{locationLoadError}</p>
        </section>
      ) : moduleId === 'database-pegawai' ? (
        <SLADatabasePegawai
          contractScope={slaContractScope}
          up3Id={up3Id}
          units={scopedUnits}
          employees={employees}
          onEmployeesChange={setEmployees}
          changeRequests={changeRequests}
          onChangeRequestsChange={setChangeRequests}
          jabatan={jabatan}
          role={role}
          unitId={effectiveUnitId}
          pensionPolicies={pensionPolicies}
          onPensionPoliciesChange={setPensionPolicies}
          locations={employeeLocations}
          orgMap={orgMap}
          onRefreshEmployees={refreshEmployees}
          onRefreshChangeRequests={refreshEmployeeChangeRequests}
          onRefreshPensionPolicies={refreshPensionPolicies}
          canDownloadOperational={!isCustomRole && (previewActive ? ['ADMIN_UP3', 'ADMIN_ULP'].includes(viewAsRoleCode) : canManageUp3Operations || isAdminUlp)}
          employeeDataReady={employeesLoaded && !employeeLoadError && locationLoadStatus === 'ready'}
        />
      ) : moduleId === 'sla' ? (
        role === 'ulp' && !effectiveUnitId ? (
          <StatePanel state="empty" title="Unit tidak tersedia">
            <p>
              Tidak ada ULP aktif pada UP3{' '}
              <strong>{up3Unit ? currentNameOf(up3Unit) : up3Id}</strong>.
              Pilih UP3 lain atau aktifkan ULP melalui Master Organisasi.
            </p>
          </StatePanel>
        ) : (
        <section className="sla-workspace">
          <div className="sla-workspace-heading">
            <div>
              <span className="sla-workspace-kicker">Workspace Kinerja</span>
              <h2>SLA</h2>
              <p>{slaIndicators.length} indikator · {SLA_VARIABLE_COUNT} Variable-linked · {SLA_MANUAL_COUNT} Manual</p>
            </div>
            <span className="sla-workspace-scope">{slaScopeLabel}</span>
          </div>
          <SLAContextBar
            role={role}
            periods={slaPeriods}
            versions={reportingVersions}
            units={scopedUnits}
            period={period}
            version={versionId}
            versionName={selectedVersion?.name}
            unitId={effectiveUnitId}
            onPeriodChange={setPeriod}
            onVersionChange={setVersionId}
            onUnitChange={onUnitChange}
          />
          <Alert tone="info" className={`sla-workspace-notice sla-role-banner-${role}`}>
            {isManagement ? managementScopeLabel : ROLE_NOTES[role]}
          </Alert>
          <div className="sla-workspace-table-toolbar">
            <div>
              <span className="sla-workspace-table-label">Daftar Indikator SLA</span>
              <span className="sla-export-scope">Export berlaku untuk {exportScopeLabel}</span>
            </div>
            <Button
              variant="secondary"
              size="small"
              disabled={!selectedVersion || slaLoadStatus !== 'ready'}
              onClick={() => {
                if (selectedVersion && versionCoversMonth(selectedVersion, periodMonth)) setExportOpen(true)
              }}
            >
              Export
            </Button>
          </div>
          {slaLoadStatus === 'loading' ? (
            <StatePanel state="loading" title="Memuat snapshot SLA">
              Menyiapkan versi, target, dan data laporan — Data tersinkron.
            </StatePanel>
          ) : slaLoadStatus === 'error' ? (
            <StatePanel state="error" title="Snapshot SLA tidak dapat dimuat">
              {slaLoadError}
            </StatePanel>
          ) : selectedVersion ? (
            <>
              <SLAIndicatorTable
                indicators={flatIndicators}
                role={role}
                unitId={effectiveUnitId}
                up3Id={up3Id}
                entries={entriesByUnit[effectiveUnitId] ?? {}}
                onEntriesChange={updateEntries}
                targets={targets}
                onTargetsChange={setTargets}
                variableTargets={Object.fromEntries(Object.entries(variableSlaTargets).filter(([point]) => variableCostPoints.has(point)))}
                canEditManualOperations={canEditManualOperations}
                canEditTarget={canEditTarget}
              />
              {(canEditManualOperations || canEditTarget) && (
                <div className="sla-workspace-actions">
                  {canEditManualOperations && (
                    <Button variant="primary" disabled={slaManualSaving} onClick={handleSaveManualSlaEntries}>{slaManualSaving ? 'Menyimpan...' : 'Simpan Data SLA'}</Button>
                  )}
                  {canEditTarget && (
                    <Button variant="primary" disabled={slaManualSaving} onClick={handleSaveManualSlaTargets}>{slaManualSaving ? 'Menyimpan...' : 'Simpan Target'}</Button>
                  )}
                  {slaManualSaveMessage && <Alert tone="success" className="sla-workspace-action-alert">{slaManualSaveMessage}</Alert>}
                  {slaManualSaveError && <Alert tone="danger" className="sla-workspace-action-alert">{slaManualSaveError}</Alert>}
                  <span className="sla-workspace-helper">Target dari Variable Cost read-only.</span>
                </div>
              )}
            </>
          ) : (
            <StatePanel state="empty" title="Belum ada SLA untuk UP3 ini">
              <p>
                Belum ada versi SLA untuk kontrak{' '}
                <strong>{slaContractScope.contractName}</strong> pada UP3{' '}
                <strong>{up3Unit ? currentNameOf(up3Unit) : up3Id}</strong>.
                Riwayat versi dapat dilihat melalui modul Pengaturan SLA.
              </p>
            </StatePanel>
          )}
        </section>
        )
      ) : moduleId === 'variable-cost' ? (
        role === 'ulp' && !effectiveUnitId ? (
          <section className="placeholder">
            <h2 className="placeholder-title">Unit tidak tersedia</h2>
            <p className="placeholder-text">
              Tidak ada ULP aktif pada UP3{' '}
              <strong>{up3Unit ? currentNameOf(up3Unit) : up3Id}</strong>.
            </p>
          </section>
        ) : orgMapStatus === 'loading' ? (
          <section className="placeholder">
            <h2 className="placeholder-title">Memuat organisasi</h2>
            <p className="placeholder-text">Menyiapkan Variable Cost — Data tersinkron.</p>
          </section>
        ) : orgMapStatus === 'error' || !orgMap ? (
          <section className="placeholder">
            <h2 className="placeholder-title">Organisasi tidak tersedia</h2>
            <p className="sla-blocked-note">{orgMapError || 'Gagal memuat organisasi.'}</p>
          </section>
        ) : (
          <SLAVariableCost
            period={period}
            periods={slaPeriods}
            onPeriodChange={setPeriod}
            orgMap={orgMap}
            role={role}
            unitId={effectiveUnitId}
            canInputMonthly={isAdminUlp && !previewActive}
            onEditorStateChange={handleEditorStateChange}
            onSaved={handleVariableSaved}
            isManagementReadOnly={(isManagement && !canManageUp3Operations) || (isCustomRole && !customCanEdit('variable_cost'))}
            canManageKonstruksiMonthly={canManageUp3Operations}
            canViewVariableFinancial={canManageUp3Operations}
          />
        )
      ) : moduleId === 'lembur' && orgMapStatus === 'loading' ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Memuat organisasi</h2>
          <p className="placeholder-text">Menyiapkan scope Lembur — Data tersinkron.</p>
        </section>
      ) : moduleId === 'lembur' && (orgMapStatus === 'error' || !orgMap) ? (
        <section className="placeholder">
          <h2 className="placeholder-title">Scope Lembur tidak tersedia</h2>
            <p className="sla-blocked-note">{orgMapError || 'Organisasi tidak tersedia — Data tersinkron.'}</p>
        </section>
      ) : moduleId === 'lembur' ? (
        role === 'ulp' && !effectiveUnitId ? (
          <section className="placeholder">
            <h2 className="placeholder-title">Unit tidak tersedia</h2>
            <p className="placeholder-text">
              Tidak ada ULP aktif pada UP3{' '}
              <strong>{up3Unit ? currentNameOf(up3Unit) : up3Id}</strong>.
            </p>
          </section>
        ) : (
          <SLALembur
            key={`${orgMap?.contractUuid}-${orgMap?.up3Uuid}-${lemburUnitUuid ?? 'up3'}-${lemburPeriodMonth}-${isManagement ? 'mgmt' : ''}`}
            contractScope={{ ...slaContractScope, contractId: orgMap.contractUuid }}
            up3Id={orgMap.up3Uuid}
            unitId={lemburUnitUuid}
            periodMonth={lemburPeriodMonth}
            periods={slaPeriods.map(periodKeyFromLabel)}
            records={lemburRecords}
            dataReady={lemburLoadStatus === 'ready' && lemburLoadedPeriod === lemburPeriodMonth}
            canMutate={canMutateLembur}
            isExactAdminUp3={isAdminUp3}
            isAdminUp3={canManageUp3Operations}
            isSuperAdmin={isSuperAdmin}
            isManagement={false}
            isUlManagement={false}
            isUpManagement={false}
            loading={lemburLoadStatus === 'loading' || !employeesLoaded}
            loadError={lemburLoadError || employeeLoadError}
            orgUnits={orgMap.units}
            employees={employees}
            jabatan={jabatan}
            employeeLocations={employeeLocations}
            jabatanScopeContractId={slaContractScope.contractId}
            jabatanScopeUp3Id={up3Id}
            onRetry={() => {
              if (employeeLoadError) {
                setEmployeesLoaded(false)
                setEmployeeReloadToken((current) => current + 1)
              }
              refreshLembur()
            }}
            onSaveDraft={saveLembur}
            onSubmit={submitLembur}
            onSaveWorkDraft={saveWorkLembur}
            onSubmitWork={submitWorkLembur}
            onRefresh={refreshLemburAndApprovals}
            onOpenPeriod={(date) => {
              const target = periodLabelFromMonth(`${String(date).slice(0, 7)}-01`)
              if (target && target !== period) setPeriod(target)
            }}
            approvalTarget={canManageUp3Operations && periodKeyFromLabel(period) === approvalTarget?.periodMonth ? approvalTarget : null}
            onApprovalTargetHandled={onApprovalTargetHandled}
             revisionTarget={activeRevisionToken === revisionTarget?.token && periodKeyFromLabel(period) === revisionTarget?.periodMonth ? revisionTarget : null}
             onRevisionTargetHandled={onRevisionTargetHandled}
             revisionNotificationCount={revisionNotificationCount}
             revisionNotifications={revisionNotifications}
             onOpenRevisionNotification={onOpenRevisionNotification}
             isAdminUlp={isAdminUlp}
          />
        )
      ) : moduleId === 'kehadiran' ? (
        orgMapStatus === 'loading' && !previewActive && !isSuperAdmin ? <StatePanel state="loading" title="Memuat akses Kehadiran" />
          : !kehadiranAccessRole ? <StatePanel state="empty" title="Tidak memiliki akses Kehadiran">Menu Kehadiran tersedia untuk Admin ULP, Admin UP3, dan Super Admin.</StatePanel>
          : <KehadiranReport
              key={`${orgMap?.contractUuid ?? 'local'}:${viewAsRoleCode ?? kehadiranAccessRole}:${effectiveUnitId ?? 'all'}`}
              accessRole={kehadiranAccessRole}
              ownUnitId={effectiveUnitId}
              previewActive={previewActive}
              contractId={orgMap?.contractUuid ?? null}
              up3Id={orgMap?.up3Uuid ?? null}
              initialMonth={periodMonth}
              onMonthChange={(month) => {
                const label = periodLabelFromMonth(month)
                if (label) setPeriod(label)
              }}
              onEditorStateChange={handleEditorStateChange}
            />
      ) : moduleId === 'laporan-bbm' ? (
        orgMapStatus === 'loading' ? <StatePanel state="loading" title="Memuat laporan BBM" />
          : !orgMap || orgMapStatus === 'error' ? <StatePanel state="error" title="Data organisasi belum tersedia">{orgMapError}</StatePanel>
          : !canViewBbm ? <StatePanel state="empty" title="Tidak memiliki akses Laporan BBM" />
          : <BbmReport
              key={`${orgMap.contractUuid}:${orgMap.up3Uuid}:${viewAsRoleCode || 'actual'}:${periodMonth}:${isAdminUlp ? selectedUnitUuid : 'all'}`}
              contractId={orgMap.contractUuid} up3Id={orgMap.up3Uuid} units={orgMap.units}
               ownUlpId={isAdminUlp
                 ? (adminUlpAccess?.operational_unit_id || selectedUnitUuid)
                 : isCustomCoordinatorUlp ? selectedUnitUuid : null}
               canWrite={isAdminUlp} previewActive={previewActive} initialMonth={periodMonth}
               canViewVehicleManagement={isCustomCoordinatorArea || isCustomCoordinatorUlp}
              onMonthChange={(month) => {
                const label = periodLabelFromMonth(`${month}-01`)
                if (label) setPeriod(label)
              }}
              onEditorStateChange={handleEditorStateChange}
            />
      ) : moduleId === 'kendaraan-ulp' && VEHICLE_TAB_DISABLED ? (
        <StatePanel state="empty" title="Alat & Kendaraan sementara dinonaktifkan" />
      ) : moduleId === 'kendaraan-ulp' && orgMapStatus === 'loading' ? (
        <StatePanel state="loading" title="Memuat data kendaraan" />
      ) : moduleId === 'kendaraan-ulp' && (orgMapStatus === 'error' || !orgMap) ? (
        <StatePanel state="error" title="Data kendaraan tidak tersedia">
          {orgMapError || 'Organisasi tidak tersedia.'}
        </StatePanel>
      ) : moduleId === 'kendaraan-ulp' ? (
        <UlpConditionReport
          key={`${orgMap.contractUuid}:${orgMap.up3Uuid}:${periodMonth}:${effectiveUnitId || 'all'}:${viewAsRoleCode ?? 'full'}`}
          contractUuid={orgMap.contractUuid}
          up3Uuid={orgMap.up3Uuid}
          ownUlpUuid={adminUlpAccess?.operational_unit_id ?? (isCustomRole ? selectedUnitUuid : null)}
          initialUlpId={isManagement && !isSuperAdmin && !isAdminUp3 ? selectedUnitUuid : null}
          overviewEnabled={isSuperAdmin || isAdminUp3 || !isManagement}
          canPickUlp={isSuperAdmin || isAdminUp3 || isManagement || isCustomUp3}
          canViewToolIssues={canViewToolIssues}
          canVerifyIssue={(isCustomCoordinatorUlp || isCustomCoordinatorArea) && customCanRead('alat_kendaraan')}
          issueWorkflowRole={isCustomCoordinatorArea ? 'area' : isCustomCoordinatorUlp ? 'ulp' : null}
          canManage={isSuperAdmin || (isCustomRole && customCanEdit('alat_kendaraan'))}
          canManagePlate={isSuperAdmin || isAdminUlp}
          canInspect={isSuperAdmin || (isCustomRole && customCanEdit('alat_kendaraan'))}
          canResolveIssue={isCustomK3 && customCanEdit('alat_kendaraan')}
          units={orgMap.units}
          initialMonth={periodMonth}
          onMonthChange={(month) => setPeriod(periodLabelFromMonth(month))}
          onEditorStateChange={handleEditorStateChange}
          onOpenStandards={isSuperAdmin || isAdminUp3 ? () => selectModule('alat-kendaraan') : undefined}
        />
      ) : moduleId === 'alat-kendaraan' && canViewAdminUp3Modules ? (
        <AlatKendaraanMaster
          key={`${orgMap?.contractUuid}:${orgMap?.up3Uuid}`}
          contractUuid={orgMap?.contractUuid ?? null}
          up3Uuid={orgMap?.up3Uuid ?? null}
          canManage={isSuperAdmin || isAdminUp3}
          units={orgMap?.units || []}
          onEditorStateChange={handleEditorStateChange}
        />
      ) : (
        <section className="placeholder">
          <h2 className="placeholder-title">{activeModule.name}</h2>
          <p className="placeholder-text">
            Modul <strong>{activeModule.name}</strong> baru berupa struktur
            navigasi pada tahap ini. Isi modul akan dibangun pada tahap
            pengembangan berikutnya.
          </p>
        </section>
      )}
      {exportOpen && selectedVersion && (
        <SLAExportPreview
          period={period}
          version={selectedVersion}
          role={role}
          unitId={effectiveUnitId}
          up3Id={up3Id}
          units={units}
          contractId={slaContractScope.contractId}
          documentScope={isUp3View ? 'sla-up3' : 'sla-ulp'}
          indicators={flatIndicators}
          targets={targets}
          ulpEntries={entriesByUnit}
          signatureGroups={signatureGroups}
          onClose={() => setExportOpen(false)}
        />
      )}
      <ConfirmationDialog
        open={Boolean(leavePrompt)}
        title="Perubahan belum disimpan"
        description={leavePrompt?.description || ''}
        confirmLabel="Tinggalkan"
        cancelLabel="Tetap di halaman"
        confirmTone="danger"
        icon="alert-triangle"
        className="bbm-confirm"
        backdropClassName="bbm-confirm-backdrop"
        onConfirm={() => { const action = leavePrompt?.onConfirm; setLeavePrompt(null); action?.() }}
        onCancel={() => { const action = leavePrompt?.onCancel; setLeavePrompt(null); action?.() }}
      />
    </div>
  )
}
