import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const report = readFileSync(fileURLToPath(new URL('../components/sla/UlpConditionReport.jsx', import.meta.url)), 'utf8')
const style = readFileSync(fileURLToPath(new URL('../styles/index.css', import.meta.url)), 'utf8')

assert.ok(report.includes('const canReturnToOverview = Boolean(canPickUlp && overviewEnabled && !isOverview)'), 'Tombol kembali hanya tersedia saat ringkasan Semua ULP tersedia')
assert.ok(report.includes('const returnToOverview = () => {'), 'Handler kembali ke menu awal hilang')
assert.ok(report.includes('!canReturnToOverview || !canChangeContext()'), 'Kembali ke menu awal harus meminta konfirmasi perubahan belum disimpan')
assert.ok(report.includes("setUlpId('')"), 'Kembali ke menu awal harus membuka halaman Semua ULP')
assert.ok(report.includes('Kembali ke Alat &amp; Kendaraan'), 'Label tombol kembali ke menu awal hilang')
assert.ok(report.includes('Kembali ke daftar kendaraan'), 'Tombol kembali ke daftar kendaraan harus tetap tersedia')
assert.ok(style.includes('.uc-page-nav .uc-page-back'), 'Gaya tombol kembali ke menu awal hilang')

console.log('Tool overview back navigation test passed.')
