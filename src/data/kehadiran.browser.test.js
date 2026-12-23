import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx')
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kehadiran-test-'))

const MOCK_REPOSITORY = `
const buildInitialState = () => {
  const planA = {}
  for (let day = 1; day <= 23; day++) planA[day] = 'P'
  for (let day = 24; day <= 30; day++) planA[day] = 'L'
  const planB = {}
  for (let day = 1; day <= 22; day++) planB[day] = 'S'
  for (let day = 23; day <= 30; day++) planB[day] = 'L'
  return {
    std_days: 22,
    can_edit_std_days: true,
    groups: [
      {
        group_key: 'up3-bs',
        group_type: 'UP3_OPERATOR_BS',
        title: 'ABSENSI PIKET OPERATOR BASE STATION UP3 SINGKAWANG',
        schedule_title: 'JADWAL PIKET OPERATOR BASE STATION UP3 SINGKAWANG',
        short_title: 'Operator Base Station',
        unit_id: null,
        unit_legacy_key: 'up3',
        unit_name: 'UP3 Singkawang',
        unit_code: 'UP3_SINGKAWANG',
        unit_code2: 'UNIT_UP3_SINGKAWANG',
        can_manage: true,
        location_options: [{ location_id: 'loc-bs', location_name: 'Base Station Singkawang', location_type: 'UNIT_OFFICE' }],
        employees: [
          { employee_id: 'emp-a', name: 'Petugas Satu', nip: 'NIP-001', position_name: 'Operator BS', unit_name: 'UP3 Singkawang', work_location_id: 'loc-bs', work_location_name: 'Base Station Singkawang', work_location_type: 'UNIT_OFFICE', work_location_source: 'MASTER', work_location_revision: 0, master_work_location_name: 'Base Station Singkawang', master_work_location_type: 'UNIT_OFFICE', shift_hours: 8 },
          { employee_id: 'emp-b', name: 'Petugas Dua', nip: 'NIP-002', position_name: 'Operator BS', unit_name: 'UP3 Singkawang', work_location_id: 'loc-bs', work_location_name: 'Base Station Singkawang', work_location_type: 'UNIT_OFFICE', work_location_source: 'MASTER', work_location_revision: 0, master_work_location_name: 'Base Station Singkawang', master_work_location_type: 'UNIT_OFFICE', shift_hours: 8 },
        ],
        schedule: { exists: true, status: 'PUBLISHED', revision: 2, published_at: '2026-11-01T08:00:00Z', cells: { 'emp-a': planA, 'emp-b': planB } },
        attendance: { exists: false, status: 'DRAFT', revision: 0, finalized_at: null, needs_review: false, primary: {}, replacements: {} },
      },
      {
        group_key: 'ulp:unit-4',
        group_type: 'ULP',
        title: 'ABSENSI PIKET ULP BENGKAYANG',
        schedule_title: 'JADWAL PIKET ULP BENGKAYANG',
        short_title: 'ULP Bengkayang',
        unit_id: 'unit-4',
        unit_legacy_key: 'ulp-4',
        unit_name: 'ULP Bengkayang',
        unit_code: 'BENGKAYANG',
        unit_code2: 'UNIT_BENGKAYANG',
        can_manage: true,
        location_options: [
          { location_id: 'loc-bengkayang', location_name: 'ULP Bengkayang', location_type: 'UNIT_OFFICE' },
          { location_id: 'loc-ledo', location_name: 'LEDO', location_type: 'KANTOR_JAGA' },
          { location_id: 'loc-cempaka', location_name: 'CEMPAKA PUTIH', location_type: 'KANTOR_JAGA' },
        ],
        employees: [
          { employee_id: 'emp-c', name: 'Petugas Tiga', nip: 'NIP-003', position_name: 'Petugas Pelayanan Teknik', unit_name: 'ULP Bengkayang', work_location_id: 'loc-ledo', work_location_name: 'LEDO', work_location_type: 'KANTOR_JAGA', work_location_source: 'MASTER', work_location_revision: 0, master_work_location_name: 'LEDO', master_work_location_type: 'KANTOR_JAGA', shift_hours: 8 },
        ],
        schedule: { exists: true, status: 'DRAFT', revision: 1, published_at: null, cells: { 'emp-c': { 1: 'L', 2: 'P', 3: 'P', 4: 'L', 5: 'L' } } },
        attendance: { exists: false, status: 'DRAFT', revision: 0, finalized_at: null, needs_review: false, primary: {}, replacements: {} },
      },
      {
        group_key: 'ulp:unit-3',
        group_type: 'ULP',
        title: 'ABSENSI PIKET ULP PEMANGKAT',
        schedule_title: 'JADWAL PIKET ULP PEMANGKAT',
        short_title: 'ULP Pemangkat',
        unit_id: 'unit-3',
        unit_legacy_key: 'ulp-3',
        unit_name: 'ULP Pemangkat',
        unit_code: 'PEMANGKAT',
        unit_code2: 'UNIT_PEMANGKAT',
        can_manage: true,
        location_options: [
          { location_id: 'loc-pemangkat', location_name: 'ULP Pemangkat', location_type: 'UNIT_OFFICE' },
          { location_id: 'loc-selakau', location_name: 'SELAKAU', location_type: 'KANTOR_JAGA' },
        ],
        employees: [
          { employee_id: 'emp-d', name: 'Petugas Empat', nip: 'NIP-004', position_name: 'Petugas Pelayanan Teknik', unit_name: 'ULP Pemangkat', work_location_id: 'loc-selakau', work_location_name: 'SELAKAU', work_location_type: 'KANTOR_JAGA', work_location_source: 'MASTER', work_location_revision: 0, master_work_location_name: 'SELAKAU', master_work_location_type: 'KANTOR_JAGA', shift_hours: 8 },
        ],
        schedule: { exists: false, status: 'DRAFT', revision: 0, published_at: null, cells: {} },
        attendance: { exists: false, status: 'DRAFT', revision: 0, finalized_at: null, needs_review: false, primary: {}, replacements: {} },
      },
    ],
  }
}
let state = buildInitialState()
window.__khCalls = []
window.__khState = state
window.__khReset = () => { state = buildInitialState(); window.__khState = state; window.__khCalls = [] }
const clone = (value) => JSON.parse(JSON.stringify(value))
const findGroup = (key) => state.groups.find((group) => group.group_key === key)
const conflict = (message) => { const error = new Error(message); error.code = '40001'; return error }
const pushCall = (name, payload) => window.__khCalls.push({ name, payload: clone(payload) })
const syncState = () => { window.__khState = state }

export const getKehadiranMonth = async ({ contractId, up3Id, month }) => {
  pushCall('getKehadiranMonth', { contractId, up3Id, month })
  return clone({ month: month + '-01', std_days: state.std_days, can_edit_std_days: state.can_edit_std_days, groups: state.groups })
}

export const saveKehadiranCell = async (args) => {
  pushCall('saveKehadiranCell', args)
  const group = findGroup(args.groupKey)
  if (!group) throw new Error('Kelompok tidak ditemukan')
  if (args.sheetKind === 'schedule') {
    if (!group.schedule.exists) { group.schedule.exists = true; group.schedule.status = 'DRAFT'; group.schedule.revision = 0; group.schedule.cells = {} }
    if (args.expectedRevision !== group.schedule.revision) throw conflict('Jadwal berubah di sesi lain. Muat ulang data terbaru.')
    const cells = group.schedule.cells[args.employeeId] || (group.schedule.cells[args.employeeId] = {})
    const oldCode = cells[args.day] || ''
    const nextCode = args.code || ''
    if (oldCode === nextCode) return { sheet_kind: 'schedule', revision: group.schedule.revision, status: group.schedule.status, changed: false, needs_review: false, code: nextCode }
    if (nextCode) cells[args.day] = nextCode; else delete cells[args.day]
    group.schedule.revision += 1
    let review = false
    if (group.schedule.status === 'PUBLISHED' && group.attendance.exists) {
      group.attendance.needs_review = true
      review = true
    }
    syncState()
    return { sheet_kind: 'schedule', revision: group.schedule.revision, status: group.schedule.status, changed: true, needs_review: review, code: nextCode }
  }
  if (!group.schedule.exists || group.schedule.status !== 'PUBLISHED') throw new Error('Terbitkan jadwal terlebih dahulu sebelum mengisi absensi.')
  if (!group.attendance.exists) {
    if (args.expectedRevision !== 0) throw conflict('Absensi berubah di sesi lain. Muat ulang data terbaru.')
    const preview = args.sheetKind === 'attendance_primary'
      ? (args.code && args.code !== (group.schedule.cells[args.employeeId]?.[args.day] || '') ? args.code : '')
      : (args.code || '')
    if (!preview) return { sheet_kind: args.sheetKind, revision: 0, status: 'DRAFT', changed: false, needs_review: false, effective_code: group.schedule.cells[args.employeeId]?.[args.day] || '', override_code: '' }
    group.attendance.exists = true
    group.attendance.status = 'DRAFT'
    group.attendance.revision = 0
    group.attendance.primary = group.attendance.primary || {}
    group.attendance.replacements = group.attendance.replacements || {}
  } else {
    if (args.expectedRevision !== group.attendance.revision) throw conflict('Absensi berubah di sesi lain. Muat ulang data terbaru.')
    if (group.attendance.status === 'FINAL') throw new Error('Absensi sudah final. Buka kembali absensi untuk melakukan koreksi.')
  }
  if (args.sheetKind === 'attendance_primary') {
    const planCode = group.schedule.cells[args.employeeId]?.[args.day] || ''
    const nextOverride = !args.code || args.code === planCode ? '' : args.code
    const map = group.attendance.primary[args.employeeId] || (group.attendance.primary[args.employeeId] = {})
    const oldOverride = map[args.day] || ''
    if (oldOverride === nextOverride) return { sheet_kind: args.sheetKind, revision: group.attendance.revision, status: group.attendance.status, changed: false, needs_review: group.attendance.needs_review, effective_code: nextOverride || planCode, override_code: nextOverride }
    if (nextOverride) map[args.day] = nextOverride; else delete map[args.day]
    group.attendance.revision += 1
    syncState()
    return { sheet_kind: args.sheetKind, revision: group.attendance.revision, status: group.attendance.status, changed: true, needs_review: group.attendance.needs_review, effective_code: nextOverride || planCode, override_code: nextOverride }
  }
  const map = group.attendance.replacements[args.employeeId] || (group.attendance.replacements[args.employeeId] = {})
  const nextCode = args.code || ''
  const oldCode = map[args.day] || ''
  if (oldCode !== nextCode) {
    if (nextCode) map[args.day] = nextCode; else delete map[args.day]
    group.attendance.revision += 1
  }
  syncState()
  return { sheet_kind: args.sheetKind, revision: group.attendance.revision, status: group.attendance.status, changed: oldCode !== nextCode, needs_review: group.attendance.needs_review, effective_code: '', override_code: nextCode }
}

export const publishKehadiranSchedule = async (args) => {
  pushCall('publishKehadiranSchedule', args)
  const group = findGroup(args.groupKey)
  if (!group.schedule.exists || !Object.keys(group.schedule.cells || {}).length) throw new Error('Jadwal masih kosong')
  if (args.expectedRevision !== group.schedule.revision) throw conflict('Jadwal berubah di sesi lain. Muat ulang data terbaru.')
  let review = false
  if (group.schedule.status !== 'PUBLISHED') {
    group.schedule.status = 'PUBLISHED'
    group.schedule.revision += 1
    group.schedule.published_at = '2026-11-02T08:00:00Z'
    if (group.attendance.exists) { group.attendance.needs_review = true; review = true }
  }
  syncState()
  return { status: group.schedule.status, revision: group.schedule.revision, published_at: group.schedule.published_at, needs_review: review }
}

export const continueKehadiranSchedule = async (args) => {
  pushCall('continueKehadiranSchedule', args)
  throw new Error('Jadwal bulan tujuan sudah berisi data dan tidak akan ditimpa.')
}

export const setKehadiranScheduleRowOrder = async (args) => {
  pushCall('setKehadiranScheduleRowOrder', args)
  const group = findGroup(args.groupKey)
  const revision = Number(group.schedule_row_order_revision || 0)
  if (args.expectedRevision !== revision) throw conflict('Urutan Jadwal berubah di sesi lain. Muat ulang data terbaru.')
  group.schedule_row_order = [...args.employeeIds]
  group.schedule_row_order_revision = revision + 1
  syncState()
  return {
    revision: group.schedule_row_order_revision,
    employee_ids: group.schedule_row_order,
    changed: true,
  }
}

export const finalizeKehadiranAttendance = async (args) => {
  pushCall('finalizeKehadiranAttendance', args)
  const group = findGroup(args.groupKey)
  if (!group.schedule.exists || group.schedule.status !== 'PUBLISHED') throw new Error('Terbitkan jadwal terlebih dahulu sebelum memfinalkan absensi.')
  if (!group.attendance.exists) {
    if (args.expectedRevision !== 0) throw conflict('Absensi berubah di sesi lain. Muat ulang data terbaru.')
    group.attendance.exists = true; group.attendance.revision = 0; group.attendance.status = 'DRAFT'
  }
  if (args.expectedRevision !== group.attendance.revision) throw conflict('Absensi berubah di sesi lain. Muat ulang data terbaru.')
  if (group.attendance.status !== 'FINAL') {
    group.attendance.status = 'FINAL'
    group.attendance.revision += 1
    group.attendance.needs_review = false
    group.attendance.finalized_at = '2026-11-30T10:00:00Z'
    ;(group.history || (group.history = [])).push({ action: 'FINALIZE', actor: 'test' })
  }
  syncState()
  return { status: 'FINAL', revision: group.attendance.revision, finalized_at: group.attendance.finalized_at, needs_review: false }
}

export const reopenKehadiranAttendance = async (args) => {
  pushCall('reopenKehadiranAttendance', args)
  const group = findGroup(args.groupKey)
  if (!args.reason || args.reason.trim().length < 3) throw new Error('Alasan koreksi wajib diisi minimal 3 karakter')
  if (!group.attendance.exists) throw new Error('Absensi belum tersedia')
  if (args.expectedRevision !== group.attendance.revision) throw conflict('Absensi berubah di sesi lain. Muat ulang data terbaru.')
  if (group.attendance.status !== 'FINAL') throw new Error('Absensi belum final')
  group.attendance.status = 'DRAFT'
  group.attendance.finalized_at = null
  group.attendance.revision += 1
  ;(group.history || (group.history = [])).push({ action: 'REOPEN', reason: args.reason.trim(), actor: 'test' })
  syncState()
  return { status: 'DRAFT', revision: group.attendance.revision, needs_review: group.attendance.needs_review }
}

export const clearKehadiranReview = async (args) => {
  pushCall('clearKehadiranReview', args)
  const group = findGroup(args.groupKey)
  if (!group.attendance.exists) throw new Error('Absensi belum tersedia')
  if (args.expectedRevision !== group.attendance.revision) throw conflict('Absensi berubah di sesi lain. Muat ulang data terbaru.')
  group.attendance.needs_review = false
  group.attendance.revision += 1
  syncState()
  return { status: group.attendance.status, revision: group.attendance.revision, needs_review: false }
}

export const setKehadiranStdDays = async (args) => {
  pushCall('setKehadiranStdDays', args)
  state.std_days = args.stdDays
  syncState()
  return { std_days: state.std_days }
}

export const setKehadiranShiftHours = async (args) => {
  pushCall('setKehadiranShiftHours', args)
  const group = findGroup(args.groupKey)
  const employee = group?.employees.find((item) => item.employee_id === args.employeeId)
  if (!employee) throw new Error('Pegawai tidak termasuk kelompok pada periode ini')
  employee.shift_hours = args.shiftHours
  syncState()
  return { shift_hours: args.shiftHours }
}

export const setKehadiranScheduleLocation = async (args) => {
  pushCall('setKehadiranScheduleLocation', args)
  const group = findGroup(args.groupKey)
  const employee = group?.employees.find((item) => item.employee_id === args.employeeId)
  if (!employee) throw new Error('Pegawai tidak termasuk kelompok pada periode ini')
  if (args.expectedRevision !== (employee.work_location_revision || 0)) {
    throw conflict('Lokasi jadwal berubah di sesi lain. Muat ulang data terbaru.')
  }
  const location = args.locationId
    ? group.location_options.find((item) => item.location_id === args.locationId)
    : {
        location_id: employee.work_location_id,
        location_name: employee.master_work_location_name,
        location_type: employee.master_work_location_type,
      }
  if (!location) throw new Error('Lokasi tidak tersedia untuk kelompok ini')
  employee.work_location_id = location.location_id
  employee.work_location_name = location.location_name
  employee.work_location_type = location.location_type
  employee.work_location_source = args.locationId ? 'OVERRIDE' : 'MASTER'
  employee.work_location_revision = args.locationId ? (employee.work_location_revision || 0) + 1 : 0
  syncState()
  return {
    location_id: employee.work_location_id,
    location_name: employee.work_location_name,
    location_type: employee.work_location_type,
    location_source: employee.work_location_source,
    revision: employee.work_location_revision,
    needs_review: false,
  }
}
`

