import { useEffect, useRef, useState } from 'react'
import { advanceToolIssue, listOpenToolIssues, uploadToolEvidence } from '../../data/toolInspectionRepository.js'
import { prepareToolEvidence } from '../../data/toolEvidence.js'
import { Modal, Button, FormField, Input, Textarea, Alert } from '../ui/Primitives.jsx'
import { EvidenceThumbs, PhotoPicker, formatDateTime, pontianakInputValue, inputValueToIso } from './ToolEvidence.jsx'

const ACTIONS = {
  VERIFY_DAMAGE: { title: 'Verifikasi Kerusakan', submit: 'Teruskan ke Koordinator Area', note: 'Hasil pemeriksaan kerusakan', photos: false },
  AREA_APPROVE: { title: 'Setujui Penggantian', submit: 'Setujui Penggantian', note: 'Catatan persetujuan', photos: false },
  AREA_HANDOVER: { title: 'Serahkan ke Koordinator ULP', submit: 'Simpan Penyerahan', note: 'Catatan penyerahan', photos: true },
  ULP_RECEIVE: { title: 'Konfirmasi Penerimaan', submit: 'Konfirmasi Diterima', note: 'Catatan penerimaan', photos: false },
  ULP_HANDOVER: { title: 'Serahkan ke K3', submit: 'Simpan Penyerahan ke K3', note: 'Catatan penyerahan', photos: true },
}

const nextAction = (row, mode) => {
  if (mode === 'area') {
    if (!row.damage_verified_at) return null
    if (!row.area_approved_at) return 'AREA_APPROVE'
    if (!row.area_handed_over_at) return 'AREA_HANDOVER'
    return null
  }
  if (!row.damage_verified_at) return 'VERIFY_DAMAGE'
  if (row.area_handed_over_at && !row.ulp_received_at) return 'ULP_RECEIVE'
  if (row.ulp_received_at && !row.ulp_handed_over_at) return 'ULP_HANDOVER'
  return null
}

const statusText = (row) => {
  if (!row.damage_verified_at) return 'Menunggu verifikasi Koordinator ULP'
  if (!row.area_approved_at) return 'Menunggu persetujuan Koordinator Area'
  if (!row.area_handed_over_at) return 'Disetujui · menunggu penyerahan Koordinator Area'
  if (!row.ulp_received_at) return 'Menunggu penerimaan Koordinator ULP'
  if (!row.ulp_handed_over_at) return 'Diterima ULP · menunggu penyerahan ke K3'
  return 'Menunggu konfirmasi penerimaan akhir oleh K3'
}

