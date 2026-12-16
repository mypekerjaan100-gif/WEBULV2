import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

const lazyThumb = read('../components/sla/LazyEvidenceThumb.jsx')
assert.ok(lazyThumb.includes('IntersectionObserver'), 'Thumbnail bukti harus memakai IntersectionObserver')
assert.ok(lazyThumb.includes('rootMargin: \'200px\''), 'Tautan bukti harus diminta sebelum thumbnail terlihat')
assert.ok(lazyThumb.includes('onRequest?.(evidenceId)'), 'Thumbnail harus meminta signed URL saat mendekati layar')
assert.ok(lazyThumb.includes('loading="lazy" decoding="async"'), 'Gambar bukti tetap lazy dan async')
assert.ok(lazyThumb.includes('Foto gagal dimuat'), 'Kegagalan satu foto harus ditampilkan tanpa memblokir foto lain')

const lazyHook = read('../components/sla/useLazyEvidenceUrls.js')
assert.ok(lazyHook.includes('createOvertimeEvidenceSignedUrl(evidenceId)'), 'Hook harus memakai signed URL yang di-cache repository')
assert.ok(lazyHook.includes('pendingRef.current.has(evidenceId)'), 'Permintaan signed URL yang sama tidak boleh dobel')
assert.ok(lazyHook.includes('setErrors((prev) => ({ ...prev, [evidenceId]: true }))'), 'Error harus per bukti, bukan mengosongkan semua URL')

const evidenceCard = read('../components/sla/EvidenceUploadCard.jsx')
assert.ok(evidenceCard.includes('<LazyEvidenceThumb'), 'Kartu unggah harus memakai thumbnail lazy')
assert.ok(evidenceCard.includes('onRequest={onRequestEvidenceUrl}'), 'Kartu unggah harus meneruskan permintaan signed URL')

const lembur = read('../components/sla/SLALembur.jsx')
assert.ok(lembur.includes('useLazyEvidenceUrls('), 'Detail Lembur harus memakai hook signed URL lazy')
assert.ok(lembur.includes('ensureDetailEvidenceUrl') && lembur.includes('ensureLeaveHistoryUrl') && lembur.includes('ensureEvidenceUrl'), 'Semua jalur bukti Lembur harus meminta URL sesuai kebutuhan')
assert.ok(!lembur.includes('Promise.all(images.map(async (entry) => {'), 'Tidak boleh meminta semua signed URL gambar sekaligus')
assert.ok(!lembur.includes('Promise.all(forms.map(async (entry) => {'), 'Tidak boleh meminta semua signed URL form cuti sekaligus')
assert.ok(lembur.includes('<LazyEvidenceThumb evidenceId={entry.id} url={detailEvidenceUrls[entry.id]}'), 'Thumbnail detail harus memakai komponen lazy')
assert.ok(lembur.includes('url={leaveHistoryUrls[entry.id]}'), 'Thumbnail form cuti harus memakai komponen lazy')

const lazyEmployeeHook = read('../components/sla/useLazyEmployeePhotoUrls.js')
assert.ok(lazyEmployeeHook.includes('createEmployeePhotoSignedUrl(photoId)'), 'Foto pegawai harus memakai signed URL yang di-cache repository')
assert.ok(lazyEmployeeHook.includes('pendingRef.current.has(photoId)'), 'Permintaan foto pegawai yang sama tidak boleh dobel')
assert.ok(lazyEmployeeHook.includes('setErrors((prev) => ({ ...prev, [photoId]: true }))'), 'Error foto pegawai harus per foto')
const pegawaiLazy = read('../components/sla/SLADatabasePegawai.jsx')
assert.ok(pegawaiLazy.includes('useLazyEmployeePhotoUrls(orgMap?.contractUuid'), 'Tabel pegawai harus memakai hook foto lazy')
assert.ok(pegawaiLazy.includes('onRequest={ensurePhotoUrl}'), 'Thumbnail pegawai harus meminta URL saat mendekati layar')
assert.ok(!pegawaiLazy.includes('visiblePhotoKey'), 'Tidak boleh meminta semua URL foto satu halaman sekaligus')
assert.ok(!pegawaiLazy.includes('createEmployeePhotoSignedUrls'), 'Tidak boleh memuat semua URL foto halaman sekaligus')

const toolEvidence = read('../components/sla/ToolEvidence.jsx')
assert.ok(toolEvidence.includes('loading="lazy" decoding="async"'), 'Foto bukti alat harus lazy dan async')
const vehicleResult = read('../components/sla/VehicleInspectionResultModal.jsx')
assert.ok(vehicleResult.includes('loading="lazy" decoding="async"'), 'Foto hasil inspeksi kendaraan harus lazy dan async')
const bbm = read('../components/sla/BbmReport.jsx')
assert.ok(bbm.includes('alt="Foto bukti laporan BBM" decoding="async"'), 'Lightbox BBM harus async tanpa mengubah perilaku buka foto')

console.log('Evidence image lazy loading tests passed.')
