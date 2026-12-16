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
assert.ok(report.includes('Kelengkapan Rekap') && report.includes('Inspeksi Alat'), 'Judul kolom ringkasan halaman awal tidak sesuai')
assert.ok(!report.includes('Nopol Belum Diisi'), 'Kolom nopol belum diisi tidak perlu tampil di ringkasan halaman awal')
assert.ok(report.includes('colSpan={6}'), 'Jumlah kolom tabel ringkasan harus disesuaikan')
assert.ok(report.includes('selesai') && report.includes('belum'), 'Ringkasan inspeksi ringkas selesai/belum belum ada di halaman awal')
assert.ok(report.includes('uc-inspection-counts--compact'), 'Tampilan ringkas inspeksi ULP hilang')
assert.ok(report.includes('dari ${inspectionTotal} unit fisik alat sudah diinspeksi'), 'Rincian total unit fisik harus tetap tersedia pada tooltip')
assert.ok(report.includes('row.inspection_total != null'), 'Fallback ringkasan inspeksi yang belum tersedia hilang')
assert.ok(!report.includes('unit fisik alat · {conditionMonthLabel(month)}'), 'Keterangan tambahan di bawah angka harus dihapus dari tampilan')

console.log('Overview tool inspection counts test passed.')
