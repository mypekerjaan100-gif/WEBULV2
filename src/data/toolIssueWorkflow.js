export const TOOL_ISSUE_NOTE_MAX = 2000

export const TOOL_ISSUE_ACTIONS = {
  VERIFY_DAMAGE: {
    title: 'Verifikasi Kerusakan',
    cardLabel: 'Verifikasi Kerusakan',
    submit: 'Simpan Verifikasi',
    timeLabel: 'Tanggal & waktu verifikasi',
    noteLabel: 'Hasil verifikasi kerusakan',
    placeholder: 'Tuliskan hasil pemeriksaan yang menunjukkan alat benar-benar rusak.',
    help: 'Verifikasi hanya dilakukan setelah Koordinator ULP memastikan alat benar-benar rusak. Setelah disimpan, pilih apakah penggantian diselesaikan di ULP atau diteruskan ke Koordinator Area.',
    photos: false,
    minField: 'opened_at',
  },
  ULP_COMPLETE: {
    title: 'Selesaikan Penggantian di ULP',
    cardLabel: 'Selesaikan di ULP',
    submit: 'Simpan Penyelesaian ULP',
    timeLabel: 'Tanggal & waktu penyerahan',
    noteLabel: 'Catatan penggantian dan penyerahan',
    placeholder: 'Tuliskan sumber alat pengganti, tindakan yang dilakukan, dan nama K3 penerima.',
    help: 'Pilih ini hanya jika alat pengganti sudah tersedia dan benar-benar diserahkan kepada K3 oleh ULP. Foto bukti wajib. Setelah disimpan, K3 harus mengonfirmasi penerimaan akhir.',
    photos: true,
    photoLabel: 'Foto bukti penggantian dan penyerahan kepada K3',
    minField: 'damage_verified_at',
  },
  FORWARD_AREA: {
    title: 'Teruskan ke Koordinator Area',
    cardLabel: 'Teruskan ke Area',
    submit: 'Teruskan ke Area',
    timeLabel: 'Tanggal & waktu diteruskan',
    noteLabel: 'Alasan membutuhkan bantuan Area',
    placeholder: 'Jelaskan kebutuhan alat pengganti atau bantuan dari Koordinator Area.',
    help: 'Setelah diteruskan, laporan akan tampil pada antrean Koordinator Area dan tidak dapat diselesaikan melalui jalur ULP.',
    photos: false,
    minField: 'damage_verified_at',
  },
  AREA_APPROVE: {
    title: 'Setujui Penggantian Alat',
    cardLabel: 'Setujui Penggantian',
    submit: 'Setujui Penggantian',
    timeLabel: 'Tanggal & waktu persetujuan',
    noteLabel: 'Catatan persetujuan',
    placeholder: 'Tuliskan dasar persetujuan penggantian alat.',
    help: 'Persetujuan dicatat terlebih dahulu. Penyerahan alat pengganti kepada Koordinator ULP dicatat sebagai tahap terpisah setelah alat benar-benar diserahkan.',
    photos: false,
    minField: 'routed_to_area_at',
  },
  AREA_HANDOVER: {
    title: 'Catat Penyerahan kepada Koordinator ULP',
    cardLabel: 'Catat Penyerahan ke ULP',
    submit: 'Simpan Penyerahan',
    timeLabel: 'Tanggal & waktu penyerahan',
    noteLabel: 'Catatan penyerahan',
    placeholder: 'Tuliskan alat pengganti yang diserahkan dan nama penerima dari Koordinator ULP.',
    help: 'Catat setelah alat pengganti benar-benar diserahkan kepada Koordinator ULP. Foto bukti penyerahan wajib diunggah.',
    photos: true,
    photoLabel: 'Foto bukti penyerahan kepada Koordinator ULP',
    minField: 'area_approved_at',
  },
  ULP_RECEIVE: {
    title: 'Konfirmasi Penerimaan dari Koordinator Area',
    cardLabel: 'Konfirmasi Penerimaan',
    submit: 'Konfirmasi Alat Diterima',
    timeLabel: 'Tanggal & waktu penerimaan',
    noteLabel: 'Catatan penerimaan',
    placeholder: 'Tuliskan kondisi alat pengganti saat diterima dari Koordinator Area.',
    help: 'Konfirmasi setelah Koordinator ULP menerima alat pengganti dari Koordinator Area. Setelah itu catat penyerahan alat kepada K3 pada tahap terpisah.',
    photos: false,
    minField: 'area_handed_over_at',
  },
  ULP_HANDOVER: {
    title: 'Catat Penyerahan kepada K3',
    cardLabel: 'Catat Penyerahan ke K3',
    submit: 'Simpan Penyerahan ke K3',
    timeLabel: 'Tanggal & waktu penyerahan',
    noteLabel: 'Catatan penyerahan',
    placeholder: 'Tuliskan alat pengganti yang diserahkan dan nama penerima dari K3.',
    help: 'Catat setelah alat pengganti benar-benar diserahkan kepada K3. Setelah tahap ini, K3 wajib mengonfirmasi penerimaan akhir sebelum laporan ditutup.',
    photos: true,
    photoLabel: 'Foto bukti penyerahan kepada K3',
    minField: 'ulp_received_at',
  },
}

