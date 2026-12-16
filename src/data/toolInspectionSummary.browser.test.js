import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
  plugins: [{
    name: 'tool-inspection-summary-test',
    configureServer(vite) {
      vite.middlewares.use('/tool-inspection-summary-test', (_req, res) => {
        res.setHeader('Content-Type', 'text/html')
        res.end('<!doctype html><div id="root" style="padding:20px"></div>')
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/src/lib/supabaseClient.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export const supabase = {}',
  }))
  await page.route('**/src/data/toolInspectionRepository.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      export const getToolEvidenceUrl=async(path)=>'https://example.test/'+encodeURIComponent(path);
      export const resolveToolIssue=async()=>({});
      export const submitToolInspection=async()=>({});
      export const uploadToolEvidence=async()=> 'upload.jpg';
    `,
  }))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tool-inspection-summary-test`)
  await page.evaluate(async () => {
    const { default: Refresh } = await import('/@react-refresh')
    Refresh.injectIntoGlobalHook(window)
    window.$RefreshReg$ = () => {}
    window.$RefreshSig$ = () => (value) => value
    window.__vite_plugin_react_preamble_installed__ = true
    await import('/src/styles/index.css')
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const dom = await import('/node_modules/.vite/deps/react-dom_client.js')
    const createRoot = dom.createRoot ?? dom.default.createRoot
    const { default: Matrix } = await import('/src/components/sla/UlpToolInspectionMatrix.jsx')
    const items = [
      { key: 'teropong', equipment_id: 'teropong', category: 'PERALATAN KERJA', name: 'Teropong', unit: 'Unit', required_qty: 2, good_qty: 2, bad_qty: 0 },
      { key: 'ht', equipment_id: 'ht', category: 'PERALATAN KERJA', name: 'HT', unit: 'Unit', required_qty: 1, good_qty: 1, bad_qty: 0 },
      { key: 'apd', equipment_id: 'apd', category: 'APD', name: 'Helm', unit: 'Unit', required_qty: 1, good_qty: 1, bad_qty: 0 },
    ]
    const assets = [
      { id: 'a1', equipment_id: 'teropong', equipment_name: 'Teropong', asset_sequence: 1, period_coverage: { present: true, inspected_in_period: true, handed_over_in_period: false, last_inspection_at: '2026-12-05T02:00:00Z', inspection: { inspected_at: '2026-12-05T02:00:00Z', photo_paths: ['desember-1.jpg', 'desember-2.jpg'], inspected_by_name: 'Petugas Uji' } } },
      { id: 'a2', equipment_id: 'teropong', equipment_name: 'Teropong', asset_sequence: 2, period_coverage: { present: true, inspected_in_period: false, handed_over_in_period: false } },
      { id: 'a3', equipment_id: 'ht', equipment_name: 'HT', asset_sequence: 1, period_coverage: { present: true, inspected_in_period: false, handed_over_in_period: false } },
      { id: 'a4', equipment_id: 'apd', equipment_name: 'Helm', asset_sequence: 1, period_coverage: { present: true, inspected_in_period: true, handed_over_in_period: false, last_inspection_at: '2026-12-06T02:00:00Z' } },
    ]
    createRoot(document.getElementById('root')).render(React.createElement(Matrix, {
      items,
      assets,
      history: [],
      month: '2026-12',
      rangeStart: '2026-12-01',
      canInspect: true,
      canViewToolIssues: true,
      canViewIssueCounts: true,
    }))
  })
  await page.getByText('Ringkasan inspeksi · 1–7 Desember 2026').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Total alat: 4' }).count(), 1)
  assert.equal(await page.getByRole('button', { name: 'Sudah diinspeksi: 2 alat' }).count(), 1)
  assert.equal(await page.getByRole('button', { name: 'Belum diinspeksi: 2 alat' }).count(), 1)

  const teropong = page.locator('.tool-matrix-row').filter({ hasText: 'Teropong' })
  assert.match(await teropong.innerText(), /1\/2 sudah diinspeksi/)
  assert.match(await teropong.innerText(), /1 belum diinspeksi/)

  for (const width of [1536, 1280, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const layoutErrors = await page.evaluate(() => {
      const failures = []
      const overview = document.querySelector('.tool-inspection-overview').getBoundingClientRect()
      if (overview.right > innerWidth + 1 || overview.left < -1) failures.push('Overview escapes viewport')
      for (const stat of document.querySelectorAll('.tool-inspection-stat')) {
        const rect = stat.getBoundingClientRect()
        if (rect.right > overview.right + 1 || rect.left < overview.left - 1) failures.push('Stat escapes overview')
        if (stat.scrollWidth > stat.clientWidth + 1) failures.push('Stat text overflows')
      }
      for (const summary of document.querySelectorAll('.tool-matrix-inspection-summary')) {
        const cell = summary.closest('td').getBoundingClientRect()
        for (const child of summary.querySelectorAll('.tool-inspection-summary-stats, .tool-action-btn')) {
          const rect = child.getBoundingClientRect()
          if (rect.right > cell.right + 1 || rect.left < cell.left - 1) failures.push('Content escapes inspection column')
          if (child.scrollWidth > child.clientWidth + 1) failures.push('Inspection text overflows')
        }
      }
      return failures
    })
    assert.deepEqual(layoutErrors, [], `Layout at ${width}px`)
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.getByRole('button', { name: 'Belum diinspeksi: 2 alat' }).click()
  assert.equal(await page.locator('.tool-matrix-row').count(), 2, 'Filter belum diinspeksi hanya menampilkan jenis alat yang belum lengkap')
  assert.equal(await page.locator('.tool-matrix-row').filter({ hasText: 'Teropong' }).count(), 1)
  assert.equal(await page.locator('.tool-matrix-row').filter({ hasText: 'HT' }).count(), 1)
  assert.equal(await page.locator('.tool-matrix-row').filter({ hasText: 'Helm' }).count(), 0)

  await page.getByRole('button', { name: 'Sudah diinspeksi: 2 alat' }).click()
  assert.equal(await page.locator('.tool-matrix-row').count(), 2, 'Filter sudah diinspeksi hanya menampilkan jenis alat yang sudah diperiksa')
  assert.equal(await page.locator('.tool-matrix-row').filter({ hasText: 'HT' }).count(), 0)

  await page.getByRole('button', { name: 'Total alat: 4' }).click()
  await teropong.getByRole('button', { name: 'Lihat rincian' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Informasi alat').waitFor()
  assert.match(await dialog.innerText(), /1\/2\s*Sudah diinspeksi/)
  assert.match(await dialog.innerText(), /1\s*Belum diinspeksi/)
  assert.match(await dialog.innerText(), /Sudah diinspeksi · 1–7 Desember 2026/)
  assert.match(await dialog.innerText(), /Belum diinspeksi · 1–7 Desember 2026/)
  await dialog.locator('.tool-unit-inspection-evidence img').first().waitFor()
  assert.match(await dialog.locator('.tool-unit-inspection-evidence').first().innerText(), /Foto inspeksi · 1–7 Desember 2026/)
  assert.equal(await dialog.locator('.tool-unit-inspection-evidence a[href*="desember-1.jpg"]').count(), 1, 'Thumbnail foto inspeksi harus tampil di kartu unit')
  assert.equal(await dialog.locator('.tool-unit-inspection-evidence a[href*="desember-2.jpg"]').count(), 1, 'Semua foto inspeksi unit harus tampil')
  await dialog.getByRole('tab', { name: /Umur & Bukti/ }).click()
  assert.match(await dialog.locator('.tool-evidence-groups').first().innerText(), /Bukti inspeksi\/kerusakan · 1–7 Desember 2026/)
  assert.equal(await dialog.locator('.tool-evidence-groups img').count(), 2, 'Tab Umur & Bukti harus menampilkan foto inspeksi periode yang sama')
  await dialog.getByRole('tab', { name: /Unit & Inspeksi/ }).click()
  await dialog.getByRole('button', { name: /Belum diperiksa/ }).click()
  assert.equal(await dialog.locator('.tool-detail-unit-card').count(), 1)
  assert.match(await dialog.locator('.tool-detail-unit-card').innerText(), /Unit 2/i)
  assert.match(await dialog.locator('.tool-detail-unit-card').innerText(), /Belum ada inspeksi pada 1–7 Desember 2026/)
  assert.equal(await dialog.locator('.tool-detail-unit-card .tool-unit-inspection-evidence img').count(), 0, 'Unit belum diinspeksi tidak boleh menampilkan foto periode')
  assert.deepEqual(errors, [])
  console.log('Tool inspection summary browser checks passed.')
} finally {
  await browser?.close()
  await server.close()
}
