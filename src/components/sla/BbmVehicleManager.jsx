import { useEffect, useMemo, useState } from 'react'
import Icon from '../Icon.jsx'
import { createBbmVehicle, endBbmVehicle, listManagedBbmVehicles, updateBbmVehicle } from '../../data/bbmRepository.js'
import BbmMonthPicker from './BbmMonthPicker.jsx'
import BbmSelect from './BbmSelect.jsx'

const emptyForm = (month) => ({ templateId: '', locationId: '', plate: '', month })
const nextMonth = (month) => {
  const [year, value] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, value, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}
const monthText = (value) => value
  ? new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(`${value.slice(0, 7)}-01T12:00:00`))
  : '—'
const locationText = (row) => row.location_type === 'KANTOR_JAGA' ? `KJ ${row.location_name}` : row.location_name || '—'

export default function BbmVehicleManager({ contractId, up3Id, ulpId, initialMonth, readOnly = false, onChanged }) {
  const [data, setData] = useState({ vehicles: [], templates: [], locations: [] })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  const [form, setForm] = useState(null)
  const [editing, setEditing] = useState(null)
  const [ending, setEnding] = useState(null)

  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    listManagedBbmVehicles({ contractId, up3Id, ulpId })
      .then((result) => { if (active) setData(result || { vehicles: [], templates: [], locations: [] }) })
      .catch((loadError) => { if (active) setError(loadError.message || 'Daftar kendaraan BBM belum dapat dimuat.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [contractId, up3Id, ulpId, reload])

  const templateOptions = useMemo(() => (data.templates || []).map((template) => ({
    value: template.id,
    label: [template.type, template.assignment, template.variant].filter(Boolean).join(' · '),
    description: template.name,
  })), [data.templates])
  const locationOptions = useMemo(() => (data.locations || []).map((location) => ({
    value: location.id,
    label: location.type === 'KANTOR_JAGA' ? `KJ ${location.name}` : location.name,
    description: location.type === 'KANTOR_JAGA' ? 'Kantor Jaga' : 'Kantor ULP',
  })), [data.locations])

  const refresh = (text) => {
    setMessage(text); setForm(null); setEditing(null); setEnding(null)
    setReload((value) => value + 1)
    onChanged?.()
  }
  const submitNew = async () => {
    if (!form?.templateId || !form.locationId || !form.plate.trim() || !form.month) {
      setError('Lengkapi jenis/penugasan, lokasi, nopol, dan bulan mulai.')
      return
    }
    setBusy(true); setError(''); setMessage('')
    try {
      await createBbmVehicle({
        contractId, up3Id, ulpId, templateId: form.templateId,
        locationId: form.locationId, plate: form.plate, effectiveMonth: form.month,
      })
      refresh('Kendaraan BBM berhasil ditambahkan.')
    } catch (saveError) { setError(saveError.message) } finally { setBusy(false) }
  }
  const submitEdit = async () => {
    if (!editing?.locationId || !editing.plate.trim()) {
      setError('Lokasi dan nopol wajib diisi.')
      return
    }
    setBusy(true); setError(''); setMessage('')
    try {
      await updateBbmVehicle({
        id: editing.id, locationId: editing.locationId,
        plate: editing.plate, revision: editing.revision,
      })
      refresh('Kendaraan BBM berhasil diperbarui.')
    } catch (saveError) { setError(saveError.message) } finally { setBusy(false) }
  }
  const submitEnd = async () => {
    if (!ending?.endMonth) { setError('Pilih bulan akhir.'); return }
    setBusy(true); setError(''); setMessage('')
    try {
      await endBbmVehicle({ id: ending.id, endMonth: ending.endMonth, revision: ending.revision })
      refresh('Penempatan kendaraan BBM berhasil diakhiri.')
    } catch (saveError) { setError(saveError.message) } finally { setBusy(false) }
  }

  return <section className="bbm-vehicle-manager" aria-label="Kelola kendaraan BBM">
    <div className="bbm-manager-head">
      <div>
        <h3>{readOnly ? 'Kendaraan BBM' : 'Kelola Kendaraan BBM'}</h3>
        <p>{readOnly ? 'Daftar penempatan kendaraan untuk laporan BBM. Akses ini hanya lihat.' : 'Jenis dan penugasan berasal dari master Alat & Kendaraan. Penempatan di sini hanya berlaku untuk laporan BBM.'}</p>
      </div>
      <div>
        <button type="button" disabled={busy || loading} onClick={() => setReload((value) => value + 1)}><Icon name="refresh-cw" size={15} /> Muat ulang</button>
        {!readOnly && <button type="button" className="bbm-manager-primary" disabled={busy || loading || !templateOptions.length} onClick={() => { setForm(emptyForm(initialMonth)); setEditing(null); setEnding(null); setError(''); setMessage('') }}><Icon name="plus" size={15} /> Tambah kendaraan</button>}
      </div>
    </div>
    {error && <p className="bbm-error" role="alert">{error}</p>}
    {message && <p className="bbm-success" role="status">{message}</p>}
    {!readOnly && form && <div className="bbm-manager-form">
      <h4>Tambah Kendaraan BBM</h4>
      <div className="bbm-manager-fields">
        <label>Jenis & penugasan<BbmSelect ariaLabel="Jenis dan penugasan kendaraan BBM" value={form.templateId} searchable placeholder="Pilih dari master" options={templateOptions} disabled={busy} onChange={(templateId) => setForm((old) => ({ ...old, templateId }))} /></label>
        <label>Lokasi<BbmSelect ariaLabel="Lokasi kendaraan BBM" value={form.locationId} searchable placeholder="Pilih lokasi" options={locationOptions} disabled={busy} onChange={(locationId) => setForm((old) => ({ ...old, locationId }))} /></label>
        <label>Nopol<input aria-label="Nopol kendaraan BBM baru" maxLength={20} value={form.plate} disabled={busy} placeholder="Contoh: KB 1234 AX" onChange={(event) => setForm((old) => ({ ...old, plate: event.target.value.toUpperCase() }))} /></label>
        <label>Berlaku mulai<BbmMonthPicker ariaLabel="Bulan mulai kendaraan BBM" value={form.month} disabled={busy} onChange={(month) => setForm((old) => ({ ...old, month }))} /></label>
      </div>
      <div className="bbm-manager-actions"><button type="button" disabled={busy} onClick={() => setForm(null)}>Batal</button><button type="button" className="bbm-manager-primary" disabled={busy} onClick={submitNew}>{busy ? 'Menyimpan…' : 'Simpan kendaraan'}</button></div>
    </div>}
    {!readOnly && editing && <div className="bbm-manager-form">
      <h4>Perbarui {editing.label}</h4>
      <div className="bbm-manager-fields">
        <label>Lokasi<BbmSelect ariaLabel="Ubah lokasi kendaraan BBM" value={editing.locationId || ''} searchable options={locationOptions} disabled={busy} onChange={(locationId) => setEditing((old) => ({ ...old, locationId }))} /></label>
        <label>Nopol<input aria-label="Ubah nopol kendaraan BBM" maxLength={20} value={editing.plate} disabled={busy} onChange={(event) => setEditing((old) => ({ ...old, plate: event.target.value.toUpperCase() }))} /></label>
      </div>
      <p>Jenis dan penugasan tetap mengikuti template saat kendaraan dibuat. Akhiri lalu tambah penempatan baru bila jenisnya berubah.</p>
      <div className="bbm-manager-actions"><button type="button" disabled={busy} onClick={() => setEditing(null)}>Batal</button><button type="button" className="bbm-manager-primary" disabled={busy} onClick={submitEdit}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</button></div>
    </div>}
    {!readOnly && ending && <div className="bbm-manager-form">
      <h4>Akhiri Penempatan {ending.plate_display}</h4>
      <p>Laporan sebelum bulan akhir tetap tersedia. Bulan yang sudah memiliki laporan tidak dapat dilewati.</p>
      <label className="bbm-manager-end-month">Berlaku sampai sebelum bulan<BbmMonthPicker ariaLabel="Bulan akhir kendaraan BBM" value={ending.endMonth} min={nextMonth(ending.effective_month.slice(0, 7))} disabled={busy} onChange={(endMonth) => setEnding((old) => ({ ...old, endMonth }))} /></label>
      <div className="bbm-manager-actions"><button type="button" disabled={busy} onClick={() => setEnding(null)}>Batal</button><button type="button" className="bbm-manager-danger" disabled={busy} onClick={submitEnd}>{busy ? 'Menyimpan…' : 'Akhiri penempatan'}</button></div>
    </div>}
    {loading ? <p role="status">Memuat kendaraan BBM…</p> : !(data.vehicles || []).length ? <p className="bbm-manager-empty">Belum ada kendaraan BBM untuk ULP ini.</p> : <div className="bbm-manager-table-wrap">
      <table className="bbm-manager-table">
        <thead><tr><th>Nopol</th><th>Jenis & Penugasan</th><th>Lokasi</th><th>Masa Berlaku</th><th>Status</th>{!readOnly && <th>Aksi</th>}</tr></thead>
        <tbody>{data.vehicles.map((row) => {
          const active = !row.end_month
          return <tr key={row.id}>
            <td><strong>{row.plate_display || 'Belum diisi'}</strong></td>
            <td>{row.label}<small>{row.template_name}</small></td>
            <td>{locationText(row)}</td>
            <td>{monthText(row.effective_month)} — {row.end_month ? monthText(row.end_month) : 'seterusnya'}</td>
            <td><span className={`bbm-manager-status ${active ? 'is-active' : ''}`}>{active ? 'Aktif' : 'Berakhir'}</span></td>
            {!readOnly && <td><div className="bbm-manager-row-actions">
              <button type="button" disabled={busy || !active} onClick={() => { setEditing({ ...row, plate: row.plate_display || '', locationId: row.location_id || '' }); setForm(null); setEnding(null); setError('') }}>Ubah</button>
              <button type="button" disabled={busy || !active} onClick={() => { setEnding({ ...row, endMonth: nextMonth(initialMonth < row.effective_month.slice(0, 7) ? row.effective_month.slice(0, 7) : initialMonth) }); setForm(null); setEditing(null); setError('') }}>Akhiri</button>
            </div></td>}
          </tr>
        })}</tbody>
      </table>
    </div>}
  </section>
}
