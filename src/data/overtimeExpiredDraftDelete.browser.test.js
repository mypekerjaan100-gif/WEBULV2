import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

// Real SLALembur component with mocked Supabase RPCs. Verifies that expired
// initial drafts (WORK and replacement) are shown as Kedaluwarsa, offer only
// Hapus Draft, and call soft_delete_overtime_activity on the whole activity.
const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
  plugins: [{
    name: 'overtime-expired-draft-delete-test-page',
    configureServer(viteServer) {
      viteServer.middlewares.use('/overtime-expired-draft-delete-test', (_request, response) => {
        response.setHeader('Content-Type', 'text/html')
        response.end('<!doctype html><title>Overtime expired draft delete test</title><main id="root"></main>')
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
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1') return route.continue()
    return route.abort()
  })
  await page.route('**/src/lib/supabaseClient.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `export const supabase = {
      rpc: async (name, params) => {
        window.__rpcCalls.push({ name, params })
        if (name === 'soft_delete_overtime_activity') {
          window.__deleteCalls.push({ name, params })
          return { data: params.p_activity_id, error: null }
        }
        if (name === 'get_overtime_initial_deadline_config') return { data: [], error: null }
        if (name === 'list_overtime_replacement_employees_l2') return { data: [], error: null }
        throw new Error('Unexpected RPC in expired draft fixture: ' + name)
      },
    }`,
  }))
  const { port } = server.httpServer.address()
  await page.goto(`http://127.0.0.1:${port}/overtime-expired-draft-delete-test`)
  await page.evaluate(async () => {
    const { default: RefreshRuntime } = await import('/@react-refresh')
    RefreshRuntime.injectIntoGlobalHook(window)
    window.$RefreshReg$ = () => {}
    window.$RefreshSig$ = () => (type) => type
    window.__vite_plugin_react_preamble_installed__ = true
    await import('/src/styles/index.css')
    const ReactModule = await import('/node_modules/.vite/deps/react.js')
    const React = ReactModule.default ?? ReactModule
    const ReactDOMClient = await import('/node_modules/.vite/deps/react-dom_client.js')
    const createRoot = ReactDOMClient.createRoot ?? ReactDOMClient.default?.createRoot
    const { default: SLALembur } = await import('/src/components/sla/SLALembur.jsx')

    const base = {
      contractId: 'test-contract',
      up3Id: 'test-up3',
      unitId: 'test-ulp',
      periodMonth: '2026-11-01',
      date: '2026-11-01',
      startedAt: '2026-11-01T18:00:00+07:00',
      endedAt: '2026-11-01T20:00:00+07:00',
      durationHours: 2,
      total: 100000,
      createdAt: '2026-11-01T08:00:00+07:00',
      updatedAt: '2026-11-01T08:00:00+07:00',
    }
    const expiredReplacement = {
      ...base,
      id: 'activity-expired-replacement',
      entryId: 'entry-expired-replacement',
      type: 'REPLACEMENT_LEAVE',
      participantName: 'Pegawai Pengganti Kedaluwarsa',
      participantEmployeeId: 'employee-r1',
      replacedEmployeeId: 'employee-r2',
      replacedEmployeeName: 'Pegawai Diganti',
      description: 'Pengganti cuti lewat batas',
      status: 'CLOSED',
      closureReason: 'EXPIRED',
      submittedAt: null,
      rejectionCount: 0,
    }
    const expiredWork1 = {
      ...base,
      id: 'activity-expired-work',
      entryId: 'entry-expired-work-1',
      type: 'WORK',
      workCategory: 'ADMINISTRASI',
      participantName: 'Peserta Kerja 1',
      participantEmployeeId: 'employee-w1',
      description: 'Pekerjaan lewat batas',
      status: 'CLOSED',
      entryStatus: 'DRAFT',
      closureReason: 'EXPIRED',
      entryClosureReason: null,
      submittedAt: null,
      rejectionCount: 0,
    }
    const expiredWork2 = {
      ...expiredWork1,
      entryId: 'entry-expired-work-2',
      participantName: 'Peserta Kerja 2',
      participantEmployeeId: 'employee-w2',
    }
    const activeDraft = {
      ...base,
      id: 'activity-active-draft',
      entryId: 'entry-active-draft',
      type: 'REPLACEMENT_SICK',
      participantName: 'Peserta Draft Aktif',
      participantEmployeeId: 'employee-a1',
      replacedEmployeeId: 'employee-a2',
      replacedEmployeeName: 'Pegawai Diganti Aktif',
      description: 'Draft masih berlaku',
      status: 'DRAFT',
      closureReason: null,
      submittedAt: null,
      rejectionCount: 0,
    }

    window.__rpcCalls = []
    window.__deleteCalls = []
    window.__refreshes = 0
    const root = createRoot(document.getElementById('root'))
    root.render(React.createElement(SLALembur, {
      records: [activeDraft, expiredWork1, expiredWork2, expiredReplacement],
      dataReady: true,
      loading: false,
      loadError: '',
      contractScope: { contractId: 'test-contract', contractName: 'Pelayanan Teknik' },
      up3Id: 'test-up3',
      unitId: 'test-ulp',
      periodMonth: '2026-11-01',
      orgUnits: [],
      canMutate: true,
      isAdminUp3: false,
      isExactAdminUp3: false,
      isSuperAdmin: false,
      isAdminUlp: true,
      onRetry: () => {},
      onRefresh: async () => { window.__refreshes += 1 },
    }))
  })

  const expiredWorkRow = page.locator('tbody tr').filter({ hasText: 'Peserta Kerja 1' }).first()
  const expiredReplacementRow = page.locator('tbody tr').filter({ hasText: 'Pegawai Pengganti Kedaluwarsa' }).first()
  const activeDraftRow = page.locator('tbody tr').filter({ hasText: 'Peserta Draft Aktif' }).first()
  await expiredWorkRow.waitFor({ state: 'visible' })

  for (const row of [expiredWorkRow, expiredReplacementRow]) {
    assert.equal(await row.locator('.lembur-table-status .ui-status-badge').innerText(), 'Kedaluwarsa')
    assert.equal(await row.getByRole('button', { name: 'Lanjutkan Draft', exact: true }).count(), 0)
    assert.equal(await row.getByRole('button', { name: 'Hapus Draft', exact: true }).count(), 1)
    assert.equal(await row.getByRole('button', { name: 'Hapus Peserta', exact: true }).count(), 0)
  }

  assert.equal(await activeDraftRow.locator('.lembur-table-status .ui-status-badge').innerText(), 'Draft')
  assert.equal(await activeDraftRow.getByRole('button', { name: 'Lanjutkan Draft', exact: true }).count(), 1)
  assert.equal(await activeDraftRow.getByRole('button', { name: 'Hapus Draft', exact: true }).count(), 0)
  assert.equal(await activeDraftRow.getByRole('button', { name: 'Hapus Peserta', exact: true }).count(), 1)

  await expiredWorkRow.getByRole('button', { name: 'Hapus Draft', exact: true }).click()
  const modal = page.locator('.lembur-delete-modal')
  await modal.waitFor({ state: 'visible' })
  assert.equal(await modal.getByRole('heading', { name: 'Hapus Draft Lembur' }).count(), 1)
  assert.match(await modal.innerText(), /Draf kedaluwarsa ini beserta seluruh peserta di dalamnya akan dihapus/)
  assert.match(await modal.innerText(), /Seluruh peserta draf \(2\)/)
  await modal.locator('textarea').fill('uji hapus draf kedaluwarsa')
  await modal.getByRole('button', { name: 'Hapus Data', exact: true }).click()
  await page.waitForFunction(() => window.__deleteCalls.length === 1)
  await modal.waitFor({ state: 'detached' })
  assert.deepEqual(await page.evaluate(() => window.__deleteCalls[0]), {
    name: 'soft_delete_overtime_activity',
    params: {
      p_activity_id: 'activity-expired-work',
      p_reason: 'uji hapus draf kedaluwarsa',
    },
  })
  await page.waitForFunction(() => window.__refreshes === 1)

  await expiredReplacementRow.getByRole('button', { name: 'Hapus Draft', exact: true }).click()
  await modal.waitFor({ state: 'visible' })
  await modal.locator('textarea').fill('uji hapus pengganti kedaluwarsa')
  await modal.getByRole('button', { name: 'Hapus Data', exact: true }).click()
  await page.waitForFunction(() => window.__deleteCalls.length === 2)
  await modal.waitFor({ state: 'detached' })
  assert.deepEqual(await page.evaluate(() => window.__deleteCalls[1]), {
    name: 'soft_delete_overtime_activity',
    params: {
      p_activity_id: 'activity-expired-replacement',
      p_reason: 'uji hapus pengganti kedaluwarsa',
    },
  })
  await page.waitForFunction(() => window.__refreshes === 2)

  const deleteRpcs = await page.evaluate(() => window.__rpcCalls.filter((call) => call.name === 'soft_delete_overtime_activity'))
  assert.equal(deleteRpcs.length, 2)
  assert.deepEqual(pageErrors, [])
  console.log('Overtime expired draft delete browser test passed: Kedaluwarsa, Hapus Draft, activity soft-delete')
} finally {
  await browser?.close()
  await server.close()
}