export default function CoordinatorToolIssues({ contractId, up3Id, ulpId, units, mode = 'ulp', reloadToken, onChanged }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const lock = useRef(false)
  useEffect(() => {
    let active = true
    setLoading(true); setError(''); setRows([])
    const timeout = setTimeout(() => { if (active) { active = false; setLoading(false); setError('Pemeriksaan issue melebihi batas waktu. Muat ulang.') } }, 15000)
    listOpenToolIssues({ contractId, up3Id }).then((data) => { if (active) setRows(data) })
      .catch((e) => { if (active) setError(e.message) })
      .finally(() => { clearTimeout(timeout); if (active) setLoading(false) })
    return () => { active = false; clearTimeout(timeout) }
  }, [contractId, up3Id, reload, reloadToken])
  const visible = rows.filter((row) => !ulpId || row.ulp_id === ulpId)
  const openForm = (row, action) => {
    setForm({ row, action, time: pontianakInputValue(), note: '', files: [] })
    setFormError('')
  }
  const save = async () => {
    if (!form || lock.current) return
    const config = ACTIONS[form.action]
    if (!form.time) { setFormError('Waktu wajib diisi.'); return }
    if (config.photos && !form.files.length) { setFormError('Minimal satu foto bukti wajib diunggah.'); return }
    lock.current = true; setBusy(true); setFormError('')
    try {
      const paths = []
      for (const file of form.files) {
        const prepared = await prepareToolEvidence(file)
        paths.push(await uploadToolEvidence({
          contractId, up3Id, ulpId: form.row.ulp_id, assetId: form.row.asset_id, file: prepared,
        }))
      }
      await advanceToolIssue({
        issueId: form.row.id,
        action: form.action,
        occurredAt: inputValueToIso(form.time),
        note: form.note.trim(),
        photoPaths: paths,
        expectedRevision: form.row.revision,
      })
      setForm(null); setReload((value) => value + 1); onChanged?.()
    } catch (e) { setFormError(e.message) }
    finally { lock.current = false; setBusy(false) }
  }
  const config = form ? ACTIONS[form.action] : null
  return <section className="tool-issues">
    <div className="tool-section-heading"><div className="tool-issue-heading"><h3>Alur Penggantian Alat</h3></div>
      <Button variant="secondary" size="small" disabled={loading || busy} onClick={() => setReload((value) => value + 1)}>Muat ulang</Button>
    </div>
    <p className="tool-muted">{mode === 'area'
      ? 'Koordinator Area menyetujui penggantian dan mencatat penyerahan alat kepada Koordinator ULP.'
      : 'Koordinator ULP memverifikasi kerusakan, menerima alat dari Koordinator Area, lalu menyerahkannya kepada K3.'}</p>
    {loading ? <p role="status">Memuat issue...</p> : error ? <Alert tone="danger">{error}</Alert> : <>
      <p>{visible.length} issue terbuka</p>
      <div className="tool-issue-grid">{visible.map((row) => {
        const action = nextAction(row, mode)
        return <article className="tool-issue-card" key={row.id}>
          <strong>{row.equipment_name}</strong>
          <span>{units.find((unit) => unit.uuid === row.ulp_id)?.displayName || row.ulp_id?.slice(0, 8)} · {row.vehicle_label} · {row.plate_display || 'Nopol belum diisi'}</span>
          {row.note && <p>{row.note}</p>}
          <span>Dilaporkan {formatDateTime(row.opened_at)}</span>
          <EvidenceThumbs paths={row.damage_photo_paths || []} />
          <p className="tool-note"><strong>Status:</strong> {statusText(row)}</p>
          {row.damage_verified_at && <p className="tool-note">Verifikasi ULP: {formatDateTime(row.damage_verified_at)} · {row.damage_verified_by_name || 'Koordinator ULP'}{row.damage_verification_note ? ` · ${row.damage_verification_note}` : ''}</p>}
          {row.area_approved_at && <p className="tool-note">Persetujuan Area: {formatDateTime(row.area_approved_at)} · {row.area_approved_by_name || 'Koordinator Area'}</p>}
          {row.area_handed_over_at && <><p className="tool-note">Diserahkan Area: {formatDateTime(row.area_handed_over_at)} · {row.area_handed_over_by_name || 'Koordinator Area'}</p><EvidenceThumbs paths={row.area_handover_photo_paths || []} /></>}
          {row.ulp_received_at && <p className="tool-note">Diterima ULP: {formatDateTime(row.ulp_received_at)} · {row.ulp_received_by_name || 'Koordinator ULP'}</p>}
          {row.ulp_handed_over_at && <><p className="tool-note">Diserahkan ke K3: {formatDateTime(row.ulp_handed_over_at)} · {row.ulp_handed_over_by_name || 'Koordinator ULP'}</p><EvidenceThumbs paths={row.ulp_handover_photo_paths || []} /></>}
          {action && <Button variant="primary" size="small" onClick={() => openForm(row, action)}>{ACTIONS[action].submit}</Button>}
        </article>
      })}</div>
      {!visible.length && <p>Tidak ada issue terbuka pada scope ini.</p>}
    </>}
    <Modal open={Boolean(form)} onClose={() => { if (!busy) setForm(null) }} title={config?.title || 'Proses Issue'} dismissDisabled={busy} footer={<>
      <Button variant="ghost" disabled={busy} onClick={() => setForm(null)}>Batal</Button>
      <Button variant="primary" disabled={busy || !form?.time || (config?.photos && !form?.files.length)} onClick={save}>{busy ? 'Menyimpan...' : config?.submit}</Button>
    </>}>
      {formError && <Alert tone="danger">{formError}</Alert>}
      <p>{form?.row.equipment_name} · {form?.row.vehicle_label}</p>
      <FormField label="Waktu" required><Input type="datetime-local" value={form?.time || ''} min={form ? pontianakInputValue(new Date(form.row.opened_at)) : undefined} max={pontianakInputValue()} onChange={(event) => setForm((old) => ({ ...old, time: event.target.value }))} /></FormField>
      <FormField label={config?.note || 'Catatan'}><Textarea value={form?.note || ''} maxLength={2000} onChange={(event) => setForm((old) => ({ ...old, note: event.target.value }))} /></FormField>
      {config?.photos && <FormField label="Foto bukti" required><PhotoPicker files={form?.files || []} disabled={busy} onChange={(files) => setForm((old) => ({ ...old, files }))} /></FormField>}
    </Modal>
  </section>
}
