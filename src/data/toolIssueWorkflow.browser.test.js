import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
  plugins: [{
    name: 'tool-workflow-check',
    configureServer(vite) {
      vite.middlewares.use('/tool-workflow-check', (_req, res) => {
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
  page = await browser.newPage({ viewport: { width: 1360, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/src/data/toolEvidence.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export const prepareToolEvidence=async(file)=>file; export const prepareVehicleEvidence=async(file)=>file;',
  }))
  await page.route('**/src/data/toolInspectionRepository.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      export const getToolInspectionBundle=async()=>({vehicles:[],history:[],openIssues:[]});
      export const listOpenToolIssues=async()=>window.fixtureIssues;
      export const advanceToolIssue=async(payload)=>{window.advanced=payload;return {}};
      export const uploadToolEvidence=async()=> 'fixture.jpg';
      export const getToolEvidenceUrl=async()=> '';
      export const resolveToolIssue=async(payload)=>{window.resolved=payload;return {}};
      export const submitToolInspection=async()=>{};
      export const listVehicleLastInspections=async()=>[];
      export const submitVehicleInspection=async()=>{};
      export const uploadVehicleInspectionPhoto=async()=> 'vehicle.jpg';
      export const getVehicleInspectionPhotoUrl=async()=> '';
    `,
  }))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tool-workflow-check`)
  await page.evaluate(async () => {
    const { default: Refresh } = await import('/@react-refresh')
    Refresh.injectIntoGlobalHook(window)
    window.$RefreshReg$ = () => {}
    window.$RefreshSig$ = () => (type) => type
    window.__vite_plugin_react_preamble_installed__ = true
    await import('/src/styles/index.css')
    const r = await import('/node_modules/.vite/deps/react.js')
    const React = r.default ?? r
    window.React = React
    const dom = await import('/node_modules/.vite/deps/react-dom_client.js')
    window.ReactDOM = dom
    const issueBase = {
      id: 'issue-area', asset_id: 'asset-1', ulp_id: 'ulp-1', slot_id: 'slot-1', vehicle_label: 'Roda 2',
      plate_display: 'KB 1234', equipment_name: 'Teropong', status: 'OPEN', revision: 3,
      opened_at: '2026-12-16T01:00:00Z', opened_by_name: 'Petugas K3',
      note: 'Lensa retak setelah inspeksi.', damage_photo_paths: ['damage.jpg'],
      damage_verified_at: '2026-12-16T01:10:00Z', damage_verified_by_name: 'Koordinator ULP',
      damage_verification_note: 'Alat terbukti rusak.',
      area_approved_at: '2026-12-16T01:20:00Z', area_approved_by_name: 'Koordinator Area',
      area_approval_note: 'Penggantian disetujui.',
    }
    window.fixtureIssues = [
      issueBase,
      {
        ...issueBase, id: 'issue-ulp-2', ulp_id: 'ulp-2', slot_id: 'slot-2', equipment_name: 'HT',
        damage_verified_at: null, damage_verified_by_name: null, damage_verification_note: null,
        area_approved_at: null, area_approved_by_name: null, area_approval_note: null,
      },
    ]
    const { default: Coordinator } = await import('/src/components/sla/CoordinatorToolIssues.jsx')
    const { default: Matrix } = await import('/src/components/sla/UlpToolInspectionMatrix.jsx')
    const root = (dom.createRoot ?? dom.default.createRoot)(document.getElementById('root'))
    window.workflowRoot = root
    window.renderCoordinator = (props = {}) => root.render(React.createElement(Coordinator, {
      contractId: 'contract', up3Id: 'up3', ulpId: props.ulpId ?? '', vehicleId: props.vehicleId ?? null,
      units: [
        { uuid: 'ulp-1', displayName: 'ULP Satu' }, { uuid: 'ulp-2', displayName: 'ULP Dua' },
      ], mode: 'area',
    }))
    window.renderMatrix = () => root.render(React.createElement(Matrix, {
      items: [{
        key: 'tool-1', equipment_id: 'eq-1', kind: 'equipment', name: 'Teropong',
        unit: 'unit', required_qty: 1, good_qty: 0, bad_qty: 1, note: '',
      }],
      assets: [{
        id: 'asset-1', equipment_id: 'eq-1', equipment_name: 'Teropong', asset_sequence: 1,
        latest_inspection: {
          condition: 'DAMAGED', inspected_at: '2026-12-16T01:00:00Z',
          inspected_by_name: 'Petugas K3', photo_paths: ['damage.jpg'],
        },
        open_issue: {
          ...issueBase, id: 'issue-1', revision: 7,
          area_handed_over_at: '2026-12-16T01:30:00Z', area_handed_over_by_name: 'Koordinator Area',
          area_handover_note: 'Diserahkan kepada ULP.', area_handover_photo_paths: ['area.jpg'],
          ulp_received_at: '2026-12-16T01:40:00Z', ulp_received_by_name: 'Koordinator ULP',
          ulp_receipt_note: 'Diterima lengkap.',
          ulp_handed_over_at: '2026-12-16T01:50:00Z', ulp_handed_over_by_name: 'Koordinator ULP',
          ulp_handover_note: 'Diserahkan kepada K3.', ulp_handover_photo_paths: ['handover.jpg'],
        },
      }],
      history: [], canViewToolIssues: true, canViewIssueCounts: true,
      canInspect: false, canResolveIssue: true, inspectionStatus: 'ready',
      vehicleLabel: 'KB 1234', contractUuid: 'contract', up3Uuid: 'up3', ulpId: 'ulp-1',
    }))
    window.renderCoordinator()
  })

  const coordinator = page.locator('#root')
  await coordinator.getByText('2 laporan kerusakan terbuka').waitFor()
  assert.equal(await coordinator.locator('.tool-issue-card').count(), 2, 'Koordinator Area harus melihat laporan dari semua ULP pada halaman awal Semua ULP')

  await page.evaluate(() => window.renderCoordinator({ ulpId: 'ulp-1' }))
  await coordinator.getByText('1 laporan kerusakan terbuka').waitFor()
  assert.equal(await coordinator.locator('.tool-issue-card').count(), 1, 'ULP terpilih hanya menampilkan laporannya sendiri')
  assert.match(await coordinator.innerText(), /Teropong/)
  assert.doesNotMatch(await coordinator.innerText(), /ULP Dua|\bHT\b/)

  await page.evaluate(() => window.renderCoordinator({ ulpId: 'ulp-2' }))
  await coordinator.getByText('1 laporan kerusakan terbuka').waitFor()
  assert.equal(await coordinator.locator('.tool-issue-card').filter({ hasText: 'HT' }).count(), 1, 'ULP Dua hanya menampilkan HT')
  assert.doesNotMatch(await coordinator.innerText(), /Teropong/)

  await page.evaluate(() => window.renderCoordinator({ ulpId: 'ulp-1', vehicleId: 'slot-2' }))
  await page.waitForFunction(() => !document.querySelector('.tool-issues'))
  assert.equal(await coordinator.locator('.tool-issues').count(), 0, 'Detail kendaraan tanpa laporan harus menyembunyikan panel')

  await page.evaluate(() => window.renderCoordinator({ vehicleId: 'slot-2' }))
  await coordinator.getByText('1 laporan kerusakan terbuka').waitFor()
  assert.equal(await coordinator.locator('.tool-issue-card').filter({ hasText: 'HT' }).count(), 1, 'Detail kendaraan hanya menampilkan laporan kendaraan tersebut')

  await page.evaluate(() => window.renderCoordinator())
  await coordinator.getByText('2 laporan kerusakan terbuka').waitFor()
  const areaCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'Teropong' })
  assert.match(await areaCard.innerText(), /Penggantian disetujui · menunggu penyerahan alat oleh Koordinator Area/)
  assert.match(await areaCard.innerText(), /Kerusakan dilaporkan K3/)
  assert.match(await areaCard.innerText(), /Alat terbukti rusak/)
  assert.match(await areaCard.innerText(), /Koordinator Area/)

  await areaCard.getByRole('button', { name: 'Catat Penyerahan ke ULP', exact: true }).click()
  const modal = page.getByRole('dialog')
  await modal.getByText('Catat setelah alat pengganti benar-benar diserahkan kepada Koordinator ULP').waitFor()
  const submit = modal.getByRole('button', { name: 'Simpan Penyerahan', exact: true })
  assert.equal(await submit.isDisabled(), true, 'Catatan dan foto wajib sebelum penyerahan disimpan')
  await modal.locator('textarea').fill('Diserahkan kepada Koordinator ULP Satu.')
  await modal.locator('input[type=file]').setInputFiles({
    name: 'bukti.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=', 'base64'),
  })
  assert.equal(await submit.isDisabled(), false)
  await submit.click()
  await page.waitForFunction(() => window.advanced?.action === 'AREA_HANDOVER')
  const advanced = await page.evaluate(() => window.advanced)
  assert.equal(advanced.note, 'Diserahkan kepada Koordinator ULP Satu.')
  assert.deepEqual(advanced.photoPaths, ['fixture.jpg'])
  assert.equal(advanced.expectedRevision, 3)

  await page.evaluate(() => window.renderMatrix())
  await page.getByRole('button', { name: 'Lihat rincian', exact: true }).click()
  await page.getByRole('dialog').waitFor()
  const resolveButton = page.getByRole('dialog').getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true }).first()
  await resolveButton.click()
  const resolveDialog = page.getByRole('dialog')
  await resolveDialog.getByRole('heading', { name: /Konfirmasi Penerimaan Alat Pengganti/ }).waitFor()
  assert.match(await resolveDialog.innerText(), /setelah Anda menerima alat pengganti dari Koordinator ULP/)
  assert.match(await resolveDialog.innerText(), /Riwayat tahap sebelumnya/)
  await resolveDialog.locator('input[placeholder*="kondisi alat pengganti"]').fill('Diterima lengkap dari Koordinator ULP.')
  await resolveDialog.locator('input[type=file]').setInputFiles({
    name: 'terima.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=', 'base64'),
  })
  await resolveDialog.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true }).click()
  await page.waitForFunction(() => Boolean(window.resolved))
  const resolved = await page.evaluate(() => window.resolved)
  assert.equal(resolved.issueId, 'issue-1')
  assert.equal(resolved.note, 'Diterima lengkap dari Koordinator ULP.')
  assert.deepEqual(resolved.photoPaths, ['fixture.jpg'])
  assert.equal(resolved.expectedRevision, 7)
  assert.deepEqual(errors, [])
  console.log('Tool issue workflow browser checks passed: Area UP3 list, required notes/photos, stage help, K3 receipt.')
} catch (error) {
  console.error(error.message, errors, (await page?.locator('body').innerText())?.slice(0, 2500))
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
