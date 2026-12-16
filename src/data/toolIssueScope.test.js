import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { toolIssuesForScope } from './toolIssueWorkflow.js'

const rows = [
  { id: 'a', ulp_id: 'ulp-1', slot_id: 'slot-1' },
  { id: 'b', ulp_id: 'ulp-2', slot_id: 'slot-2' },
  { id: 'c', ulp_id: 'ulp-1', slot_id: 'slot-3' },
  { id: 'd', ulp_id: 'ulp-1', vehicle_id: 'slot-4' },
]
const ids = (items) => items.map((item) => item.id)

assert.deepEqual(ids(toolIssuesForScope(rows)), ['a', 'b', 'c', 'd'], 'Halaman awal Semua ULP menampilkan seluruh laporan UP3')
assert.deepEqual(ids(toolIssuesForScope(rows, { ulpId: 'ulp-1' })), ['a', 'c', 'd'], 'ULP terpilih hanya menampilkan laporan ULP tersebut')
assert.deepEqual(ids(toolIssuesForScope(rows, { ulpId: 'ulp-2' })), ['b'], 'ULP lain tidak ikut tampil')
assert.deepEqual(ids(toolIssuesForScope(rows, { ulpId: 'ulp-1', vehicleId: 'slot-3' })), ['c'], 'Detail kendaraan hanya menampilkan laporan kendaraan itu')
assert.deepEqual(ids(toolIssuesForScope(rows, { ulpId: 'ulp-1', vehicleId: 'slot-2' })), [], 'Laporan ULP lain tidak boleh muncul di detail kendaraan ULP berbeda')
assert.deepEqual(ids(toolIssuesForScope(rows, { vehicleId: 'slot-4' })), ['d'], 'Filter kendaraan mendukung field vehicle_id pada data lama')
assert.deepEqual(ids(toolIssuesForScope(rows, { vehicleId: 'slot-tidak-ada' })), [], 'Kendaraan tanpa laporan harus kosong')

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const coordinator = read('../components/sla/CoordinatorToolIssues.jsx')
const report = read('../components/sla/UlpConditionReport.jsx')
assert.ok(coordinator.includes('toolIssuesForScope(rows, { ulpId: ulpId || null, vehicleId: vehicleId || null })'), 'Panel harus memakai filter scope ULP dan kendaraan')
assert.ok(coordinator.includes('if (vehicleId && (loading || (!error && !visible.length))) return null'), 'Panel harus tersembunyi di detail kendaraan tanpa laporan')
assert.ok(report.includes('vehicleId={selectedVehicleId}'), 'Halaman harus meneruskan kendaraan terpilih ke panel laporan')

console.log('Tool issue scope tests passed.')