export function toolIssuesForScope(rows = [], { ulpId = null, vehicleId = null, mode = null } = {}) {
  return rows.filter((row) => {
    const rowVehicleId = row?.slot_id ?? row?.vehicle_id ?? null
    return (mode !== 'area' || row?.workflow_route === 'AREA')
      && (!ulpId || row?.ulp_id === ulpId)
      && (!vehicleId || String(rowVehicleId) === String(vehicleId))
  })
}

export function availableToolIssueActions(issue, mode) {
  if (!issue || issue.status === 'RESOLVED' || issue.status === 'ARCHIVED') return []
  if (mode === 'area') {
    if (issue.workflow_route !== 'AREA') return []
    if (!issue.area_approved_at) return ['AREA_APPROVE']
    if (!issue.area_handed_over_at) return ['AREA_HANDOVER']
    return []
  }
  if (mode === 'ulp') {
    if (!issue.damage_verified_at) return ['VERIFY_DAMAGE']
    if (!issue.workflow_route) return ['ULP_COMPLETE', 'FORWARD_AREA']
    if (issue.workflow_route === 'AREA' && issue.area_handed_over_at && !issue.ulp_received_at) return ['ULP_RECEIVE']
    if (issue.workflow_route === 'AREA' && issue.ulp_received_at && !issue.ulp_handed_over_at) return ['ULP_HANDOVER']
  }
  return []
}

export function nextToolIssueAction(issue, mode) {
  return availableToolIssueActions(issue, mode)[0] ?? null
}

export function toolIssueReadyForK3At(issue) {
  if (!issue) return null
  return issue.workflow_route === 'ULP'
    ? issue.ulp_local_completed_at ?? null
    : issue.ulp_handed_over_at ?? null
}

export function toolIssueStatus(issue) {
  if (!issue) return ''
  if (issue.status === 'RESOLVED' || issue.resolved_at) {
    return issue.workflow_route === 'ULP'
      ? 'Selesai di ULP · alat pengganti sudah diterima K3'
      : 'Selesai · alat pengganti sudah diterima K3'
  }
  if (!issue.damage_verified_at) return 'Menunggu verifikasi kerusakan oleh Koordinator ULP'
  if (!issue.workflow_route) return 'Terverifikasi · pilih selesai di ULP atau teruskan ke Area'
  if (issue.workflow_route === 'ULP') return 'Penggantian selesai di ULP · menunggu konfirmasi K3'
  if (!issue.area_approved_at) return 'Menunggu persetujuan penggantian oleh Koordinator Area'
  if (!issue.area_handed_over_at) return 'Penggantian disetujui · menunggu penyerahan alat oleh Koordinator Area'
  if (!issue.ulp_received_at) return 'Menunggu Koordinator ULP mengonfirmasi penerimaan alat'
  if (!issue.ulp_handed_over_at) return 'Alat diterima Koordinator ULP · menunggu penyerahan kepada K3'
  return 'Menunggu konfirmasi penerimaan akhir oleh K3'
}

