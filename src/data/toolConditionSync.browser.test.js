import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
  plugins: [{
    name: 'tool-sync-check',
    configureServer(vite) {
      vite.middlewares.use('/tool-sync-check', (_req, res) => {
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
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/src/data/ulpConditionRepository.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      export const getUlpConditionReport=async(payload)=>window.fixtureReport(payload);
      export const listUlpConditionOverview=async()=>[];
      export const correctPrescribedVehiclePlate=async()=>({});
      export const saveUlpVehicleCondition=async()=>{throw Error('Unexpected manual save')};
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
      export const getToolEvidenceUrl=async(path)=>'https://example.test/'+encodeURIComponent(path);
      export const getInspectionRangeOverview=async()=>[];
      export const getInspectionRangeUlp=async(payload)=>window.fixtureRangeUlp(payload);
      export const listVehicleRangeInspections=async()=>[];
      export const listVehicleLastInspections=async()=>[];
      export const getToolInspectionBundle=async(payload)=>window.fixtureToolBundle(payload);
      export const listOpenToolIssues=async()=>window.fixtureOpenIssues();
      export const advanceToolIssue=async(payload)=>{window.advanced=payload;window.applyAdvance(payload);return {}};
      export const submitToolInspection=async(payload)=>{window.inspected=payload;window.applyInspection(payload);return {issue:{id:'issue'}}};
      export const resolveToolIssue=async(payload)=>{window.resolved=payload;window.applyResolved(payload);return {}};
      export const uploadToolEvidence=async()=>'fixture.png';
      export const submitVehicleInspection=async()=>{};
      export const uploadVehicleInspectionPhoto=async()=>'vehicle.jpg';
      export const getVehicleInspectionPhotoUrl=async()=>'';
    `,
  }))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tool-sync-check`)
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
    const createRoot = dom.createRoot ?? dom.default.createRoot
    const { default: Report } = await import('/src/components/sla/UlpConditionReport.jsx')
    const { default: Coordinator } = await import('/src/components/sla/CoordinatorToolIssues.jsx')

    window.state = {
      inspected: false, inspectedAt: null,
      damaged: false, replaced: false,
      verifiedAt: null, verifyNote: null,
      route: null, localCompletedAt: null, localCompletionNote: null, localPhotos: null,
      resolvedAt: null, resolutionNote: null, resolvedPhotos: null,
      revision: 1,
    }
    window.issueRecord = () => {
      const s = window.state
      const hasVerify = Boolean(s.verifiedAt)
      return {
        id: 'issue', asset_id: 'asset', slot_id: 'vehicle', ulp_id: 'ulp', vehicle_id: 'vehicle',
        equipment_name: 'Teropong', equipment_code: 'TRP',
        vehicle_label: 'Roda 2', plate_display: 'KB 1234',
        opened_at: '2026-10-09T00:00:00Z', opened_by_name: 'Petugas K3',
        note: 'Lensa rusak', damage_photo_paths: ['damage.png'],
        status: s.resolvedAt ? 'RESOLVED' : 'OPEN',
        revision: s.revision,
        workflow_route: s.route,
        damage_verified_at: hasVerify ? s.verifiedAt : null,
        damage_verified_by_name: hasVerify ? 'Koordinator ULP' : null,
        damage_verification_note: hasVerify ? s.verifyNote : null,
        ulp_local_completed_at: s.route === 'ULP' ? s.localCompletedAt : null,
        ulp_local_completed_by_name: s.route === 'ULP' && s.localCompletedAt ? 'Koordinator ULP' : null,
        ulp_local_completion_note: s.route === 'ULP' ? s.localCompletionNote : null,
        ulp_local_photo_paths: s.route === 'ULP' ? (s.localPhotos || []) : [],
        resolved_at: s.resolvedAt,
        resolved_by_name: s.resolvedAt ? 'Widodo' : null,
        resolution_note: s.resolvedAt ? s.resolutionNote : null,
        handover_photo_paths: s.resolvedAt ? (s.resolvedPhotos || []) : [],
      }
    }
    window.applyInspection = (payload) => {
      const s = window.state
      s.inspected = true
      s.inspectedAt = payload.inspectedAt
      s.damaged = true
      s.revision = 1
    }
    window.applyAdvance = (payload) => {
      const s = window.state
      if (payload.expectedRevision !== s.revision) throw new Error('Unexpected revision ' + payload.expectedRevision + ' != ' + s.revision)
      if (payload.action === 'VERIFY_DAMAGE') {
        s.verifiedAt = payload.occurredAt
        s.verifyNote = payload.note
      }
      if (payload.action === 'ULP_COMPLETE') {
        s.route = 'ULP'
        s.localCompletedAt = payload.occurredAt
        s.localCompletionNote = payload.note
        s.localPhotos = payload.photoPaths
      }
      s.revision += 1
    }
    window.applyResolved = (payload) => {
      const s = window.state
      if (payload.expectedRevision !== s.revision) throw new Error('Unexpected revision ' + payload.expectedRevision + ' != ' + s.revision)
      s.resolvedAt = payload.resolvedAt
      s.resolutionNote = payload.note
      s.resolvedPhotos = payload.photoPaths
      s.replaced = true
      s.damaged = false
      s.inspected = false
      s.revision += 1
    }
    window.fixtureReport = (payload) => {
      const month = typeof payload === 'string' ? payload : payload.month
      const s = window.state
      const damagedOpen = s.damaged && !s.replaced
      const inspectedThisMonth = s.replaced || (s.inspected && month === '2026-10')
      return {
        report: null,
        vehicles: [{ id: 'vehicle', label: 'Roda 2', plate_display: 'KB 1234', vehicle_type_name: 'Roda 2', assignment_name: 'Inspeksi' }],
        history: [],
        items: [
          { key: 'vehicle:vehicle', vehicle_id: 'vehicle', id: 'vehicle', kind: 'vehicle', required_qty: 1, good_qty: 1, bad_qty: 0 },
          { key: 'vehicle:tool', vehicle_id: 'vehicle', equipment_id: 'tool', id: 'tool', kind: 'equipment', name: 'Teropong', unit: 'unit', required_qty: 1, good_qty: damagedOpen ? 0 : 1, bad_qty: damagedOpen ? 1 : 0, note: '' },
        ],
        inspection_summary: [{
          vehicle_id: 'vehicle', total: 1,
          inspected: inspectedThisMonth ? 1 : 0,
          uninspected: inspectedThisMonth ? 0 : 1,
          open_issues: damagedOpen ? 1 : 0,
        }],
      }
    }
    window.fixtureRangeUlp = ({ rangeStart }) => {
      const s = window.state
      const inspected = rangeStart.startsWith('2026-10') && s.inspected
      return {
        ulp_id: 'ulp', range_start: rangeStart,
        tool_total: 1, tool_inspected: inspected ? 1 : 0, tool_uninspected: inspected ? 0 : 1,
        vehicle_total: 1, vehicle_inspected: false, vehicle_uninspected: 1,
        vehicles: [{
          vehicle_id: 'vehicle', label: 'Roda 2', plate_display: 'KB 1234',
          tool_total: 1, tool_inspected: inspected ? 1 : 0, tool_uninspected: inspected ? 0 : 1,
          vehicle_inspected: false,
        }],
      }
    }
    window.fixtureToolBundle = ({ month, rangeStart }) => {
      const s = window.state
      const assets = []
      if (!s.replaced) {
        const inspectedHere = s.inspected && month === '2026-10'
        const latestInspection = inspectedHere
          ? { condition: 'DAMAGED', inspected_at: s.inspectedAt, photo_paths: ['fixture.png'], inspected_by_name: 'Koordinator ULP' }
          : null
        assets.push({
          id: 'asset', equipment_id: 'tool', equipment_name: 'Teropong', asset_sequence: 1,
          commissioned_at: null,
          handover: null,
          latest_inspection: latestInspection,
          period_coverage: {
            present: true,
            inspected_in_period: inspectedHere,
            handed_over_in_period: false,
            last_inspection_at: inspectedHere ? s.inspectedAt : null,
            inspection: latestInspection,
          },
          open_issue: s.damaged ? window.issueRecord() : null,
        })
      } else {
        const handoverHere = month === '2026-11' && rangeStart === '2026-11-01'
        const handover = { resolved_at: s.resolvedAt, resolved_by_name: 'Widodo', photo_paths: s.resolvedPhotos || [] }
        assets.push({
          id: 'asset-replacement', equipment_id: 'tool', equipment_name: 'Teropong', asset_sequence: 1,
          commissioned_at: s.resolvedAt,
          handover,
          latest_inspection: null,
          period_coverage: {
            present: true,
            inspected_in_period: false,
            handed_over_in_period: handoverHere,
            last_inspection_at: null,
            last_handover_at: handoverHere ? s.resolvedAt : null,
            handover: handoverHere ? handover : null,
          },
          open_issue: null,
        })
      }
      return {
        vehicles: [{ id: 'vehicle', label: 'Roda 2', plate_display: 'KB 1234', template_name: 'Roda 2', template_version: '1', assets }],
        history: [],
        openIssues: s.damaged && !s.replaced ? [window.issueRecord()] : [],
      }
    }
    window.fixtureOpenIssues = () => {
      const s = window.state
      const rows = []
      if (s.damaged && !s.replaced) rows.push(window.issueRecord())
      rows.push({
        id: 'issue-nov', asset_id: 'asset-ht', slot_id: 'vehicle-4', ulp_id: 'ulp', vehicle_id: 'vehicle-4',
        equipment_name: 'HT', equipment_code: 'HT', vehicle_label: 'Roda 4', plate_display: 'KB 5678',
        opened_at: '2026-11-24T03:29:00Z', opened_by_name: 'Petugas K3',
        note: 'Antena patah.', damage_photo_paths: ['ht.png'],
        status: 'OPEN', revision: 2,
        workflow_route: 'AREA',
        damage_verified_at: '2026-11-25T02:00:00Z', damage_verified_by_name: 'Koordinator ULP',
        damage_verification_note: 'Terbukti rusak.',
        routed_to_area_at: '2026-11-25T03:00:00Z', routed_to_area_by_name: 'Koordinator ULP',
        routing_note: 'Butuh bantuan Koordinator Area.',
      })
      return rows
    }

    const rootEl = document.getElementById('root')
    window.reportRoot = createRoot(rootEl)
    window.reportSeq = 0
    window.renderReport = (month, overrides = {}) => {
      window.reportSeq += 1
      window.reportRoot.render(React.createElement(Report, {
        key: `report-${month}-${window.reportSeq}`,
        contractUuid: 'contract', up3Uuid: 'up3', ownUlpUuid: 'ulp',
        canManage: true, canInspect: true, canResolveIssue: true, canViewToolIssues: true,
        canPickUlp: false, initialMonth: month,
        units: [{ uuid: 'ulp', type: 'ULP', displayName: 'ULP' }],
        ...overrides,
      }))
    }
    window.renderCoordinator = (props = {}) => {
      let host = document.getElementById('coordinator')
      if (!host) {
        host = document.createElement('div')
        host.id = 'coordinator'
        document.body.append(host)
      }
      if (window.coordinatorRoot) window.coordinatorRoot.unmount()
      window.coordinatorRoot = createRoot(host)
      window.coordinatorSeq = (window.coordinatorSeq || 0) + 1
      window.coordinatorRoot.render(React.createElement(Coordinator, {
        key: `coordinator-${window.coordinatorSeq}`,
        contractId: 'contract', up3Id: 'up3', ulpId: props.ulpId ?? 'ulp',
        vehicleId: props.vehicleId ?? null,
        units: [{ uuid: 'ulp', type: 'ULP', displayName: 'ULP' }],
        mode: props.mode ?? 'ulp',
      }))
    }
    window.renderRestrictedReport = () => {
      const host = document.createElement('div')
      host.id = 'restricted'
      document.body.append(host)
      window.restrictedRoot = createRoot(host)
      window.restrictedRoot.render(React.createElement(Report, {
        contractUuid: 'contract', up3Uuid: 'up3', ownUlpUuid: 'ulp',
        canManage: false, canInspect: true, canResolveIssue: false, canViewToolIssues: false,
        canVerifyIssue: false, canPickUlp: false, initialMonth: '2026-11',
        units: [{ uuid: 'ulp', type: 'ULP', displayName: 'ULP' }],
      }))
    }
    window.renderReport('2026-10')
  })

  const root = page.locator('#root')
  await root.locator('.uc-vehicle-card').waitFor()
  assert.match(await root.locator('.uc-range-summary').innerText(), /Inspeksi 1–7 Oktober 2026/)
  assert.match(await root.locator('.uc-range-summary').innerText(), /Alat:\s*0 selesai\s*·\s*1 belum/)
  assert.match(await root.locator('.uc-vehicle-card').innerText(), /Inspeksi 1–7 Oktober 2026: alat 0\/1 · kendaraan belum diinspeksi/)
  assert.match(await root.locator('.uc-vehicle-card').innerText(), /1 alat belum diinspeksi · Kendaraan belum diinspeksi/)

  // Detail acuan tetap tersedia.
  await root.locator('.uc-vehicle-card').click()
  await root.getByRole('heading', { name: 'Peralatan & Inspeksi' }).waitFor()
  await root.getByRole('button', { name: 'Detail acuan', exact: true }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByText('Jenis Kendaraan', { exact: true }).waitFor()
  assert.match(await dialog.innerText(), /Nomor Polisi\s*KB 1234/i, 'Detail acuan harus menampilkan nomor polisi')
  await dialog.getByRole('button', { name: 'Tutup', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })

  let row = page.locator('.tool-matrix-row').filter({ hasText: 'Teropong' })
  await row.waitFor()
  assert.equal(await row.locator('input').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Isi Semua 100%', exact: true }).count(), 0)
  assert.match(await row.innerText(), /0\/1 sudah diinspeksi/)
  assert.match(await row.innerText(), /1 belum diinspeksi/)

  // Inspeksi dengan kondisi Rusak membuka laporan kerusakan dan memperbarui rekap.
  await row.getByRole('button', { name: 'Lihat rincian', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: /Rincian Peralatan · Teropong · KB 1234/ }).waitFor()
  assert.match(await dialog.innerText(), /Belum diinspeksi · 1–7 Oktober 2026/)
  const inspectBtn = dialog.getByRole('button', { name: 'Inspeksi', exact: true })
  assert.equal(await inspectBtn.count(), 1)
  await inspectBtn.click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Isi Inspeksi · Teropong' }).waitFor()
  await dialog.locator('select').selectOption('DAMAGED')
  assert.match(await dialog.innerText(), /Kondisi Rusak membuka laporan kerusakan/)
  await dialog.locator('input[type=datetime-local]').fill('2026-10-05T09:00')
  await dialog.locator('textarea').fill('Lensa rusak')
  await dialog.locator('input[type=file]').setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer: png })
  await dialog.getByRole('button', { name: 'Simpan Inspeksi', exact: true }).click()
  await page.waitForFunction(() => Boolean(window.inspected))
  let payload = await page.evaluate(() => window.inspected)
  assert.equal(payload.assetId, 'asset')
  assert.equal(payload.condition, 'DAMAGED')
  assert.equal(payload.note, 'Lensa rusak')
  assert.deepEqual(payload.photoPaths, ['fixture.png'])
  assert.equal(payload.inspectedAt, new Date('2026-10-05T09:00:00+07:00').toISOString())
  await dialog.waitFor({ state: 'detached' })
  await root.getByText('Kerusakan Teropong dicatat. Laporan menunggu verifikasi Koordinator ULP.', { exact: true }).first().waitFor()
  await row.getByText('Tidak Memenuhi', { exact: true }).waitFor()
  assert.equal(await row.locator('.tool-matrix-qty').nth(0).innerText(), '0')
  assert.equal(await row.locator('.tool-matrix-qty').nth(1).innerText(), '1')
  assert.equal(await row.locator('.tool-percent-value').innerText(), '0%')
  assert.match(await row.innerText(), /1\/1 sudah diinspeksi/)

  // Kembali ke daftar: ringkasan rentang Oktober ikut diperbarui.
  await root.getByRole('button', { name: 'Kembali ke daftar kendaraan', exact: true }).click()
  await root.locator('.uc-range-summary').waitFor()
  await page.waitForFunction(() => document.querySelector('#root .uc-range-summary')?.innerText.includes('Alat: 1 selesai · 0 belum'))
  assert.match(await root.locator('.uc-vehicle-card').innerText(), /Inspeksi 1–7 Oktober 2026: alat 1\/1 · kendaraan belum diinspeksi/)

  // Ganti bulan ke November: inspeksi Oktober tidak dihitung untuk rentang November.
  await page.locator('input[type=month]').fill('2026-11')
  await page.waitForFunction(() => document.querySelector('#root .uc-range-summary')?.innerText.includes('Inspeksi 1–7 November 2026'))
  assert.match(await root.locator('.uc-range-summary').innerText(), /Alat:\s*0 selesai\s*·\s*1 belum/)
  assert.match(await root.locator('.uc-vehicle-card').innerText(), /Inspeksi 1–7 November 2026: alat 0\/1 · kendaraan belum diinspeksi/)
  assert.match(await root.locator('.uc-vehicle-card').innerText(), /1 alat belum diinspeksi · Kendaraan belum diinspeksi/)

  // Laporan belum diverifikasi: K3 belum dapat mengonfirmasi penerimaan.
  await root.locator('.uc-vehicle-card').click()
  row = page.locator('.tool-matrix-row').filter({ hasText: 'Teropong' })
  await row.waitFor()
  await row.getByRole('button', { name: 'Lihat rincian', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: /Rincian Peralatan · Teropong · KB 1234/ }).waitFor()
  assert.match(await dialog.innerText(), /Menunggu verifikasi kerusakan oleh Koordinator ULP/)
  const earlyConfirm = dialog.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true })
  assert.equal(await earlyConfirm.count(), 1)
  assert.equal(await earlyConfirm.isDisabled(), true, 'K3 belum dapat konfirmasi sebelum alur ULP selesai')
  await dialog.getByRole('button', { name: 'Tutup', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })

  // Koordinator ULP: daftar laporan terbuka mencakup laporan bulan sebelumnya.
  await page.evaluate(() => window.renderCoordinator({ mode: 'ulp' }))
  const coordinator = page.locator('#coordinator')
  await coordinator.getByText('2 laporan kerusakan terbuka', { exact: true }).waitFor()
  assert.equal(await coordinator.locator('.tool-issue-card').count(), 2)
  assert.match(await coordinator.innerText(), /Setelah verifikasi, pilih Selesaikan di ULP/)
  let teropongCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'Teropong' })
  assert.match(await teropongCard.innerText(), /Menunggu verifikasi kerusakan oleh Koordinator ULP/)
  const verifyButton = teropongCard.getByRole('button', { name: 'Verifikasi Kerusakan', exact: true })
  assert.equal(await verifyButton.count(), 1)
  const htCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'HT' })
  assert.equal(await htCard.count(), 1)
  assert.match(await htCard.innerText(), /Menunggu persetujuan penggantian oleh Koordinator Area/)
  assert.equal(await htCard.getByRole('button').count(), 0, 'ULP tidak punya aksi pada laporan yang sudah diteruskan ke Area')

  await verifyButton.click()
  let modal = page.getByRole('dialog')
  await modal.getByRole('heading', { name: 'Verifikasi Kerusakan' }).waitFor()
  assert.match(await modal.innerText(), /pilih apakah penggantian diselesaikan di ULP atau diteruskan ke Koordinator Area/)
  let submit = modal.getByRole('button', { name: 'Simpan Verifikasi', exact: true })
  assert.equal(await submit.isDisabled(), true, 'Catatan verifikasi wajib diisi')
  await modal.locator('input[type=datetime-local]').fill('2026-10-10T09:00')
  await modal.locator('textarea').fill('Alat terbukti rusak.')
  assert.equal(await modal.locator('input[type=file]').count(), 0, 'Verifikasi kerusakan tidak memerlukan foto')
  assert.equal(await submit.isDisabled(), false)
  await submit.click()
  await page.waitForFunction(() => window.advanced?.action === 'VERIFY_DAMAGE')
  payload = await page.evaluate(() => window.advanced)
  assert.equal(payload.issueId, 'issue')
  assert.equal(payload.action, 'VERIFY_DAMAGE')
  assert.equal(payload.occurredAt, new Date('2026-10-10T09:00:00+07:00').toISOString())
  assert.equal(payload.note, 'Alat terbukti rusak.')
  assert.deepEqual(payload.photoPaths, [])
  assert.equal(payload.expectedRevision, 1)
  await modal.waitFor({ state: 'detached' })

  teropongCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'Teropong' })
  await teropongCard.getByText('Terverifikasi · pilih selesai di ULP atau teruskan ke Area').waitFor()
  assert.equal(await teropongCard.getByRole('button', { name: 'Selesaikan di ULP', exact: true }).count(), 1)
  assert.equal(await teropongCard.getByRole('button', { name: 'Teruskan ke Area', exact: true }).count(), 1)

  // Cabang ULP: selesaikan di ULP wajib catatan dan foto bukti.
  await teropongCard.getByRole('button', { name: 'Selesaikan di ULP', exact: true }).click()
  modal = page.getByRole('dialog')
  await modal.getByRole('heading', { name: 'Selesaikan Penggantian di ULP' }).waitFor()
  assert.match(await modal.innerText(), /K3 harus mengonfirmasi penerimaan akhir/)
  submit = modal.getByRole('button', { name: 'Simpan Penyelesaian ULP', exact: true })
  assert.equal(await submit.isDisabled(), true, 'Catatan dan foto wajib sebelum penyelesaian ULP')
  await modal.locator('input[type=datetime-local]').fill('2026-10-12T10:00')
  await modal.locator('textarea').fill('Pengganti diserahkan langsung kepada K3.')
  assert.equal(await submit.isDisabled(), true, 'Foto bukti wajib diunggah')
  await modal.locator('input[type=file]').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: png })
  assert.equal(await submit.isDisabled(), false)
  await submit.click()
  await page.waitForFunction(() => window.advanced?.action === 'ULP_COMPLETE')
  payload = await page.evaluate(() => window.advanced)
  assert.equal(payload.issueId, 'issue')
  assert.equal(payload.action, 'ULP_COMPLETE')
  assert.equal(payload.occurredAt, new Date('2026-10-12T10:00:00+07:00').toISOString())
  assert.equal(payload.note, 'Pengganti diserahkan langsung kepada K3.')
  assert.deepEqual(payload.photoPaths, ['fixture.png'])
  assert.equal(payload.expectedRevision, 2)
  await modal.waitFor({ state: 'detached' })
  teropongCard = coordinator.locator('.tool-issue-card').filter({ hasText: 'Teropong' })
  await teropongCard.getByText('Penggantian selesai di ULP · menunggu konfirmasi K3').waitFor()
  assert.equal(await teropongCard.getByRole('button').count(), 0, 'Laporan jalur ULP menunggu K3 tanpa aksi ULP/Area')
  await page.evaluate(() => {
    window.coordinatorRoot?.unmount()
    document.getElementById('coordinator')?.remove()
  })

  // Peran tanpa hak melihat laporan kerusakan tidak melihat detail atau aksi issue.
  await page.evaluate(() => window.renderRestrictedReport())
  const restricted = page.locator('#restricted')
  await restricted.locator('.uc-vehicle-card').waitFor()
  await restricted.locator('.uc-vehicle-card').click()
  const restrictedRow = restricted.locator('.tool-matrix-row').filter({ hasText: 'Teropong' })
  await restrictedRow.waitFor()
  assert.doesNotMatch(await restrictedRow.innerText(), /Rusak · laporan terbuka|Penggantian selesai|Menunggu konfirmasi/)
  assert.equal(await restrictedRow.getByRole('button', { name: 'Inspeksi', exact: true }).count(), 0)
  assert.equal(await restrictedRow.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true }).count(), 0)
  await restrictedRow.getByRole('button', { name: 'Lihat rincian', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: /Rincian Peralatan · Teropong · KB 1234/ }).waitFor()
  assert.doesNotMatch(await dialog.innerText(), /laporan terbuka|Penggantian selesai|Menunggu konfirmasi|Lensa rusak|Alat terbukti rusak/)
  assert.equal(await dialog.getByRole('button', { name: 'Inspeksi', exact: true }).count(), 0)
  assert.equal(await dialog.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true }).count(), 0)
  await dialog.getByRole('button', { name: 'Tutup', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await page.evaluate(() => {
    window.restrictedRoot.unmount()
    document.getElementById('restricted')?.remove()
  })

  // K3 membuka laporan November, melihat status siap dikonfirmasi, lalu konfirmasi penerimaan akhir.
  await page.evaluate(() => window.renderReport('2026-11'))
  await root.locator('.uc-vehicle-card').waitFor()
  await root.locator('.uc-vehicle-card').click()
  row = page.locator('.tool-matrix-row').filter({ hasText: 'Teropong' })
  await row.waitFor()
  assert.equal(await row.locator('.tool-matrix-qty').nth(0).innerText(), '0')
  assert.equal(await row.locator('.tool-matrix-qty').nth(1).innerText(), '1')
  await row.getByRole('button', { name: 'Lihat rincian', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: /Rincian Peralatan · Teropong · KB 1234/ }).waitFor()
  assert.match(await dialog.innerText(), /Penggantian selesai di ULP · menunggu konfirmasi K3/)
  const confirmBtn = dialog.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true })
  assert.equal(await confirmBtn.isDisabled(), false, 'K3 dapat mengonfirmasi jalur ULP yang sudah selesai')
  await confirmBtn.click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: /Konfirmasi Penerimaan Alat Pengganti/ }).waitFor()
  assert.match(await dialog.innerText(), /setelah Anda menerima alat pengganti dari Koordinator ULP/)
  assert.match(await dialog.innerText(), /Riwayat tahap sebelumnya/)
  await dialog.locator('input[type=datetime-local]').fill('2026-11-02T09:00')
  await dialog.locator('input[placeholder*="kondisi alat pengganti"]').fill('Alat pengganti diterima lengkap.')
  await dialog.locator('input[type=file]').setInputFiles({ name: 'terima.png', mimeType: 'image/png', buffer: png })
  await dialog.getByRole('button', { name: 'Konfirmasi Penerimaan', exact: true }).click()
  await page.waitForFunction(() => Boolean(window.resolved))
  payload = await page.evaluate(() => window.resolved)
  assert.equal(payload.issueId, 'issue')
  assert.equal(payload.resolvedAt, new Date('2026-11-02T09:00:00+07:00').toISOString())
  assert.equal(payload.note, 'Alat pengganti diterima lengkap.')
  assert.deepEqual(payload.photoPaths, ['fixture.png'])
  assert.equal(payload.expectedRevision, 3)
  await dialog.waitFor({ state: 'detached' })
  await root.getByText('Penerimaan Teropong unit 1 dikonfirmasi. Laporan kerusakan selesai; alat pengganti aktif pada unit yang sama dan tercatat sudah diperiksa.', { exact: true }).first().waitFor()

  // Rekap November memakai alat pengganti: jumlah kondisi kembali 1 Baik / 0 Rusak.
  row = page.locator('.tool-matrix-row').filter({ hasText: 'Teropong' })
  await row.getByText('Memenuhi', { exact: true }).waitFor()
  assert.equal(await row.locator('.tool-matrix-qty').nth(0).innerText(), '1')
  assert.equal(await row.locator('.tool-matrix-qty').nth(1).innerText(), '0')
  assert.equal(await row.locator('.tool-percent-value').innerText(), '100%')

  // Bukti serah terima pengganti tampil terpisah dan tidak menggantikan inspeksi rentang tanggal.
  await row.getByRole('button', { name: 'Lihat rincian', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: /Rincian Peralatan · Teropong · KB 1234/ }).waitFor()
  const unitText = await dialog.innerText()
  assert.match(unitText, /Baik · sudah diperiksa/)
  assert.match(unitText, /Serah terima oleh Widodo/)
  assert.match(unitText, /Bukti serah terima · 1–7 November 2026/)
  assert.match(unitText, /Belum diinspeksi · 1–7 November 2026/)
  await dialog.getByRole('tab', { name: /Umur & Bukti/ }).click()
  await dialog.getByText('Bukti serah terima · 1–7 November 2026', { exact: true }).waitFor()
  assert.match(await dialog.innerText(), /Serah terima 1–7 November 2026/)
  await dialog.getByRole('button', { name: 'Tutup', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await root.getByRole('button', { name: 'Kembali ke daftar kendaraan', exact: true }).click()
  await root.locator('.uc-range-summary').waitFor()
  assert.match(await root.locator('.uc-range-summary').innerText(), /Alat:\s*0 selesai\s*·\s*1 belum/)
  assert.match(await root.locator('.uc-vehicle-card').innerText(), /Inspeksi 1–7 November 2026: alat 0\/1 · kendaraan belum diinspeksi/)
  assert.match(await root.locator('.uc-vehicle-card').innerText(), /Memenuhi/)

  assert.deepEqual(errors, [])
  console.log('Tool sync browser checks passed: inspection refresh, open issue list, verification/ULP branch RPC, hidden issue details for unauthorized roles, replacement counts, and separate handover evidence.')
} catch (error) {
  console.error(error.message, errors, (await page?.locator('body').innerText())?.slice(0, 2500))
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
