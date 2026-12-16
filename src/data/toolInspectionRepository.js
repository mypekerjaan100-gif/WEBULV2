import { supabase } from '../lib/supabaseClient.js'
import { cachedSignedUrl } from './signedUrlCache.js'
import { isRangeStart } from './inspectionRange.js'

const EVIDENCE_URL_SECONDS = 3600

async function rpc(name, parameters) {
  const { data, error } = await supabase.rpc(name, parameters)
  if (error) {
    if (error.code === '42501') throw new Error('Anda tidak memiliki izin untuk tindakan ini pada ULP tersebut.')
    if (error.code === '40001') throw new Error('Data telah berubah. Muat ulang halaman sebelum menyimpan.')
    if (error.code === '0A000') throw new Error(error.message)
    throw new Error(error.message || 'Permintaan alat & kendaraan gagal.')
  }
  return data
}

const scope = ({ contractId, up3Id }) => ({ p_contract_id: contractId, p_up3_id: up3Id })

function assertRangeStart(rangeStart, month = null) {
  if (!isRangeStart(rangeStart)) throw new Error('Rentang tanggal inspeksi tidak valid.')
  if (month && rangeStart.slice(0, 7) !== month) throw new Error('Rentang tanggal harus berada di bulan yang dipilih.')
}

export async function getToolInspectionBundle({ contractId, up3Id, ulpId, month, rangeStart = null }) {
  if (rangeStart) assertRangeStart(rangeStart, month)
  if (!rangeStart && month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Periode inspeksi tidak valid.')
  const coverageRequest = rangeStart
    ? rpc('ops_get_tool_inspection_range_coverage', {
      ...scope({ contractId, up3Id }),
      p_ulp_id: ulpId,
      p_range_start: rangeStart,
    })
    : month
      ? rpc('ops_get_tool_inspection_period_coverage', {
        ...scope({ contractId, up3Id }),
        p_ulp_id: ulpId,
        p_period_month: `${month}-01`,
      })
      : Promise.resolve([])
  const [data, coverage] = await Promise.all([
    rpc('ops_get_tool_inspection_bundle', {
      ...scope({ contractId, up3Id }),
      p_ulp_id: ulpId,
    }),
    coverageRequest,
  ])
  const coverageByAsset = new Map((coverage ?? []).map((row) => [String(row.asset_id), row]))
  return {
    vehicles: (data?.vehicles ?? []).map((vehicle) => ({
      ...vehicle,
      assets: (vehicle.assets ?? []).map((asset) => ({
        ...asset,
        period_coverage: coverageByAsset.get(String(asset.id)) ?? null,
      })),
    })),
    history: data?.history ?? [],
    openIssues: data?.open_issues ?? [],
  }
}

export async function getInspectionRangeOverview({ contractId, up3Id, rangeStart }) {
  assertRangeStart(rangeStart)
  const data = await rpc('ops_get_inspection_range_overview', {
    ...scope({ contractId, up3Id }),
    p_range_start: rangeStart,
  })
  return data ?? []
}

export async function getInspectionRangeUlp({ contractId, up3Id, ulpId, rangeStart }) {
  assertRangeStart(rangeStart)
  return rpc('ops_get_inspection_range_ulp', {
    ...scope({ contractId, up3Id }),
    p_ulp_id: ulpId,
    p_range_start: rangeStart,
  })
}

export async function listVehicleRangeInspections({ contractId, up3Id, ulpId, rangeStart }) {
  assertRangeStart(rangeStart)
  const data = await rpc('ops_get_vehicle_range_inspections', {
    ...scope({ contractId, up3Id }),
    p_ulp_id: ulpId,
    p_range_start: rangeStart,
  })
  return data ?? []
}

export async function submitToolInspection({ assetId, inspectedAt, condition, note, photoPaths }) {
  return rpc('ops_submit_tool_inspection', {
    p_asset_id: assetId,
    p_inspected_at: inspectedAt,
    p_condition: condition,
    p_note: note ?? '',
    p_photo_paths: photoPaths,
  })
}

export async function resolveToolIssue({ issueId, resolvedAt, note, photoPaths, expectedRevision }) {
  return rpc('ops_resolve_tool_issue', {
    p_issue_id: issueId,
    p_resolved_at: resolvedAt,
    p_note: note ?? '',
    p_photo_paths: photoPaths,
    p_expected_revision: expectedRevision,
  })
}

export async function listOpenToolIssues({ contractId, up3Id }) {
  const data = await rpc('ops_list_open_tool_issues', scope({ contractId, up3Id }))
  return data ?? []
}

export async function verifyToolIssueHandover({ issueId, verifiedAt, expectedRevision }) {
  return rpc('ops_verify_tool_issue_handover', {
    p_issue_id: issueId, p_verified_at: verifiedAt, p_expected_revision: expectedRevision,
  })
}

export async function advanceToolIssue({ issueId, action, occurredAt, note, photoPaths, expectedRevision }) {
  return rpc('ops_advance_tool_issue', {
    p_issue_id: issueId,
    p_action: action,
    p_occurred_at: occurredAt,
    p_note: note ?? '',
    p_photo_paths: photoPaths ?? null,
    p_expected_revision: expectedRevision,
  })
}

export async function uploadToolEvidence({ contractId, up3Id, ulpId, assetId, file }) {
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${contractId}/${up3Id}/${ulpId}/${assetId}/${crypto.randomUUID()}.${extension}`
  const { error } = await supabase.storage
    .from('ops-tool-evidence')
    .upload(path, file, { cacheControl: '31536000', contentType: file.type || 'image/jpeg', upsert: false })
  if (error) throw new Error(error.message || 'Foto bukti gagal diunggah.')
  return path
}

export async function getToolEvidenceUrl(path) {
  return cachedSignedUrl(`ops-tool-evidence:${path}`, EVIDENCE_URL_SECONDS, async () => {
    const { data, error } = await supabase.storage
      .from('ops-tool-evidence')
      .createSignedUrl(path, EVIDENCE_URL_SECONDS)
    if (error) throw new Error(error.message || 'Foto bukti gagal dibuka.')
    return data?.signedUrl ?? ''
  })
}

// Inspeksi kendaraan: riwayat terpisah per kendaraan (slot penugasan),
// dengan 4 slot foto wajib di bucket ops-vehicle-inspections.
export async function listVehicleLastInspections({ contractId, up3Id, ulpId, month }) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) throw new Error('Periode inspeksi tidak valid.')
  const data = await rpc('ops_get_vehicle_last_inspections', {
    ...scope({ contractId, up3Id }),
    p_ulp_id: ulpId,
    p_month: `${month}-01`,
  })
  return data ?? []
}

export async function submitVehicleInspection({ slotId, inspectedAt, condition, note, photoPaths }) {
  return rpc('ops_submit_vehicle_inspection', {
    p_slot_id: slotId,
    p_inspected_at: inspectedAt,
    p_condition: condition,
    p_note: note ?? '',
    p_photo_paths: photoPaths,
  })
}

export async function uploadVehicleInspectionPhoto({ contractId, up3Id, ulpId, vehicleId, slotKey, file }) {
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${contractId}/${up3Id}/${ulpId}/${vehicleId}/${slotKey}-${crypto.randomUUID()}.${extension}`
  const { error } = await supabase.storage
    .from('ops-vehicle-inspections')
    .upload(path, file, { cacheControl: '31536000', contentType: file.type || 'image/jpeg', upsert: false })
  if (error) throw new Error(error.message || 'Foto inspeksi kendaraan gagal diunggah.')
  return path
}

export async function getVehicleInspectionPhotoUrl(path) {
  return cachedSignedUrl(`ops-vehicle-inspections:${path}`, EVIDENCE_URL_SECONDS, async () => {
    const { data, error } = await supabase.storage
      .from('ops-vehicle-inspections')
      .createSignedUrl(path, EVIDENCE_URL_SECONDS)
    if (error) throw new Error(error.message || 'Foto inspeksi kendaraan gagal dibuka.')
    return data?.signedUrl ?? ''
  })
}