export function toolIssueTimeline(issue) {
  if (!issue) return []
  const stages = []

  stages.push({
    key: 'reported',
    title: 'Kerusakan dilaporkan K3',
    at: issue.opened_at,
    byName: issue.opened_by_name || issue.reported_by_name || 'K3',
    note: issue.note || '',
    photos: issue.damage_photo_paths || issue.inspection_photo_paths || [],
    tone: 'danger',
  })

  const hasNewStages = Boolean(
    issue.damage_verified_at || issue.area_approved_at || issue.area_handed_over_at
      || issue.ulp_received_at || issue.ulp_handed_over_at,
  )

  if (!hasNewStages && issue.handover_verified_at) {
    stages.push({
      key: 'legacy_verification',
      title: 'Verifikasi penyerahan (data lama)',
      at: issue.handover_verified_at,
      byName: issue.handover_verified_by_name || 'Koordinator ULP',
      note: '',
      photos: [],
      tone: 'warning',
      legacy: true,
    })
  }

  if (issue.damage_verified_at) {
    stages.push({
      key: 'damage_verified',
      title: 'Kerusakan diverifikasi Koordinator ULP',
      at: issue.damage_verified_at,
      byName: issue.damage_verified_by_name || 'Koordinator ULP',
      note: issue.damage_verification_note || '',
      photos: [],
      tone: 'warning',
    })
  }

  if (issue.routed_to_area_at) {
    stages.push({
      key: 'routed_to_area',
      title: 'Laporan diteruskan ke Koordinator Area',
      at: issue.routed_to_area_at,
      byName: issue.routed_to_area_by_name || 'Koordinator ULP',
      note: issue.routing_note || '',
      photos: [],
      tone: 'warning',
    })
  }

  if (issue.ulp_local_completed_at) {
    stages.push({
      key: 'ulp_local_completed',
      title: 'Penggantian diselesaikan ULP dan diserahkan kepada K3',
      at: issue.ulp_local_completed_at,
      byName: issue.ulp_local_completed_by_name || 'Koordinator ULP',
      note: issue.ulp_local_completion_note || '',
      photos: issue.ulp_local_photo_paths || [],
      tone: 'success',
    })
  }

  if (issue.area_approved_at) {
    stages.push({
      key: 'area_approved',
      title: 'Penggantian disetujui Koordinator Area',
      at: issue.area_approved_at,
      byName: issue.area_approved_by_name || 'Koordinator Area',
      note: issue.area_approval_note || '',
      photos: [],
      tone: 'warning',
    })
  }

  if (issue.area_handed_over_at) {
    stages.push({
      key: 'area_handed_over',
      title: 'Alat pengganti diserahkan Koordinator Area kepada Koordinator ULP',
      at: issue.area_handed_over_at,
      byName: issue.area_handed_over_by_name || 'Koordinator Area',
      note: issue.area_handover_note || '',
      photos: issue.area_handover_photo_paths || [],
      tone: 'warning',
    })
  }

  if (issue.ulp_received_at) {
    stages.push({
      key: 'ulp_received',
      title: 'Penerimaan alat dikonfirmasi Koordinator ULP',
      at: issue.ulp_received_at,
      byName: issue.ulp_received_by_name || 'Koordinator ULP',
      note: issue.ulp_receipt_note || '',
      photos: [],
      tone: 'warning',
    })
  }

  if (issue.ulp_handed_over_at) {
    stages.push({
      key: 'ulp_handed_over',
      title: 'Alat pengganti diserahkan Koordinator ULP kepada K3',
      at: issue.ulp_handed_over_at,
      byName: issue.ulp_handed_over_by_name || 'Koordinator ULP',
      note: issue.ulp_handover_note || '',
      photos: issue.ulp_handover_photo_paths || [],
      tone: 'warning',
    })
  }

  if (issue.resolved_at) {
    stages.push({
      key: 'resolved',
      title: 'Penerimaan akhir dikonfirmasi K3 · laporan selesai',
      at: issue.resolved_at,
      byName: issue.resolved_by_name || 'K3',
      note: issue.resolution_note || '',
      photos: issue.handover_photo_paths || [],
      tone: 'success',
    })
  }

  return stages.filter((stage) => stage.at)
}
