import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

const evidenceCard = read('../components/sla/EvidenceUploadCard.jsx')
assert.ok(evidenceCard.includes('alt={entry.originalFilename} loading="lazy" decoding="async"'), 'Thumbnail evidence tersimpan harus lazy dan async')
assert.ok(evidenceCard.includes('src={entry.previewUrl} alt="" loading="lazy" decoding="async"'), 'Preview evidence baru harus lazy dan async')

const lembur = read('../components/sla/SLALembur.jsx')
assert.ok(lembur.includes('alt={`Foto profil ${r.participantName}`} loading="lazy" decoding="async"'), 'Foto profil peserta Lembur harus lazy')
assert.equal((lembur.match(/alt=\{entry\.originalFilename\} loading="lazy" decoding="async"/g) || []).length, 3, 'Semua foto bukti Lembur di daftar/detail harus lazy')

const pegawai = read('../components/sla/SLADatabasePegawai.jsx')
assert.ok(pegawai.includes('className="sp-pegawai-photo sp-pegawai-photo-thumb" loading="lazy" decoding="async"'), 'Foto usulan pegawai harus lazy')
assert.ok(pegawai.includes('className="sp-pegawai-photo sp-pegawai-photo-large"\n                  loading="lazy"'), 'Foto detail pegawai harus lazy')

const toolEvidence = read('../components/sla/ToolEvidence.jsx')
assert.ok(toolEvidence.includes('loading="lazy" decoding="async"'), 'Foto bukti alat harus lazy dan async')
const vehicleResult = read('../components/sla/VehicleInspectionResultModal.jsx')
assert.ok(vehicleResult.includes('loading="lazy" decoding="async"'), 'Foto hasil inspeksi kendaraan harus lazy dan async')
const bbm = read('../components/sla/BbmReport.jsx')
assert.ok(bbm.includes('alt="Foto bukti laporan BBM" decoding="async"'), 'Lightbox BBM harus async tanpa mengubah perilaku buka foto')

console.log('Evidence image lazy loading tests passed.')
