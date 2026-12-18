import { useEffect, useRef, useState } from 'react'
import { advanceToolIssue, listOpenToolIssues, uploadToolEvidence } from '../../data/toolInspectionRepository.js'
import { prepareToolEvidence } from '../../data/toolEvidence.js'
import {
  TOOL_ISSUE_ACTIONS,
  TOOL_ISSUE_NOTE_MAX,
  availableToolIssueActions,
  toolIssueStatus,
  toolIssuesForScope,
} from '../../data/toolIssueWorkflow.js'
import { Modal, Button, FormField, Input, Textarea, Alert } from '../ui/Primitives.jsx'
import { PhotoPicker, formatDateTime, pontianakInputValue, inputValueToIso } from './ToolEvidence.jsx'
import ToolIssueTimeline from './ToolIssueTimeline.jsx'

export default function CoordinatorToolIssues({ contractId, up3Id, ulpId, vehicleId = null, units, mode = 'ulp', reloadToken, onChanged }) {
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
    const timeout = setTimeout(() => { if (active) { active = false; setLoading(false); setError('Pemeriksaan laporan kerusakan melebihi batas waktu. Muat ulang.') } }, 15000)
    listOpenToolIssues({ contractId, up3Id }).then((data) => { if (active) setRows(data) })
      .catch((e) => { if (active) setError(e.message) })
      .finally(() => { clearTimeout(timeout); if (active) setLoading(false) })
    return () => { active = false; clearTimeout(timeout) }
  }, [contractId, up3Id, reload, reloadToken])
  const visible = toolIssuesForScope(rows, {
    ulpId: ulpId || null,
    vehicleId: vehicleId || null,
    mode,
  })
  const openForm = (row, action) => {
    setForm({ row, action, time: pontianakInputValue(), note: '', files: [] })
    setFormError('')
  }
  const save = async () => {
    if (!form || lock.current) return
    const config = TOOL_ISSUE_ACTIONS[form.action]
    if (!config) return
    if (!form.time) { setFormError('Tanggal dan waktu tahap wajib diisi.'); return }
    if (!form.note.trim()) { setFormError(`${config.noteLabel} wajib diisi.`); return }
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
  const config = form ? TOOL_ISSUE_ACTIONS[form.action] : null
  const minTime = form && config?.minField && form.row?.[config.minField]
    ? pontianakInputValue(new Date(form.row[config.minField]))
    : undefined
  if (vehicleId && (loading || (!error && !visible.length))) return null
  return <section className="tool-issues">
    <div className="tool-section-heading"><div className="tool-issue-heading"><h3>Alur Penggantian Alat</h3></div>
      <Button variant="secondary" size="small" disabled={loading || busy} onClick={() => setReload((value) => value + 1)}>Muat ulang</Button>
    </div>
    <p className="tool-muted">{mode === 'area'
      ? 'Hanya laporan yang sudah diverifikasi dan diteruskan Koordinator ULP yang masuk ke antrean Area. Koordinator Area menyetujui penggantian lalu mencatat penyerahan alat pengganti kepada Koordinator ULP.'
      : 'Setelah verifikasi, pilih Selesaikan di ULP jika pengganti sudah tersedia atau Teruskan ke Area jika membutuhkan bantuan Area.'}</p>
    <p className="tool-muted">Urutan: K3 melaporkan → ULP memverifikasi → ULP menyelesaikan sendiri atau meneruskan ke Area → alat diserahkan kepada K3 → K3 mengonfirmasi penerimaan akhir.</p>
    {loading ? <p role="status">Memuat laporan kerusakan...</p> : error ? <Alert tone="danger">{error}</Alert> : <>
      <p>{visible.length} laporan kerusakan terbuka</p>
      <div className="tool-issue-grid">{visible.map((row) => {
        const actions = availableToolIssueActions(row, mode)
        return <article className="tool-issue-card" key={row.id}>
          <strong>{row.equipment_name}</strong>
          <span>{units.find((unit) => unit.uuid === row.ulp_id)?.displayName || row.ulp_id?.slice(0, 8)} · {row.vehicle_label} · {row.plate_display || 'Nopol belum diisi'}</span>
          <p className="tool-note"><strong>Status:</strong> {toolIssueStatus(row)}</p>
          <span>Dilaporkan {formatDateTime(row.opened_at)}</span>
          <ToolIssueTimeline issue={row} compact />
          {actions.map((action, index) => {
            const actionConfig = TOOL_ISSUE_ACTIONS[action]
            return <Button
              key={action}
              variant={index === 0 ? 'primary' : 'secondary'}
              size="small"
              onClick={() => openForm(row, action)}
            >
              {actionConfig.cardLabel}
            </Button>
          })}
        </article>
      })}</div>
      {!visible.length && <p>Tidak ada laporan kerusakan terbuka pada scope ini.</p>}
    </>}
    <Modal open={Boolean(form)} onClose={() => { if (!busy) setForm(null) }} title={config?.title || 'Proses Laporan Kerusakan'} dismissDisabled={busy} footer={<>
      <Button variant="ghost" disabled={busy} onClick={() => setForm(null)}>Batal</Button>
      <Button variant="primary" disabled={busy || !form?.time || !form?.note?.trim() || (config?.photos && !form?.files?.length)} onClick={save}>{busy ? 'Menyimpan...' : config?.submit}</Button>
    </>}>
      {formError && <Alert tone="danger">{formError}</Alert>}
      <p>{form?.row.equipment_name} · {form?.row.vehicle_label}{form?.row.plate_display ? ` · ${form.row.plate_display}` : ''}</p>
      {config?.help && <Alert tone="info">{config.help}</Alert>}
      {form?.row && (
        <details className="tool-issue-history-details">
          <summary>Riwayat tahap sebelumnya</summary>
          <ToolIssueTimeline issue={form.row} compact />
        </details>
      )}
      <FormField label={config?.timeLabel || 'Tanggal & waktu'} required>
        <Input type="datetime-local" value={form?.time || ''} min={minTime} max={pontianakInputValue()} onChange={(event) => setForm((old) => ({ ...old, time: event.target.value }))} />
      </FormField>
      <FormField label={config?.noteLabel || 'Catatan'} required>
        <Textarea rows={3} value={form?.note || ''} maxLength={TOOL_ISSUE_NOTE_MAX} required placeholder={config?.placeholder || ''} onChange={(event) => setForm((old) => ({ ...old, note: event.target.value }))} />
      </FormField>
      {config?.photos && <FormField label={config?.photoLabel || 'Foto bukti'} required><PhotoPicker files={form?.files || []} disabled={busy} onChange={(files) => setForm((old) => ({ ...old, files }))} /></FormField>}
    </Modal>
  </section>
}
