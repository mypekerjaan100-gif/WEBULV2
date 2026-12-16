import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
  plugins: [{
    name: 'tool-overview-back-test',
    configureServer(vite) {
      vite.middlewares.use('/tool-overview-back-test', (_req, res) => {
        res.setHeader('Content-Type', 'text/html')
        res.end('<!doctype html><main id="root"></main>')
      })
    },
  }],
})
let browser
let page
const errors = []
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  })
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/src/data/ulpConditionRepository.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      export const getUlpConditionReport=async({ month })=>window.fixtureReport(month);
      export const listUlpConditionOverview=async()=>window.fixtureOverview();
      export const correctPrescribedVehiclePlate=async()=>{};
      export const saveUlpVehicleCondition=async()=>({});
      export const setPrescribedVehiclePlate=async()=>({});
    `,
  }))
  await page.route('**/src/data/toolEvidence.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export const prepareToolEvidence=async(file)=>file; export const prepareVehicleEvidence=async(file)=>file;',
  }))
  await page.route('**/src/data/toolInspectionRepository.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      export const getToolInspectionBundle=async()=>({
        vehicles:[{
          id:'vehicle-1', label:'Roda 2', plate_display:'KB 1234', template_name:'Roda 2', template_version:'1',
          assets:[{ id:'asset-1', equipment_id:'eq-1', equipment_name:'Teropong', asset_sequence:1,
            period_coverage:{ present:true, inspected_in_period:false, handed_over_in_period:false } }],
        }],
        history:[], openIssues:[],
      });
      export const listOpenToolIssues=async()=>[];
      export const advanceToolIssue=async()=>({});
      export const uploadToolEvidence=async()=> 'fixture.jpg';
      export const getToolEvidenceUrl=async()=> '';
      export const resolveToolIssue=async()=>({});
      export const submitToolInspection=async()=>({});
      export const listVehicleLastInspections=async()=>[];
      export const listVehicleRangeInspections=async({ rangeStart })=>{ window.vehicleRangeRequests.push(rangeStart); return []; };
      export const getInspectionRangeOverview=async({ rangeStart })=>{ window.rangeRequests.push(rangeStart); return window.fixtureRangeOverview(rangeStart); };
      export const getInspectionRangeUlp=async({ rangeStart })=>{
        window.ulpRangeRequests.push(rangeStart);
        const done = rangeStart.endsWith('-01');
        return {
          ulp_id:'ulp-1', tool_total:1, tool_inspected:done?1:0, tool_uninspected:done?0:1,
          vehicle_total:1, vehicle_inspected:done, vehicle_uninspected:done?0:1,
          vehicles:[{ vehicle_id:'vehicle-1', tool_total:1, tool_inspected:done?1:0, tool_uninspected:done?0:1, vehicle_inspected:done }],
        };
      };
      export const submitVehicleInspection=async()=>({});
      export const uploadVehicleInspectionPhoto=async()=> 'vehicle.jpg';
      export const getVehicleInspectionPhotoUrl=async()=> '';
    `,
  }))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tool-overview-back-test`)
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
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Pontianak', year: 'numeric', month: '2-digit',
    }).formatToParts(new Date()).map((part) => [part.type, part.value]))
    const thisMonth = `${parts.year}-${parts.month}`
    window.fixtureOverview = () => [{
      ulp_id: 'ulp-1', vehicle_count: 1, missing_plates: 0, filled_count: 2, items_count: 2, report_status: 'compliant',
      inspection_total: 10, inspection_inspected: 4, inspection_uninspected: 6,
    }]
    window.rangeRequests = []
    window.ulpRangeRequests = []
    window.vehicleRangeRequests = []
    window.fixtureRangeOverview = (rangeStart) => {
      const first = rangeStart.endsWith('-01')
      const second = rangeStart.endsWith('-08')
      return [{
        ulp_id: 'ulp-1', tool_total: 10,
        tool_inspected: first ? 9 : second ? 5 : 4,
        tool_uninspected: first ? 1 : second ? 5 : 6,
        vehicle_total: 1, vehicle_inspected: first ? 0 : 1, vehicle_uninspected: first ? 1 : 0,
      }]
    }
    window.fixtureReport = () => ({
      report: null,
      vehicles: [{ id: 'vehicle-1', label: 'Roda 2', plate_display: 'KB 1234', vehicle_type_name: 'Roda 2', assignment_name: 'Inspeksi' }],
      history: [],
      items: [
        { key: 'vehicle:vehicle-1:vehicle', vehicle_id: 'vehicle-1', kind: 'vehicle', required_qty: 1, good_qty: 1, bad_qty: 0 },
        { key: 'vehicle-1:eq-1', vehicle_id: 'vehicle-1', equipment_id: 'eq-1', kind: 'equipment', name: 'Teropong', unit: 'unit', required_qty: 1, good_qty: 1, bad_qty: 0, note: '' },
      ],
      inspection_summary: [{ vehicle_id: 'vehicle-1', total: 1, inspected: 0, uninspected: 1, open_issues: 0 }],
    })
    const { default: Report } = await import('/src/components/sla/UlpConditionReport.jsx')
    const root = (dom.createRoot ?? dom.default.createRoot)(document.getElementById('root'))
    root.render(React.createElement(Report, {
      contractUuid: 'contract', up3Uuid: 'up3', ownUlpUuid: null,
      overviewEnabled: true, canPickUlp: true, canManage: true,
      canInspect: false, canResolveIssue: false, canVerifyIssue: false, canViewToolIssues: false,
      initialMonth: thisMonth, units: [{ uuid: 'ulp-1', type: 'ULP', displayName: 'ULP Satu', legacyKey: 'ulp-1' }],
    }))
  })

  const root = page.locator('#root')
  await root.getByRole('button', { name: 'Lihat Laporan', exact: true }).waitFor()
  assert.match(await root.innerText(), /Kelengkapan Rekap/, 'Kolom kelengkapan rekap harus berlabel jelas')
  assert.match(await root.innerText(), /Inspeksi Alat/, 'Kolom inspeksi alat harus tampil di halaman awal')
  assert.doesNotMatch(await root.innerText(), /Nopol Belum Diisi/, 'Kolom nopol belum diisi tidak perlu tampil di ringkasan')
  await root.locator('.uc-inspection-counts').first().waitFor()
  const rangeSelect = root.locator('.uc-range-field select')
  await rangeSelect.waitFor()
  const initialRange = await rangeSelect.inputValue()
  const optionValues = await rangeSelect.locator('option').evaluateAll((options) => options.map((option) => option.value))
  const month = initialRange.slice(0, 7)
  const [year, monthNumber] = month.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const expectedStarts = [1, 8, 15, 22, 29]
    .filter((day) => day <= lastDay)
    .map((day) => `${month}-${String(day).padStart(2, '0')}`)
  assert.deepEqual(optionValues, expectedStarts, 'Opsi harus berupa rentang tanggal tetap di dalam bulan terpilih')
  assert.match(await root.locator('.uc-section-title').innerText(), /Tanggal .* · 1 ULP/)
  assert.doesNotMatch(await root.locator('.uc-range-field').innerText(), /Pekan/i, 'Pemilih tidak boleh lagi berlabel Pekan')
  assert.equal(await page.evaluate(() => window.rangeRequests.at(-1)), initialRange)

  const fixtureCounts = (range) => (range.endsWith('-01') ? [9, 1, 0, 1] : range.endsWith('-08') ? [5, 5, 1, 0] : [4, 6, 1, 0])
  const initialCounts = fixtureCounts(initialRange)
  const counts = root.locator('.uc-inspection-counts')
  assert.match(await counts.nth(0).innerText(), new RegExp(`${initialCounts[0]}\\s*selesai\\s*·\\s*${initialCounts[1]}\\s*belum`), 'Ringkasan inspeksi alat harus ringkas: selesai · belum')
  assert.match(await counts.nth(1).innerText(), new RegExp(`${initialCounts[2]}\\s*selesai\\s*·\\s*${initialCounts[3]}\\s*belum`), 'Ringkasan inspeksi kendaraan harus ringkas: selesai · belum')
  const toolTitle = await counts.nth(0).getAttribute('title')
  assert.match(toolTitle, new RegExp(`${initialCounts[0]} dari 10 unit fisik alat sudah diinspeksi · `), 'Rincian total unit tetap tersedia pada tooltip')
  assert.doesNotMatch(toolTitle, /pekan/i, 'Tooltip tidak boleh menyebut pekan')
  const overviewText = await root.innerText()
  assert.match(overviewText, /Inspeksi Kendaraan/, 'Kolom inspeksi kendaraan harus tampil')
  assert.match(overviewText, /Inspeksi Alat/, 'Kolom inspeksi alat harus tampil')
  assert.equal(await root.getByRole('button', { name: 'Kembali ke Alat & Kendaraan', exact: true }).count(), 0, 'Overview Semua ULP tidak perlu tombol kembali')

  const targetRange = initialRange.endsWith('-01') ? `${month}-08` : `${month}-01`
  const targetLabel = await rangeSelect.locator(`option[value="${targetRange}"]`).innerText()
  await rangeSelect.selectOption(targetRange)
  const targetCounts = fixtureCounts(targetRange)
  await counts.first().filter({ hasText: new RegExp(`${targetCounts[0]}\\s*selesai`) }).waitFor()
  assert.match(await counts.nth(0).innerText(), new RegExp(`${targetCounts[0]}\\s*selesai\\s*·\\s*${targetCounts[1]}\\s*belum`), 'Jumlah alat harus mengikuti rentang tanggal terpilih')
  assert.match(await counts.nth(1).innerText(), new RegExp(`${targetCounts[2]}\\s*selesai\\s*·\\s*${targetCounts[3]}\\s*belum`), 'Jumlah kendaraan harus mengikuti rentang tanggal terpilih')
  assert.ok((await root.locator('.uc-section-title').innerText()).includes(`Tanggal ${targetLabel}`), 'Judul ringkasan harus menyebut rentang tanggal terpilih')
  assert.equal(await page.evaluate(() => window.rangeRequests.at(-1)), targetRange, 'Ringkasan harus dimuat untuk rentang tanggal terpilih')

  await root.getByRole('button', { name: 'Lihat Laporan', exact: true }).click()
  await root.getByRole('button', { name: 'Kembali ke Alat & Kendaraan', exact: true }).waitFor()
  await root.getByText('KB 1234', { exact: true }).waitFor()
  assert.equal(await rangeSelect.inputValue(), targetRange, 'Rentang tanggal terpilih harus terbawa ke laporan ULP')
  assert.equal(await page.evaluate(() => window.ulpRangeRequests.at(-1)), targetRange, 'Ringkasan ULP harus dimuat untuk rentang tanggal terpilih')
  assert.equal(await page.evaluate(() => window.vehicleRangeRequests.at(-1)), targetRange, 'Inspeksi kendaraan harus dimuat untuk rentang tanggal terpilih')
  assert.match(await root.locator('.uc-range-summary').innerText(), new RegExp(`Inspeksi ${targetLabel}`))

  await page.locator('.uc-vehicle-card').click()
  const backToMenu = root.getByRole('button', { name: 'Kembali ke Alat & Kendaraan', exact: true })
  await backToMenu.waitFor()
  assert.equal(await root.getByRole('button', { name: 'Kembali ke daftar kendaraan', exact: true }).count(), 1, 'Tombol kembali ke daftar kendaraan harus tetap ada')
  await backToMenu.click()
  await root.getByRole('button', { name: 'Lihat Laporan', exact: true }).waitFor()
  assert.equal(await root.getByRole('button', { name: 'Kembali ke Alat & Kendaraan', exact: true }).count(), 0, 'Tombol kembali hilang di overview')

  await root.getByRole('button', { name: 'Lihat Laporan', exact: true }).click()
  await page.locator('.uc-vehicle-card').click()
  await root.getByRole('button', { name: 'Kembali ke daftar kendaraan', exact: true }).waitFor()
  await root.locator('label').filter({ hasText: 'Rusak' }).locator('input[type=radio]').check()
  const messages = []
  const dismissed = new Promise((resolve) => {
    page.once('dialog', async (dialog) => {
      messages.push(dialog.message())
      await dialog.dismiss()
      resolve()
    })
  })
  await root.getByRole('button', { name: 'Kembali ke Alat & Kendaraan', exact: true }).click()
  await dismissed
  assert.match(messages[0] || '', /Isian kendaraan belum disimpan/, 'Perubahan belum disimpan harus dikonfirmasi')
  assert.equal(await root.getByRole('button', { name: 'Kembali ke Alat & Kendaraan', exact: true }).count(), 1, 'Batal kembali harus tetap di detail kendaraan')

  const accepted = new Promise((resolve) => {
    page.once('dialog', async (dialog) => {
      await dialog.accept()
      resolve()
    })
  })
  await root.getByRole('button', { name: 'Kembali ke Alat & Kendaraan', exact: true }).click()
  await accepted
  await root.getByRole('button', { name: 'Lihat Laporan', exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Tool overview back navigation browser checks passed.')
} catch (error) {
  console.error(error.message, errors, (await page?.locator('body').innerText())?.slice(0, 2000))
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