const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
  plugins: [{
    name: 'kehadiran-browser-test',
    configureServer(vite) {
      vite.middlewares.use('/favicon.ico', (_req, res) => {
        res.statusCode = 204
        res.end()
      })
      vite.middlewares.use('/kehadiran-browser-test', (_req, res) => {
        res.setHeader('Content-Type', 'text/html')
        res.end('<!doctype html><html><body style="margin:0"><main id="root"></main></body></html>')
      })
    },
  }],
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  })
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('favicon')) errors.push(message.text())
  })
  await page.route('**/src/data/kehadiranRepository.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: MOCK_REPOSITORY,
  }))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/kehadiran-browser-test`)
  await page.evaluate(async () => {
    const { default: Refresh } = await import('/@react-refresh')
    Refresh.injectIntoGlobalHook(window)
    window.$RefreshReg$ = () => {}
    window.$RefreshSig$ = () => (type) => type
    window.__vite_plugin_react_preamble_installed__ = true
    await import('/src/styles/index.css')
    const r = await import('/node_modules/.vite/deps/react.js')
    const React = r.default ?? r
    const dom = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { default: KehadiranReport } = await import('/src/components/sla/KehadiranReport.jsx')
    window.__mountKh = (props = {}) => {
      if (window.__khRoot) window.__khRoot.unmount()
      const host = document.getElementById('root')
      host.innerHTML = '<div id="kh-mount"></div>'
      window.__khRoot = (dom.createRoot ?? dom.default.createRoot)(document.getElementById('kh-mount'))
      window.__khRoot.render(
        React.createElement(
          'div',
          { className: 'page page-sla page-kehadiran', style: { padding: 16 } },
          React.createElement(KehadiranReport, {
            contractId: 'contract',
            up3Id: 'up3',
            initialMonth: '2026-11-01',
            accessRole: 'super',
            ...props,
          }),
        ),
      )
    }
    window.__mountKh()
  })
  await page.locator('.kh-plan-table, .kh-attendance-table, .kh-khk-table').first().waitFor()

  const mount = async (props = {}, { reset = false } = {}) => {
    if (reset) await page.evaluate(() => window.__khReset())
    await page.evaluate((nextProps) => window.__mountKh(nextProps), props)
    await page.waitForTimeout(160)
    await page.locator('.kh-attendance-table, .kh-khk-table').first().waitFor()
  }
  const cellLocator = (rowId, kind, day) => page.locator(`td[data-row="${rowId}"][data-kind="${kind}"][data-day="${day}"]`)
  const chooseDropdown = async (label, optionName) => {
    await page.getByLabel(label, { exact: true }).click()
    await page.getByRole('option', { name: optionName, exact: true }).click()
  }
  const khkRow = (personKeyPart) => page.locator(`tr[data-khk-person*="${personKeyPart}"]`)
  const readKhkCells = async (personKeyPart) => (await khkRow(personKeyPart).locator('td').allInnerTexts()).map((text) => text.trim())
  const waitCellText = (rowId, kind, day, expected) => page.waitForFunction(
    ({ rowId, kind, day, expected }) => {
      const cell = document.querySelector(`td[data-row="${rowId}"][data-kind="${kind}"][data-day="${day}"]`)
      return (cell?.textContent || '').trim() === expected
    },
    { rowId, kind, day, expected },
  )
  const assertFullTable = async (label) => {
    const metrics = await page.evaluate(() => {
      const scroller = document.querySelector('.kh-sheet-scroll')
      const style = getComputedStyle(scroller)
      return {
        scrollHeight: scroller.scrollHeight,
        clientHeight: scroller.clientHeight,
        maxHeight: style.maxHeight,
        pageScrollHeight: document.documentElement.scrollHeight,
        viewportHeight: window.innerHeight,
      }
    })
    assert.equal(metrics.maxHeight, 'none', `${label}: tidak ada batas tinggi tabel`)
    assert.ok(metrics.scrollHeight <= metrics.clientHeight + 1, `${label}: tabel tampil penuh ke bawah tanpa gulir vertikal internal (${metrics.scrollHeight} vs ${metrics.clientHeight})`)
    return metrics
  }

  // 1. Tab awal Jadwal; pergantian bulan selalu memuat periode yang dipilih.
  assert.equal(await page.getByRole('tab', { name: 'Jadwal' }).getAttribute('aria-selected'), 'true')
  assert.equal(await page.locator('.kh-plan-table').count(), 3)
  assert.equal(await page.getByRole('button', { name: 'Buat dari Bulan Sebelumnya', exact: true }).count(), 1)
  await page.getByRole('button', { name: 'Buat dari Bulan Sebelumnya', exact: true }).click()
  const continueDialog = page.getByRole('dialog', { name: 'Buat jadwal dari bulan sebelumnya?' })
  await continueDialog.waitFor()
  assert.match(await continueDialog.innerText(), /Jadwal dibuat sebagai draf/i)
  await continueDialog.getByRole('button', { name: 'Batal', exact: true }).click()
  await chooseDropdown('Pilih kelompok', 'Operator Base Station')
  await page.getByRole('button', { name: 'Atur Urutan', exact: true }).click()
  const rowOrderDialog = page.getByRole('dialog', { name: /Atur Urutan Pegawai/ })
  await rowOrderDialog.waitFor()
  await rowOrderDialog.getByRole('button', { name: 'Turunkan Petugas Satu', exact: true }).click()
  await rowOrderDialog.getByRole('button', { name: 'Simpan Urutan', exact: true }).click()
  await page.getByText('Urutan pegawai Jadwal Operator Base Station berhasil disimpan.', { exact: true }).waitFor()
  assert.equal((await page.locator('.kh-plan-table tbody .kh-name').first().innerText()).trim(), 'Petugas Dua')
  await page.getByRole('tab', { name: 'Absensi' }).click()
  assert.equal((await page.locator('.kh-attendance-table tbody .kh-name').first().innerText()).trim(), 'Petugas Satu')
  await page.getByRole('tab', { name: 'Jadwal' }).click()
  await chooseDropdown('Pilih bulan', 'Desember 2026')
  await page.locator('.kh-plan-table').first().waitFor()
  assert.match(await page.locator('.kh-plan-table .kh-month-row').first().innerText(), /^BULAN DESEMBER 2026$/i)
  assert.equal(await page.evaluate(() => window.__khCalls.filter((call) => call.name === 'getKehadiranMonth').at(-1).payload.month), '2026-12')
  await chooseDropdown('Pilih bulan', 'November 2026')
  await page.locator('.kh-plan-table').first().waitFor()
  assert.match(await page.locator('.kh-plan-table .kh-month-row').first().innerText(), /^BULAN NOVEMBER 2026$/i)
  await page.getByRole('tab', { name: 'Absensi' }).click()
  await page.locator('.kh-attendance-table').first().waitFor()

  // 2. Data nyata dari RPC: tidak ada data contoh lokal; tiga kelompok tampil dari server.
  assert.equal(await page.locator('.kh-attendance-table').count(), 3)
  assert.match(await page.getByText('Data resmi · tersimpan di database').innerText(), /Data resmi/)
  assert.equal(await page.getByText('Dian Vibrianto').count(), 0, 'data contoh lama tidak boleh ada di UI')
  assert.equal(await page.getByLabel('Pilih kelompok').isDisabled(), false)
  const fullAbsensi = await assertFullTable('Absensi')
  assert.ok(fullAbsensi.pageScrollHeight > fullAbsensi.viewportHeight)

  // 3. Pilih kelompok up3-bs: layout Excel, judul & freeze kolom.
  await chooseDropdown('Pilih kelompok', 'Operator Base Station')
  await page.waitForTimeout(100)
  assert.equal(await page.locator('.kh-attendance-table').count(), 1)
  assert.match(await page.locator('.kh-attendance-table .kh-title-row').innerText(), /^ABSENSI PIKET OPERATOR BASE STATION UP3 SINGKAWANG$/i)
  assert.match(await page.locator('.kh-attendance-table .kh-month-row').innerText(), /^BULAN NOVEMBER 2026$/i)
  const dayHeaders = await page.locator('.kh-attendance-table .kh-head-days th').allInnerTexts()
  assert.equal(dayHeaders.length, 60)
  assert.deepEqual(dayHeaders.slice(0, 30).map(Number), Array.from({ length: 30 }, (_, index) => index + 1))
  assert.deepEqual(dayHeaders.slice(30), dayHeaders.slice(0, 30))
  assert.equal((await cellLocator('emp-a', 'attendance', 1).innerText()).trim(), 'P')
  const sticky = await page.evaluate(() => {
    const scroller = document.querySelector('.kh-sheet-scroll')
    scroller.scrollLeft = 260
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const sr = scroller.getBoundingClientRect()
      const no = document.querySelector('.kh-attendance-table tbody td.kh-stick-1').getBoundingClientRect()
      const name = document.querySelector('.kh-attendance-table tbody td.kh-stick-3').getBoundingClientRect()
      const headName = document.querySelector('.kh-attendance-table thead tr.kh-head-main th.kh-stick-3').getBoundingClientRect()
      const titleText = document.querySelector('.kh-attendance-table .kh-title-row .kh-title-text').getBoundingClientRect()
      const monthText = document.querySelector('.kh-attendance-table .kh-month-row .kh-title-text').getBoundingClientRect()
      resolve({
        scrollLeft: scroller.scrollLeft,
        noDelta: no.left - sr.left,
        nameDelta: name.left - sr.left,
        headDelta: headName.left - sr.left,
        titleDelta: titleText.left - sr.left,
        monthDelta: monthText.left - sr.left,
      })
    })))
  })
  assert.ok(sticky.scrollLeft >= 200)
  assert.ok(sticky.noDelta <= 1, `kolom NO menempel tepi kiri, delta ${sticky.noDelta}`)
  assert.ok(sticky.nameDelta > 100)
  assert.ok(Math.abs(sticky.headDelta - sticky.nameDelta) < 1)
  assert.ok(sticky.titleDelta >= 0 && sticky.titleDelta <= 30)
  assert.ok(sticky.monthDelta >= 0 && sticky.monthDelta <= 30)
  await page.evaluate(() => { document.querySelector('.kh-sheet-scroll').scrollLeft = 0 })

  // 3. Editor sel & rumus KHK: PGC menambah KHK, Pengganti Hari Sama terpisah.
  const offDayCell = cellLocator('emp-a', 'attendance', 24)
  await offDayCell.scrollIntoViewIfNeeded()
  await offDayCell.click()
  await page.getByRole('dialog').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Pilih TK', exact: true }).count(), 0)
  for (const code of ['P', 'S', 'M', 'SP', 'L', 'Sakit', 'Cuti', 'Izin', 'PGC', 'PGI', 'PGS']) {
    assert.equal(await page.getByRole('button', { name: `Pilih ${code}`, exact: true }).count(), 1, `opsi ${code}`)
  }
  await page.getByRole('button', { name: 'Pilih PGC', exact: true }).click()
  await waitCellText('emp-a', 'attendance', 24, 'PGC')
  await page.getByRole('tab', { name: 'KHK' }).click()
  await page.locator('.kh-khk-table').waitFor()
  assert.equal(await page.getByLabel('Hari kerja standar').inputValue(), '22')
  let empA = await readKhkCells('emp-a')
  assert.equal(empA.length, 35)
  assert.equal(empA[13], '23')
  assert.equal(empA[18], '1', 'PGC absensi utama terhitung')
  assert.equal(empA[23], '2', 'Kelebihan Hari naik dari 1 menjadi 2')
  assert.equal(empA[26], '—', 'nominal belum diaktifkan')
  assert.equal(empA[27], '—')
  assert.equal(empA[28], '—')
  assert.equal(await page.locator('.kh-stats').innerText().then((text) => text.includes('Rp ')), false)
  assert.match(await page.locator('.kh-stats').innerText(), /TOTAL PGC/i)
  const empB = await readKhkCells('emp-b')
  assert.equal(empB[13], '22')
  assert.equal(empB[23], '0')

  await page.getByRole('tab', { name: 'Absensi' }).click()
  await page.locator('.kh-attendance-table').waitFor()
  const replacementCell = cellLocator('emp-a', 'replacements', 2)
  await replacementCell.scrollIntoViewIfNeeded()
  await replacementCell.click()
  await page.getByRole('dialog').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Pilih P', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Pilih Sakit', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Pilih PGC', exact: true }).count(), 1)
  assert.equal(await page.getByRole('button', { name: 'Pilih PGI', exact: true }).count(), 1)
  assert.equal(await page.getByRole('button', { name: 'Pilih PGS', exact: true }).count(), 1)
  await page.getByRole('button', { name: 'Pilih PGC', exact: true }).click()
  await waitCellText('emp-a', 'replacements', 2, 'PGC')
  await page.getByRole('tab', { name: 'KHK' }).click()
  empA = await readKhkCells('emp-a')
  assert.equal(empA[18], '2')
  assert.equal(empA[23], '3')
  await page.getByRole('tab', { name: 'Absensi' }).click()
  await replacementCell.scrollIntoViewIfNeeded()
  await page.waitForTimeout(60)
  await replacementCell.click()
  await page.getByRole('button', { name: 'Pilih kosong', exact: true }).click()
  await waitCellText('emp-a', 'replacements', 2, '')
  await page.getByRole('tab', { name: 'KHK' }).click()
  empA = await readKhkCells('emp-a')
  assert.equal(empA[18], '1')
  assert.equal(empA[23], '2')

  // 4. Jadwal: hanya kode shift, mengubah jadwal menandai absensi perlu diperiksa.
  await page.getByRole('tab', { name: 'Jadwal' }).click()
  await page.locator('.kh-plan-table').waitFor()
  await assertFullTable('Jadwal')
  assert.match(await page.locator('.kh-plan-table thead').innerText(), /LOKASI PENEMPATAN/)
  const planCell = cellLocator('emp-a', 'plan', 3)
  await planCell.scrollIntoViewIfNeeded()
  assert.equal((await planCell.innerText()).trim(), 'P')
  await planCell.click()
  await page.getByRole('dialog').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Pilih Sakit', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Pilih PGC', exact: true }).count(), 0)
  await page.getByRole('button', { name: 'Pilih SP', exact: true }).click()
  await waitCellText('emp-a', 'plan', 3, 'SP')
  await page.getByText('Perlu diperiksa', { exact: true }).waitFor()
  await page.getByRole('tab', { name: 'Absensi' }).click()
  await page.locator('.kh-attendance-table').waitFor()
  assert.equal((await cellLocator('emp-a', 'attendance', 3).innerText()).trim(), 'SP', 'sel tanpa override mengikuti jadwal terbaru')
  assert.equal((await cellLocator('emp-a', 'attendance', 24).innerText()).trim(), 'PGC', 'override absensi tidak tertimpa perubahan jadwal')
  await page.getByRole('button', { name: 'Tandai sudah diperiksa', exact: true }).click()
  await page.getByText('Perlu diperiksa', { exact: true }).waitFor({ state: 'detached' })

  // 5. Finalisasi, kunci edit, buka kembali dengan alasan, audit riwayat.
  await page.getByRole('button', { name: 'Finalkan Absensi', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Finalkan', exact: true }).click()
  await page.getByText('Absensi final', { exact: true }).waitFor()
  assert.equal(await page.locator('td[data-kind="attendance"][role="button"]').count(), 0)
  const lockedCell = cellLocator('emp-a', 'attendance', 24)
  await lockedCell.scrollIntoViewIfNeeded()
  await lockedCell.click()
  await page.waitForTimeout(80)
  assert.equal(await page.getByRole('dialog').count(), 0, 'sel terkunci setelah final')
  await page.getByRole('button', { name: 'Buka Kembali', exact: true }).click()
  const reopenDialog = page.getByRole('dialog')
  await reopenDialog.waitFor()
  assert.equal(await reopenDialog.getByRole('button', { name: 'Buka Kembali', exact: true }).isDisabled(), true)
  await reopenDialog.getByLabel('Alasan koreksi').fill('Koreksi kode absensi setelah verifikasi')
  await reopenDialog.getByRole('button', { name: 'Buka Kembali', exact: true }).click()
  await page.getByText('Absensi draf', { exact: true }).waitFor()
  assert.equal(await page.locator('td[data-row="emp-a"][data-kind="attendance"][data-day="24"][role="button"]').count(), 1)
  const audit = await page.evaluate(() => window.__khState.groups.find((group) => group.group_key === 'up3-bs').history)
  assert.equal(audit[audit.length - 1].action, 'REOPEN')
  assert.equal(audit[audit.length - 1].reason, 'Koreksi kode absensi setelah verifikasi')

  // 6. Muat ulang dari backend mempertahankan data yang tersimpan.
  await mount({ accessRole: 'super', defaultTab: 'absensi' })
  await chooseDropdown('Pilih kelompok', 'Operator Base Station')
  await page.waitForTimeout(80)
  assert.equal((await cellLocator('emp-a', 'attendance', 24).innerText()).trim(), 'PGC')
  assert.equal((await cellLocator('emp-a', 'attendance', 3).innerText()).trim(), 'SP')
  await page.getByRole('tab', { name: 'Jadwal' }).click()
  await page.locator('.kh-plan-table').waitFor()
  assert.equal((await cellLocator('emp-a', 'plan', 3).innerText()).trim(), 'SP')

  // 7. Pengaturan KHK: hari kerja standar & jam shift tersimpan ke backend.
  await page.getByRole('tab', { name: 'KHK' }).click()
  await page.locator('.kh-khk-table').waitFor()
  const stdInput = page.getByLabel('Hari kerja standar')
  await stdInput.fill('23')
  await stdInput.press('Enter')
  await page.waitForTimeout(120)
  assert.equal(await stdInput.inputValue(), '23')
  empA = await readKhkCells('emp-a')
  assert.equal(empA[11], '23')
  assert.equal(empA[12], '184')
  await stdInput.fill('22')
  await stdInput.press('Enter')
  await page.waitForTimeout(120)
  const shiftSelect = page.getByLabel('Shift jam Petugas Satu')
  await shiftSelect.click()
  await page.getByRole('option', { name: '12', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[aria-label="Shift jam Petugas Satu"]')?.textContent?.trim().startsWith('12'))
  empA = await readKhkCells('emp-a')
  assert.equal(empA[14], '276', 'jam absensi mengikuti shift 12 jam')
  await shiftSelect.click()
  await page.getByRole('option', { name: '8', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[aria-label="Shift jam Petugas Satu"]')?.textContent?.trim().startsWith('8'))
  const settingsCalls = await page.evaluate(() => window.__khCalls.filter((call) => call.name === 'setKehadiranStdDays' || call.name === 'setKehadiranShiftHours').length)
  assert.ok(settingsCalls >= 4)

  // 8. Pencarian dan ekspor Excel.
  await page.getByRole('tab', { name: 'Absensi' }).click()
  await page.getByLabel('Cari petugas').fill('Petugas Dua')
  await page.waitForTimeout(100)
  assert.equal(await page.locator('.kh-attendance-table tbody tr').count(), 1)
  assert.match(await page.locator('.kh-attendance-table .kh-name').innerText(), /Petugas Dua/)
  await page.getByLabel('Cari petugas').fill('')
  await page.waitForTimeout(100)
  assert.equal(await page.locator('.kh-attendance-table tbody tr').count(), 2)

  const downloadExport = async (expectedSheet) => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Ekspor Excel/ }).click(),
    ])
    const filename = download.suggestedFilename()
    const filePath = path.join(tempDir, filename)
    await download.saveAs(filePath)
    assert.ok(fs.statSync(filePath).size > 5000)
    const workbook = XLSX.readFile(filePath)
    assert.deepEqual(workbook.SheetNames, [expectedSheet])
    return { filename, csv: XLSX.utils.sheet_to_csv(workbook.Sheets[expectedSheet]) }
  }
  const absensiExport = await downloadExport('11. ABSENSI')
  assert.match(absensiExport.filename, /^Absensi-Piket-NOVEMBER-2026\.xlsx$/)
  assert.match(absensiExport.csv, /ABSENSI PIKET OPERATOR BASE STATION UP3 SINGKAWANG/)
  assert.match(absensiExport.csv, /PENGGANTI HARI SAMA/)
  assert.match(absensiExport.csv, /Petugas Satu/)
  await page.getByRole('tab', { name: 'KHK' }).click()
  const khkExport = await downloadExport('11. FORM KHK')
  assert.match(khkExport.filename, /^Form-KHK-NOVEMBER-2026\.xlsx$/)
  assert.match(khkExport.csv, /KELEBIHAN HARI KERJA UP3 SINGKAWANG/)
  assert.match(khkExport.csv, /Petugas Satu/)
  await page.getByRole('tab', { name: 'Jadwal' }).click()
  const jadwalExport = await downloadExport('JADWAL PIKET')
  assert.match(jadwalExport.filename, /^Jadwal-Piket-NOVEMBER-2026\.xlsx$/)
  assert.match(jadwalExport.csv, /JADWAL PIKET OPERATOR BASE STATION UP3 SINGKAWANG/)
  assert.match(jadwalExport.csv, /LOKASI PENEMPATAN/)

  // 9. Admin ULP: hanya unit sendiri, terbitkan jadwal lalu isi absensi.
  await mount({ accessRole: 'admin-ulp', ownUnitId: 'ulp-4', defaultTab: 'absensi' }, { reset: true })
  assert.equal(await page.locator('.kh-attendance-table').count(), 1)
  assert.match(await page.locator('.kh-attendance-table .kh-title-row').innerText(), /ULP BENGKAYANG/i)
  assert.equal((await page.locator('.kh-attendance-table .kh-work-location').innerText()).trim(), 'KJ LEDO')
  assert.equal(await page.getByLabel('Pilih kelompok').isDisabled(), true)
  assert.equal((await page.getByLabel('Pilih kelompok').innerText()).trim(), 'ULP Bengkayang')
  assert.match(await page.getByText('Jadwal belum terbit').innerText(), /Jadwal belum terbit/)
  assert.equal(await page.locator('td[data-row="emp-c"][data-kind="attendance"][role="button"]').count(), 0)
  await cellLocator('emp-c', 'attendance', 1).click()
  await page.waitForTimeout(60)
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.getByRole('tab', { name: 'Jadwal' }).click()
  await page.locator('.kh-plan-table').waitFor()
  await page.getByRole('button', { name: 'Ubah lokasi penempatan Petugas Tiga' }).click()
  const locationDialog = page.getByRole('dialog', { name: 'Pilih lokasi penempatan Petugas Tiga' })
  await locationDialog.waitFor()
  await locationDialog.getByLabel('Cari lokasi penempatan').fill('Cempaka')
  assert.equal(await locationDialog.getByRole('option').count(), 1)
  await locationDialog.getByRole('option', { name: /KJ CEMPAKA PUTIH/ }).click()
  await page.waitForFunction(() => document.querySelector('.kh-plan-table .kh-work-location')?.innerText.includes('KJ CEMPAKA PUTIH'))
  assert.match(await page.locator('.kh-plan-table .kh-work-location').innerText(), /Jadwal/)
  const locationCall = await page.evaluate(() => window.__khCalls.find((call) => call.name === 'setKehadiranScheduleLocation'))
  assert.equal(locationCall.payload.locationId, 'loc-cempaka')
  assert.equal(locationCall.payload.expectedRevision, 0)
  await cellLocator('emp-c', 'plan', 1).click()
  await page.getByRole('button', { name: 'Pilih P', exact: true }).click()
  await waitCellText('emp-c', 'plan', 1, 'P')
  await page.getByRole('button', { name: 'Terbitkan Jadwal', exact: true }).click()
  await page.getByText('Jadwal terbit', { exact: true }).waitFor()
  await page.getByRole('tab', { name: 'Absensi' }).click()
  await page.locator('.kh-attendance-table').waitFor()
  assert.equal((await cellLocator('emp-c', 'attendance', 1).innerText()).trim(), 'P')
  await cellLocator('emp-c', 'attendance', 1).click()
  await page.getByRole('button', { name: 'Pilih Sakit', exact: true }).click()
  await waitCellText('emp-c', 'attendance', 1, 'Sakit')
  await page.getByRole('tab', { name: 'KHK' }).click()
  const empC = await readKhkCells('emp-c')
  assert.equal(empC[19], '1', 'Sakit tercatat')
  assert.equal(empC[26], '—')

  // 10. Admin UP3: kelola UP3 & Operator BS, ULP lain hanya lihat.
  await mount({ accessRole: 'admin-up3', defaultTab: 'absensi' }, { reset: true })
  assert.equal(await page.locator('.kh-attendance-table').count(), 3)
  await page.getByLabel('Pilih kelompok').click()
  const up3Options = await page.getByRole('listbox', { name: 'Pilih kelompok pilihan' }).getByRole('option').allInnerTexts()
  assert.equal(up3Options.length, 4)
  assert.ok(up3Options.includes('ULP Bengkayang (lihat saja)'))
  assert.ok(up3Options.includes('ULP Pemangkat (lihat saja)'))
  await page.getByRole('option', { name: 'ULP Bengkayang (lihat saja)', exact: true }).click()
  await page.waitForTimeout(80)
  await cellLocator('emp-c', 'attendance', 2).click()
  await page.waitForTimeout(60)
  assert.equal(await page.getByRole('dialog').count(), 0, 'Admin UP3 tidak dapat mengubah ULP')
  assert.equal(await page.locator('td[data-kind="attendance"][role="button"]').count(), 0)
  await chooseDropdown('Pilih kelompok', 'Operator Base Station')
  await page.waitForTimeout(80)
  await cellLocator('emp-a', 'attendance', 1).click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'KHK' }).click()
  await chooseDropdown('Pilih kelompok', 'Semua kelompok (3)')
  await page.waitForTimeout(100)
  assert.equal(await page.locator('.kh-khk-table tbody tr').count(), 4)
  await assertFullTable('KHK')

  // 11. Mode pratinjau hanya lihat.
  await mount({ accessRole: 'super', previewActive: true, defaultTab: 'absensi' }, { reset: true })
  assert.equal(await page.getByText('Mode pratinjau · hanya lihat').count(), 1)
  assert.equal(await page.locator('td[data-kind="attendance"][role="button"]').count(), 0)
  assert.equal(await page.getByRole('button', { name: /Terbitkan Jadwal/ }).count(), 0)
  assert.equal(await page.getByRole('button', { name: /Finalkan Absensi/ }).count(), 0)
  await chooseDropdown('Pilih kelompok', 'Operator Base Station')
  await page.waitForTimeout(80)
  await cellLocator('emp-a', 'attendance', 1).click()
  await page.waitForTimeout(60)
  assert.equal(await page.getByRole('dialog').count(), 0)

  // 12. Tampilan layar kecil: tabel penuh ke bawah, hanya horizontal scroll, editor dalam layar.
  await page.setViewportSize({ width: 390, height: 844 })
  await mount({ accessRole: 'super', defaultTab: 'absensi' }, { reset: true })
  const mobileLayout = await page.evaluate(() => {
    const scroller = document.querySelector('.kh-sheet-scroll')
    return {
      bodyOverflow: document.documentElement.scrollWidth - window.innerWidth,
      sheetScrollable: scroller.scrollWidth > scroller.clientWidth,
      stickyPosition: getComputedStyle(document.querySelector('.kh-attendance-table tbody td.kh-stick')).position,
    }
  })
  assert.ok(mobileLayout.bodyOverflow <= 1, `halaman tidak melebar horizontal (${mobileLayout.bodyOverflow}px)`)
  assert.equal(mobileLayout.sheetScrollable, true)
  assert.equal(mobileLayout.stickyPosition, 'static')
  await assertFullTable('Absensi mobile')
  await chooseDropdown('Pilih kelompok', 'Operator Base Station')
  const mobileCell = cellLocator('emp-a', 'attendance', 1)
  await mobileCell.scrollIntoViewIfNeeded()
  await mobileCell.click()
  await page.getByRole('dialog').waitFor()
  const editorBox = await page.getByRole('dialog').boundingBox()
  assert.ok(editorBox && editorBox.x >= 0 && editorBox.y >= 0)
  assert.ok(editorBox.x + editorBox.width <= 391, 'editor tidak terpotong kanan')
  await page.keyboard.press('Escape')

  assert.deepEqual(errors, [], `tidak ada error halaman: ${errors.join(' | ')}`)
  console.log('Kehadiran browser: database flow, Excel view, publish, finalize/reopen, KHK settings, access scope, export, and mobile passed.')
} finally {
  if (browser) await browser.close()
  await server.close()
  fs.rmSync(tempDir, { recursive: true, force: true })
}
