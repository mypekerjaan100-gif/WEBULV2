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
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=', 'base64')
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
      id: 'issue-base', asset_id: 'asset-1', ulp_id: 'ulp-1', slot_id: 'slot-1', vehicle_label: 'Roda 2',
      plate_display: 'KB 1234', equipment_name: 'Teropong', status: 'OPEN', revision: 3,
      opened_at: '2026-12-16T01:00:00Z', opened_by_name: 'Petugas K3',
      note: 'Lensa retak setelah inspeksi.', damage_photo_paths: ['damage.jpg'],
    }
    const issueArea = {
      ...issueBase,
      id: 'issue-area',
      damage_verified_at: '2026-12-16T01:10:00Z', damage_verified_by_name: 'Koordinator ULP',
      damage_verification_note: 'Alat terbukti rusak.',
      workflow_route: 'AREA', routed_to_area_at: '2026-12-16T01:15:00Z',
      routed_to_area_by_name: 'Koordinator ULP', routing_note: 'Membutuhkan bantuan Area.',
      area_approved_at: '2026-12-16T01:20:00Z', area_approved_by_name: 'Koordinator Area',
      area_approval_note: 'Penggantian disetujui.',
    }
    const issueUnverified = {
      ...issueBase,
      id: 'issue-unverified', ulp_id: 'ulp-2', slot_id: 'slot-2', equipment_name: 'HT', revision: 1,
      note: 'Antena rusak.', damage_photo_paths: ['damage2.jpg'],
      workflow_route: null, damage_verified_at: null, damage_verified_by_name: null,
      damage_verification_note: null, routed_to_area_at: null, routed_to_area_by_name: null,
      routing_note: null, area_approved_at: null, area_approved_by_name: null, area_approval_note: null,
    }
    const issueChoice = {
      ...issueBase,
      id: 'issue-choice', ulp_id: 'ulp-2', slot_id: 'slot-3', equipment_name: 'Meter', revision: 4,
      damage_verified_at: '2026-12-16T01:10:00Z', damage_verified_by_name: 'Koordinator ULP Dua',
      damage_verification_note: 'Rusak dan perlu diganti.',
      workflow_route: null, routed_to_area_at: null, area_approved_at: null,
    }
    const issueForward = {
      ...issueBase,
      id: 'issue-forward', ulp_id: 'ulp-2', slot_id: 'slot-4', equipment_name: 'GPS', revision: 5,
      damage_verified_at: '2026-12-16T01:12:00Z', damage_verified_by_name: 'Koordinator ULP Dua',
      damage_verification_note: 'Membutuhkan pengganti dari Area.',
      workflow_route: null, routed_to_area_at: null, area_approved_at: null,
    }
    window.fixtureIssues = [issueArea, issueUnverified, issueChoice, issueForward]
    const { default: Coordinator } = await import('/src/components/sla/CoordinatorToolIssues.jsx')
    const { default: Matrix } = await import('/src/components/sla/UlpToolInspectionMatrix.jsx')
    const root = (dom.createRoot ?? dom.default.createRoot)(document.getElementById('root'))
    window.workflowRoot = root
    window.renderCoordinator = (props = {}) => root.render(React.createElement(Coordinator, {
      contractId: 'contract', up3Id: 'up3', ulpId: props.ulpId ?? '', vehicleId: props.vehicleId ?? null,
      units: [
        { uuid: 'ulp-1', displayName: 'ULP Satu' }, { uuid: 'ulp-2', displayName: 'ULP Dua' },
      ], mode: props.mode ?? 'area',
    }))
    const matrixIssueBase = {
      ...issueBase,
      revision: 8,
      damage_verified_at: '2026-12-16T01:10:00Z', damage_verified_by_name: 'Koordinator ULP',
      damage_verification_note: 'Alat terbukti rusak.',
    }
    window.renderMatrix = (overrides) => {
      const openIssue = { ...matrixIssueBase, ...overrides }
      root.render(React.createElement(Matrix, {
        key: openIssue.id,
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
          open_issue: openIssue,
        }],
        history: [], canViewToolIssues: true, canViewIssueCounts: true,
        canInspect: false, canResolveIssue: true, inspectionStatus: 'ready',
        vehicleLabel: 'KB 1234', contractUuid: 'contract', up3Uuid: 'up3', ulpId: 'ulp-1',
      }))
    }
    window.renderCoordinator({ mode: 'area' })
  })

  const coordinator = page.locator('#root')
  await coordinator.getByText('1 laporan kerusakan terbuka').waitFor()
  assert.equal(await coordinator.locator('.tool-issue-card').count(), 1, 'Koordinator Area hanya melihat laporan berjalur Area')
  let areaCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'Teropong' })
  assert.match(await areaCard.innerText(), /Penggantian disetujui · menunggu penyerahan alat oleh Koordinator Area/)
  assert.match(await areaCard.innerText(), /Kerusakan dilaporkan K3/)
  assert.match(await areaCard.innerText(), /Alat terbukti rusak/)
  assert.match(await areaCard.innerText(), /Membutuhkan bantuan Area/)
  assert.match(await areaCard.innerText(), /Koordinator Area/)
  assert.equal(await areaCard.getByRole('button', { name: 'Catat Penyerahan ke ULP', exact: true }).count(), 1)
  assert.equal(await areaCard.getByRole('button', { name: 'Verifikasi Kerusakan', exact: true }).count(), 0)
  assert.doesNotMatch(await coordinator.innerText(), /ULP Dua|\bHT\b|\bMeter\b|\bGPS\b/, 'Area tidak boleh melihat laporan yang belum diteruskan')
  await page.evaluate(() => window.renderCoordinator({ mode: 'area', ulpId: 'ulp-2' }))
  await coordinator.getByText('0 laporan kerusakan terbuka').waitFor()
  assert.equal(await coordinator.locator('.tool-issue-card').count(), 0, 'Area tidak melihat laporan ULP Dua sebelum diteruskan')
  await page.evaluate(() => window.renderCoordinator({ mode: 'area', vehicleId: 'slot-3' }))
  await page.waitForFunction(() => !document.querySelector('.tool-issues'))
  assert.equal(await coordinator.locator('.tool-issues').count(), 0, 'Detail kendaraan Area menyembunyikan laporan yang belum diteruskan')

  await page.evaluate(() => window.renderCoordinator({ mode: 'ulp', ulpId: 'ulp-1' }))
  await coordinator.getByText('1 laporan kerusakan terbuka').waitFor()
  assert.equal(await coordinator.locator('.tool-issue-card').count(), 1, 'ULP terpilih hanya menampilkan laporannya sendiri')
  assert.match(await coordinator.innerText(), /Teropong/)
  assert.doesNotMatch(await coordinator.innerText(), /ULP Dua|\bHT\b|\bMeter\b|\bGPS\b/)
  assert.equal(await coordinator.getByRole('button', { name: 'Catat Penyerahan ke ULP', exact: true }).count(), 0, 'ULP menunggu Area setelah laporan diteruskan')

  await page.evaluate(() => window.renderCoordinator({ mode: 'ulp', ulpId: 'ulp-2' }))
  await coordinator.getByText('3 laporan kerusakan terbuka').waitFor()
  let unverifiedCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'HT' })
  assert.match(await unverifiedCard.innerText(), /Menunggu verifikasi kerusakan oleh Koordinator ULP/)
  assert.equal(await unverifiedCard.getByRole('button', { name: 'Verifikasi Kerusakan', exact: true }).count(), 1, 'Koordinator ULP tetap melihat laporan sendiri untuk diverifikasi')
  assert.equal(await unverifiedCard.getByRole('button', { name: 'Selesaikan di ULP', exact: true }).count(), 0)

  const choiceCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'Meter' })
  const forwardCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'GPS' })
  assert.match(await choiceCard.innerText(), /Terverifikasi · pilih selesai di ULP atau teruskan ke Area/)
  assert.match(await forwardCard.innerText(), /Terverifikasi · pilih selesai di ULP atau teruskan ke Area/)
  assert.equal(await choiceCard.getByRole('button', { name: 'Selesaikan di ULP', exact: true }).count(), 1)
  assert.equal(await choiceCard.getByRole('button', { name: 'Teruskan ke Area', exact: true }).count(), 1)
  assert.equal(await forwardCard.getByRole('button', { name: 'Selesaikan di ULP', exact: true }).count(), 1)
  assert.equal(await forwardCard.getByRole('button', { name: 'Teruskan ke Area', exact: true }).count(), 1)

  // Verifikasi kerusakan tidak otomatis memilih jalur.
  await unverifiedCard.getByRole('button', { name: 'Verifikasi Kerusakan', exact: true }).click()
  let modal = page.getByRole('dialog')
  await modal.getByRole('heading', { name: 'Verifikasi Kerusakan' }).waitFor()
  assert.match(await modal.innerText(), /pilih apakah penggantian diselesaikan di ULP atau diteruskan ke Koordinator Area/)
  const verifySubmit = modal.getByRole('button', { name: 'Simpan Verifikasi', exact: true })
  assert.equal(await verifySubmit.isDisabled(), true, 'Catatan verifikasi wajib diisi')
  await modal.locator('textarea').fill('Alat terbukti rusak.')
  await modal.locator('input[type=datetime-local]').fill('2026-12-16T10:00')
  assert.equal(await verifySubmit.isDisabled(), false)
  await verifySubmit.click()
  await page.waitForFunction(() => window.advanced?.action === 'VERIFY_DAMAGE')
  let advanced = await page.evaluate(() => window.advanced)
  assert.equal(advanced.issueId, 'issue-unverified')
  assert.equal(advanced.note, 'Alat terbukti rusak.')
  assert.deepEqual(advanced.photoPaths, [])
  assert.equal(advanced.expectedRevision, 1)
  await modal.waitFor({ state: 'detached' })

  // Cabang ULP: selesaikan di ULP wajib catatan dan foto.
  await choiceCard.getByRole('button', { name: 'Selesaikan di ULP', exact: true }).click()
  modal = page.getByRole('dialog')
  await modal.getByRole('heading', { name: 'Selesaikan Penggantian di ULP' }).waitFor()
  assert.match(await modal.innerText(), /K3 harus mengonfirmasi penerimaan akhir/)
  const completeSubmit = modal.getByRole('button', { name: 'Simpan Penyelesaian ULP', exact: true })
  assert.equal(await completeSubmit.isDisabled(), true, 'Catatan dan foto wajib sebelum penyelesaian ULP disimpan')
  await modal.locator('textarea').fill('Pengganti diserahkan kepada K3.')
  await modal.locator('input[type=datetime-local]').fill('2026-12-16T10:00')
  assert.equal(await completeSubmit.isDisabled(), true, 'Foto bukti wajib diunggah pada penyelesaian ULP')
  await modal.locator('input[type=file]').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: png })
  assert.equal(await completeSubmit.isDisabled(), false)
  await completeSubmit.click()
  await page.waitForFunction(() => window.advanced?.action === 'ULP_COMPLETE')
  advanced = await page.evaluate(() => window.advanced)
  assert.equal(advanced.issueId, 'issue-choice')
  assert.equal(advanced.note, 'Pengganti diserahkan kepada K3.')
  assert.deepEqual(advanced.photoPaths, ['fixture.jpg'])
  assert.equal(advanced.expectedRevision, 4)
  await modal.waitFor({ state: 'detached' })

  // Cabang Area: teruskan ke Area hanya wajib catatan.
  await forwardCard.getByRole('button', { name: 'Teruskan ke Area', exact: true }).click()
  modal = page.getByRole('dialog')
  await modal.getByRole('heading', { name: 'Teruskan ke Koordinator Area' }).waitFor()
  assert.match(await modal.innerText(), /laporan akan tampil pada antrean Koordinator Area/)
  const forwardSubmit = modal.getByRole('button', { name: 'Teruskan ke Area', exact: true })
  assert.equal(await forwardSubmit.isDisabled(), true, 'Catatan penerusan wajib diisi')
  await modal.locator('textarea').fill('Membutuhkan bantuan Koordinator Area.')
  await modal.locator('input[type=datetime-local]').fill('2026-12-16T10:00')
  assert.equal(await forwardSubmit.isDisabled(), false)
  assert.equal(await modal.locator('input[type=file]').count(), 0, 'Penerusan ke Area tidak meminta foto bukti')
  await forwardSubmit.click()
  await page.waitForFunction(() => window.advanced?.action === 'FORWARD_AREA')
  advanced = await page.evaluate(() => window.advanced)
  assert.equal(advanced.issueId, 'issue-forward')
  assert.equal(advanced.note, 'Membutuhkan bantuan Koordinator Area.')
  assert.deepEqual(advanced.photoPaths, [])
  assert.equal(advanced.expectedRevision, 5)
  await modal.waitFor({ state: 'detached' })

  // Area hanya bertindak setelah laporan diteruskan.
  await page.evaluate(() => window.renderCoordinator({ mode: 'area' }))
  await coordinator.getByText('1 laporan kerusakan terbuka').waitFor()
  areaCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'Teropong' })
  await areaCard.getByRole('button', { name: 'Catat Penyerahan ke ULP', exact: true }).click()
  modal = page.getByRole('dialog')
  await modal.getByRole('heading', { name: 'Catat Penyerahan kepada Koordinator ULP' }).waitFor()
  assert.match(await modal.innerText(), /Catat setelah alat pengganti benar-benar diserahkan kepada Koordinator ULP/)
  const handoverSubmit = modal.getByRole('button', { name: 'Simpan Penyerahan', exact: true })
  assert.equal(await handoverSubmit.isDisabled(), true, 'Catatan dan foto wajib sebelum penyerahan disimpan')
  await modal.locator('textarea').fill('Diserahkan kepada Koordinator ULP Satu.')
  await modal.locator('input[type=datetime-local]').fill('2026-12-16T10:00')
  await modal.locator('input[type=file]').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: png })
  assert.equal(await handoverSubmit.isDisabled(), false)
  await handoverSubmit.click()
  await page.waitForFunction(() => window.advanced?.action === 'AREA_HANDOVER')
  advanced = await page.evaluate(() => window.advanced)
  assert.equal(advanced.issueId, 'issue-area')
  assert.equal(advanced.note, 'Diserahkan kepada Koordinator ULP Satu.')
  assert.deepEqual(advanced.photoPaths, ['fixture.jpg'])
  assert.equal(advanced.expectedRevision, 3)
  await modal.waitFor({ state: 'detached' })

  // K3 mengonfirmasi jalur ULP yang selesai di ULP.
  await page.evaluate(() => window.renderMatrix({
    id: 'issue-ulp', workflow_route: 'ULP',
    ulp_local_completed_at: '2026-12-16T01:45:00Z', ulp_local_completed_by_name: 'Koordinator ULP',
    ulp_local_completion_note: 'Pengganti diserahkan langsung kepada K3.',
    ulp_local_photo_paths: ['local.jpg'],
  }))
  await page.getByRole('button', { name: 'Lihat rincian', exact: true }).click()
  let detailDialog = page.getByRole('dialog')
  await detailDialog.getByRole('heading', { name: /Rincian Peralatan/ }).waitFor()
  assert.match(await detailDialog.innerText(), /Penggantian selesai di ULP · menunggu konfirmasi K3/)
  await detailDialog.getByRole('tab', { name: /Umur & Bukti/ }).click()
  await detailDialog.getByText('Pengganti diserahkan langsung kepada K3.', { exact: true }).waitFor()
  await detailDialog.getByRole('tab', { name: /Unit & Inspeksi/ }).click()
  const confirmUlp = detailDialog.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true }).first()
  assert.equal(await confirmUlp.isDisabled(), false, 'K3 dapat mengonfirmasi jalur ULP yang sudah selesai')
  await confirmUlp.click()
  let resolveDialog = page.getByRole('dialog')
  await resolveDialog.getByRole('heading', { name: /Konfirmasi Penerimaan Alat Pengganti/ }).waitFor()
  assert.match(await resolveDialog.innerText(), /setelah Anda menerima alat pengganti dari Koordinator ULP/)
  assert.match(await resolveDialog.innerText(), /Riwayat tahap sebelumnya/)
  await resolveDialog.locator('input[placeholder*="kondisi alat pengganti"]').fill('Diterima lengkap dari ULP.')
  await resolveDialog.locator('input[type=file]').setInputFiles({ name: 'terima.png', mimeType: 'image/png', buffer: png })
  await resolveDialog.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true }).click()
  await page.waitForFunction(() => Boolean(window.resolved))
  let resolved = await page.evaluate(() => window.resolved)
  assert.equal(resolved.issueId, 'issue-ulp')
  assert.equal(resolved.note, 'Diterima lengkap dari ULP.')
  assert.deepEqual(resolved.photoPaths, ['fixture.jpg'])
  assert.equal(resolved.expectedRevision, 8)
  await resolveDialog.waitFor({ state: 'detached' })

  // K3 juga mengonfirmasi jalur Area setelah penyerahan ULP ke K3.
  await page.evaluate(() => {
    window.resolved = null
    window.renderMatrix({
      id: 'issue-area-k3', workflow_route: 'AREA',
      routed_to_area_at: '2026-12-16T01:15:00Z', routed_to_area_by_name: 'Koordinator ULP',
      routing_note: 'Membutuhkan bantuan Area.',
      area_approved_at: '2026-12-16T01:20:00Z', area_approved_by_name: 'Koordinator Area',
      area_approval_note: 'Disetujui.',
      area_handed_over_at: '2026-12-16T01:30:00Z', area_handed_over_by_name: 'Koordinator Area',
      area_handover_note: 'Diserahkan ke ULP.', area_handover_photo_paths: ['area.jpg'],
      ulp_received_at: '2026-12-16T01:40:00Z', ulp_received_by_name: 'Koordinator ULP',
      ulp_receipt_note: 'Diterima ULP.', ulp_handed_over_at: '2026-12-16T01:50:00Z',
      ulp_handed_over_by_name: 'Koordinator ULP', ulp_handover_note: 'Diserahkan ke K3.',
      ulp_handover_photo_paths: ['handover.jpg'], revision: 9,
    })
  })
  await page.getByRole('button', { name: 'Lihat rincian', exact: true }).click()
  detailDialog = page.getByRole('dialog')
  await detailDialog.getByRole('heading', { name: /Rincian Peralatan/ }).waitFor()
  assert.match(await detailDialog.innerText(), /Menunggu konfirmasi penerimaan akhir oleh K3/)
  const confirmArea = detailDialog.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true }).first()
  assert.equal(await confirmArea.isDisabled(), false, 'K3 dapat mengonfirmasi jalur Area setelah penyerahan ULP')
  await confirmArea.click()
  resolveDialog = page.getByRole('dialog')
  await resolveDialog.getByRole('heading', { name: /Konfirmasi Penerimaan Alat Pengganti/ }).waitFor()
  await resolveDialog.locator('input[placeholder*="kondisi alat pengganti"]').fill('Diterima lengkap dari Area via ULP.')
  await resolveDialog.locator('input[type=file]').setInputFiles({ name: 'terima.png', mimeType: 'image/png', buffer: png })
  await resolveDialog.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true }).click()
  await page.waitForFunction(() => Boolean(window.resolved))
  resolved = await page.evaluate(() => window.resolved)
  assert.equal(resolved.issueId, 'issue-area-k3')
  assert.equal(resolved.note, 'Diterima lengkap dari Area via ULP.')
  assert.deepEqual(resolved.photoPaths, ['fixture.jpg'])
  assert.equal(resolved.expectedRevision, 9)

  assert.deepEqual(errors, [])
  console.log('Tool issue workflow browser checks passed: Area routing filter, ULP branch choice, required notes/photos, and K3 confirmation for both routes.')
} catch (error) {
  console.error(error.message, errors, (await page?.locator('body').innerText())?.slice(0, 2500))
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
