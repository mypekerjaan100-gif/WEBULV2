import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const migration = read('../../supabase/migrations/20261216150000_overview_tool_inspection_counts.sql')
const report = read('../components/sla/UlpConditionReport.jsx')

assert.ok(migration.includes('create or replace function public.ops_list_vehicle_condition_overview('), 'RPC ringkasan halaman awal hilang')
assert.ok(migration.includes("v_bundle := public.ops_get_vehicle_condition_report(p_contract_id,p_up3_id,v_unit.id,p_period_month)"), 'Ringkasan harus memakai laporan kondisi bulanan yang sama')
assert.ok(migration.includes("from jsonb_array_elements(coalesce(v_bundle->'inspection_summary','[]'::jsonb)) x"), 'Jumlah inspeksi harus diambil dari inspection_summary')
assert.ok(migration.includes("'inspection_total',v_inspection_total") && migration.includes("'inspection_inspected',v_inspection_inspected") && migration.includes("'inspection_uninspected',v_inspection_uninspected"), 'Field ringkasan inspeksi ULP hilang')
assert.ok(!migration.includes('ops_tool_inspections') || migration.includes('ops_get_vehicle_condition_report'), 'Ringkasan tidak boleh menghitung ulang dengan aturan berbeda')
assert.ok(report.includes('Kelengkapan Rekap') && report.includes('Inspeksi Alat') && report.includes('Inspeksi Kendaraan'), 'Judul kolom ringkasan halaman awal tidak sesuai')
assert.ok(!report.includes('Nopol Belum Diisi'), 'Kolom nopol belum diisi tidak perlu tampil di ringkasan halaman awal')
assert.ok(report.includes('colSpan={7}'), 'Jumlah kolom tabel ringkasan harus disesuaikan')
assert.ok(report.includes('rangeOverview.find'), 'Ringkasan halaman awal harus memakai data inspeksi rentang tanggal')
assert.ok(report.includes('tool_uninspected') && report.includes('vehicle_uninspected'), 'Jumlah alat dan kendaraan per rentang tanggal harus tampil')
assert.ok(report.includes('dari ${rangeRow?.tool_total ?? 0} unit fisik alat sudah diinspeksi · ${rangeLabel(rangeStart)}'), 'Rincian total unit fisik per rentang tanggal harus tersedia pada tooltip')
assert.ok(report.includes('Rentang Tanggal'), 'Pemilih rentang tanggal harus berlabel jelas')
assert.ok(report.includes('rangeLabel(range)'), 'Opsi pemilih harus memakai label tanggal dalam bulan')
assert.ok(!/\bpekan\b/i.test(report), 'Tampilan tidak boleh menyebut pekan yang dapat melintasi bulan')
assert.ok(report.includes('uc-inspection-counts--compact'), 'Tampilan ringkas inspeksi ULP hilang')

console.log('Overview tool inspection counts test passed.')
