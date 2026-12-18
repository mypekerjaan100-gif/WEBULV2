import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx')
const STORAGE_KEY = 'kehadiran-browser-test'
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kehadiran-test-'))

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

  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/kehadiran-browser-test`)
  await page.evaluate(async (storageKey) => {
    localStorage.clear()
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
          React.createElement(KehadiranReport, { storageKey, ...props }),
        ),
      )
    }
    window.__mountKh({ accessRole: 'super' })
  }, STORAGE_KEY)
  await page.getByRole('heading', { name: 'Kehadiran' }).waitFor()
  await page.waitForTimeout(120)

  const mount = async (props = {}, { clear = false } = {}) => {
    await page.evaluate(({ props, clear, storageKey }) => {
      if (clear) localStorage.removeItem(storageKey)
      window.__mountKh(props)
    }, { props, clear, storageKey: STORAGE_KEY })
    await page.waitForTimeout(140)
  }
  const cellLocator = (rowId, kind, day) => page.locator(`td[data-row="${rowId}"][data-kind="${kind}"][data-day="${day}"]`)
  const khkRow = (personKeyPart) => page.locator(`tr[data-khk-person*="${personKeyPart}"]`)
  const readKhkCells = async (personKeyPart) => (await khkRow(personKeyPart).locator('td').allInnerTexts()).map((text) => text.trim())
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

  // 1. Tampilan awal = tab Absensi, layout seperti template Excel.
  assert.equal(await page.getByRole('tab', { name: 'Absensi' }).getAttribute('aria-selected'), 'true')
  assert.equal(await page.locator('.kh-attendance-table').count(), 8)
  assert.match(await page.locator('.kh-attendance-table').first().locator('.kh-title-row th').innerText(), /^ABSENSI PIKET KOORDINATOR DAN ADMINISTRASI UP3 SINGKAWANG$/i)
  assert.match(await page.locator('.kh-attendance-table').first().locator('.kh-month-row th').innerText(), /^BULAN NOVEMBER 2026$/i)
  const dayHeaders = await page.locator('.kh-attendance-table').first().locator('.kh-head-days th').allInnerTexts()
  assert.equal(dayHeaders.length, 60, '30 hari utama + 30 kolom pengganti')
  assert.deepEqual(dayHeaders.slice(0, 30).map(Number), Array.from({ length: 30 }, (_, index) => index + 1))
  assert.deepEqual(dayHeaders.slice(30), dayHeaders.slice(0, 30))
  const mainHeaders = await page.locator('.kh-attendance-table').first().locator('.kh-head-main th').allInnerTexts()
  assert.ok(mainHeaders.includes('PENGGANTI HARI SAMA'))
  assert.ok(mainHeaders.includes('HARI KERJA'))
  assert.ok(mainHeaders.includes('MGU') && mainHeaders.includes('SEN') && mainHeaders.includes('SAB'))
  assert.equal((await cellLocator('up3-admin-r001', 'attendance', 1).innerText()).trim(), 'L')
  assert.equal((await cellLocator('up3-admin-r001', 'attendance', 2).innerText()).trim(), 'P')
  const fullAbsensi = await assertFullTable('Absensi')
  assert.ok(fullAbsensi.pageScrollHeight > fullAbsensi.viewportHeight, 'halaman dapat digulir ke bawah untuk seluruh baris Absensi')
  await page.locator('.kh-attendance-table').last().locator('tbody tr').last().scrollIntoViewIfNeeded()
  assert.equal(await page.locator('.kh-attendance-table').last().locator('tbody tr').last().isVisible(), true)
  await page.evaluate(() => window.scrollTo(0, 0))

  // Editor sel: shift + keterangan lengkap, tanpa TK.
  await cellLocator('up3-admin-r001', 'attendance', 1).click()
  await page.getByRole('dialog').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Pilih TK', exact: true }).count(), 0)
  for (const code of ['P', 'S', 'M', 'SP', 'L', 'Sakit', 'Cuti', 'Izin', 'PGC', 'PGI', 'PGS']) {
    assert.equal(await page.getByRole('button', { name: `Pilih ${code}`, exact: true }).count(), 1, `opsi ${code} tersedia`)
  }
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog').count(), 0)

  // 2. Freeze kolom dan header tetap bekerja saat lembar digeser.
  await page.getByLabel('Pilih kelompok').selectOption('up3-bs')
  await page.waitForTimeout(80)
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
        headZ: getComputedStyle(document.querySelector('.kh-attendance-table thead tr.kh-head-main th.kh-stick-3')).zIndex,
        titleDelta: titleText.left - sr.left,
        monthDelta: monthText.left - sr.left,
      })
    })))
  })
  assert.ok(sticky.scrollLeft >= 200)
  assert.ok(sticky.noDelta <= 1, `kolom NO menempel di tepi kiri tanpa celah, delta ${sticky.noDelta}`)
  assert.ok(sticky.nameDelta > 100)
  assert.ok(Math.abs(sticky.headDelta - sticky.nameDelta) < 1)
  assert.ok(Number(sticky.headZ) >= 8)
  assert.ok(sticky.titleDelta >= 0 && sticky.titleDelta <= 30, `judul kelompok tetap di kiri, delta ${sticky.titleDelta}`)
  assert.ok(sticky.monthDelta >= 0 && sticky.monthDelta <= 30, `baris bulan tetap di kiri, delta ${sticky.monthDelta}`)
  await page.evaluate(() => { document.querySelector('.kh-sheet-scroll').scrollLeft = 0 })

  // 3. Ubah Absensi -> KHK menghitung ulang otomatis (hanya PGC menambah KHK).
  const henyCell = cellLocator('up3-bs-r001', 'attendance', 1)
  await henyCell.scrollIntoViewIfNeeded()
  await henyCell.click()
  await page.getByRole('button', { name: 'Pilih PGC', exact: true }).click()
  assert.equal((await henyCell.innerText()).trim(), 'PGC')

  await page.getByRole('tab', { name: 'KHK' }).click()
  await page.locator('.kh-khk-table').waitFor()
  assert.equal(await page.locator('.kh-khk-table').count(), 1)
  assert.equal(await khkRow('randy-ramadhan').count(), 1)
  assert.equal((await khkRow('randy-ramadhan').locator('td').count()), 35)
  assert.match(await page.locator('.kh-khk-table').locator('.kh-title-row th').innerText(), /^KELEBIHAN HARI KERJA UP3 SINGKAWANG$/i)
  let heny = await readKhkCells('heny-sari')
  assert.equal(heny[18], '1', 'PGC absensi utama terhitung')
  assert.equal(heny[23], '2', 'Kelebihan Hari naik dari 1 menjadi 2')
  assert.equal(heny[28], '674.067', 'Jumlah KHK mengikuti jam dibayar')
  let randy = await readKhkCells('randy-ramadhan')
  assert.equal(randy[18], '2')
  assert.equal(randy[23], '3')
  assert.equal(randy[26], '47,5')
  assert.equal(randy[28], '998.619')
  let feriyadi = await readKhkCells('feriyadi')
  assert.equal(feriyadi[16], '1', 'PGS tetap direkap')
  assert.equal(feriyadi[23], '3', 'PGS tidak menambah KHK')
  assert.equal(feriyadi[34], 'KHK')

  // 4. Pengganti Hari Sama terpisah, bisa diisi dan dikosongkan.
  await page.getByRole('tab', { name: 'Absensi' }).click()
  const replacementCell = cellLocator('up3-bs-r001', 'replacements', 2)
  await replacementCell.scrollIntoViewIfNeeded()
  await replacementCell.click()
  await page.getByRole('dialog').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Pilih P', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Pilih Sakit', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Pilih PGC', exact: true }).count(), 1)
  assert.equal(await page.getByRole('button', { name: 'Pilih PGI', exact: true }).count(), 1)
  assert.equal(await page.getByRole('button', { name: 'Pilih PGS', exact: true }).count(), 1)
  await page.getByRole('button', { name: 'Pilih PGC', exact: true }).click()
  assert.equal((await replacementCell.innerText()).trim(), 'PGC')
  await page.getByRole('tab', { name: 'KHK' }).click()
  heny = await readKhkCells('heny-sari')
  assert.equal(heny[18], '2', 'PGC pengganti ikut dihitung')
  assert.equal(heny[23], '3')
  assert.equal(heny[26], '47,5')
  await page.getByRole('tab', { name: 'Absensi' }).click()
  await replacementCell.scrollIntoViewIfNeeded()
  await page.waitForTimeout(80)
  await replacementCell.click()
  await page.getByRole('button', { name: 'Pilih kosong', exact: true }).click()
  assert.equal((await replacementCell.innerText()).trim(), '')
  await page.getByRole('tab', { name: 'KHK' }).click()
  heny = await readKhkCells('heny-sari')
  assert.equal(heny[18], '1')
  assert.equal(heny[23], '2')

  // 5. Jadwal hanya menerima kode shift dan tidak mengubah Absensi/KHK.
  await page.getByRole('tab', { name: 'Jadwal' }).click()
  await page.locator('.kh-plan-table').waitFor()
  await assertFullTable('Jadwal')
  const planCell = cellLocator('up3-bs-r001', 'plan', 1)
  await planCell.scrollIntoViewIfNeeded()
  assert.equal((await planCell.innerText()).trim(), 'L')
  await planCell.click()
  await page.getByRole('dialog').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Pilih Sakit', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Pilih PGC', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Pilih P', exact: true }).count(), 1)
  await page.getByRole('button', { name: 'Pilih SP', exact: true }).click()
  assert.equal((await planCell.innerText()).trim(), 'SP')
  await page.getByRole('tab', { name: 'Absensi' }).click()
  assert.equal((await henyCell.innerText()).trim(), 'PGC')
  await page.getByRole('tab', { name: 'KHK' }).click()
  heny = await readKhkCells('heny-sari')
  assert.equal(heny[23], '2', 'Perubahan Jadwal tidak mengubah KHK')

  // 6. Muat ulang komponen membaca kembali perubahan dari localStorage.
  await mount({ accessRole: 'super' })
  await page.getByLabel('Pilih kelompok').selectOption('up3-bs')
  assert.equal((await cellLocator('up3-bs-r001', 'attendance', 1).innerText()).trim(), 'PGC')
  await page.getByRole('tab', { name: 'Jadwal' }).click()
  assert.equal((await cellLocator('up3-bs-r001', 'plan', 1).innerText()).trim(), 'SP')

  // 7. Reset mengembalikan data contoh.
  await page.getByRole('button', { name: /Reset data contoh/ }).click()
  await page.getByRole('button', { name: 'Kembalikan', exact: true }).click()
  await page.waitForTimeout(100)
  await page.getByLabel('Pilih kelompok').selectOption('up3-bs')
  assert.equal((await cellLocator('up3-bs-r001', 'plan', 1).innerText()).trim(), 'L')
  await page.getByRole('tab', { name: 'Absensi' }).click()
  assert.equal((await cellLocator('up3-bs-r001', 'attendance', 1).innerText()).trim(), 'L')

  // 8. Admin ULP hanya melihat dan mengelola unitnya sendiri.
  await mount({ accessRole: 'admin-ulp', ownUnitId: 'ulp-4' }, { clear: true })
  assert.equal(await page.locator('.kh-attendance-table').count(), 1)
  assert.match(await page.locator('.kh-attendance-table .kh-title-row th').innerText(), /ULP BENGKAYANG/i)
  assert.equal(await page.getByLabel('Pilih kelompok').isDisabled(), true)
  assert.deepEqual(await page.getByLabel('Pilih kelompok').locator('option').allInnerTexts(), ['ULP Bengkayang'])
  assert.equal(await page.locator('.kh-attendance-table tbody tr').count(), 74)
  await cellLocator('ulp-4-r001', 'attendance', 1).click()
  await page.getByRole('dialog').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Pilih PGC', exact: true }).count(), 1)
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'KHK' }).click()
  assert.equal(await page.locator('.kh-khk-table tbody tr').count(), 60)
  assert.equal(await page.locator('tr[data-khk-person*="dian-vibrianto"]').count(), 0)
  assert.equal(await page.locator('tr[data-khk-person*="randy-ramadhan"]').count(), 0)

  // 9. Admin UP3: kelola Operator BS & Admin UP3, ULP lain hanya lihat.
  await mount({ accessRole: 'admin-up3' }, { clear: true })
  assert.equal(await page.getByLabel('Pilih kelompok').isDisabled(), false)
  const up3Options = await page.getByLabel('Pilih kelompok').locator('option').allInnerTexts()
  assert.equal(up3Options.length, 9)
  assert.ok(up3Options.some((text) => /ULP Bengkayang \(lihat saja\)/.test(text)))
  await page.getByLabel('Pilih kelompok').selectOption('ulp-4')
  await page.waitForTimeout(80)
  await cellLocator('ulp-4-r001', 'attendance', 1).click()
  await page.waitForTimeout(80)
  assert.equal(await page.getByRole('dialog').count(), 0, 'Admin UP3 tidak dapat mengubah ULP lain')
  await page.getByLabel('Pilih kelompok').selectOption('up3-bs')
  await page.waitForTimeout(80)
  await cellLocator('up3-bs-r001', 'attendance', 1).click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'KHK' }).click()
  await page.getByLabel('Pilih kelompok').selectOption('all')
  assert.equal(await page.locator('.kh-khk-table tbody tr').count(), 261)
  const fullKhk = await assertFullTable('KHK')
  assert.ok(fullKhk.pageScrollHeight > fullKhk.viewportHeight, 'halaman dapat digulir ke bawah untuk seluruh baris KHK')
  await page.locator('.kh-khk-table tbody tr').last().scrollIntoViewIfNeeded()
  assert.equal(await page.locator('.kh-khk-table tbody tr').last().isVisible(), true)
  await page.evaluate(() => window.scrollTo(0, 0))

  // 10. Mode pratinjau: hanya lihat.
  await mount({ accessRole: 'super', previewActive: true }, { clear: true })
  await page.getByLabel('Pilih kelompok').selectOption('up3-bs')
  await page.waitForTimeout(80)
  assert.equal(await page.getByText('Mode pratinjau · hanya lihat').count(), 1)
  assert.equal(await page.getByRole('button', { name: /Reset data contoh/ }).count(), 0)
  assert.equal(await page.locator('td[data-kind="attendance"][role="button"]').count(), 0)
  await cellLocator('up3-bs-r001', 'attendance', 1).click()
  await page.waitForTimeout(80)
  assert.equal(await page.getByRole('dialog').count(), 0)

  // 11. Pencarian dan ekspor Excel (Absensi, KHK, Jadwal).
  await mount({ accessRole: 'super' }, { clear: true })
  await page.getByLabel('Pilih kelompok').selectOption('up3-bs')
  await page.getByLabel('Cari petugas').fill('Heny')
  assert.equal(await page.locator('.kh-attendance-table tbody tr').count(), 1)
  await page.getByLabel('Cari petugas').fill('')
  assert.equal(await page.locator('.kh-attendance-table tbody tr').count(), 8)

  const downloadExport = async (expectedSheet) => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Ekspor Excel/ }).click(),
    ])
    const filename = download.suggestedFilename()
    const filePath = path.join(tempDir, filename)
    await download.saveAs(filePath)
    assert.ok(fs.statSync(filePath).size > 5000, `file ${filename} cukup besar`)
    const workbook = XLSX.readFile(filePath)
    assert.deepEqual(workbook.SheetNames, [expectedSheet])
    return { filename, csv: XLSX.utils.sheet_to_csv(workbook.Sheets[expectedSheet]) }
  }

  const absensiExport = await downloadExport('11. ABSENSI')
  assert.match(absensiExport.filename, /^Absensi-Piket-NOVEMBER-2026\.xlsx$/)
  assert.match(absensiExport.csv, /ABSENSI PIKET OPERATOR BASE STATION UP3 SINGKAWANG/)
  assert.match(absensiExport.csv, /PENGGANTI HARI SAMA/)
  assert.match(absensiExport.csv, /Heny Sari/)

  await page.getByRole('tab', { name: 'KHK' }).click()
  const khkExport = await downloadExport('11. FORM KHK')
  assert.match(khkExport.filename, /^Form-KHK-NOVEMBER-2026\.xlsx$/)
  assert.match(khkExport.csv, /KELEBIHAN HARI KERJA UP3 SINGKAWANG/)
  assert.match(khkExport.csv, /Randy Ramadhan/)
  assert.match(khkExport.csv, /KHK/)

  await page.getByRole('tab', { name: 'Jadwal' }).click()
  const jadwalExport = await downloadExport('JADWAL PIKET')
  assert.match(jadwalExport.filename, /^Jadwal-Piket-NOVEMBER-2026\.xlsx$/)
  assert.match(jadwalExport.csv, /JADWAL PIKET OPERATOR BASE STATION UP3 SINGKAWANG/)

  // 12. Tampilan layar kecil: tidak ada overflow halaman, editor tetap di dalam layar.
  await page.setViewportSize({ width: 390, height: 844 })
  await mount({ accessRole: 'super' }, { clear: true })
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
  await page.getByLabel('Pilih kelompok').selectOption('up3-bs')
  const mobileCell = cellLocator('up3-bs-r001', 'attendance', 1)
  await mobileCell.scrollIntoViewIfNeeded()
  await mobileCell.click()
  await page.getByRole('dialog').waitFor()
  const editorBox = await page.getByRole('dialog').boundingBox()
  assert.ok(editorBox && editorBox.x >= 0 && editorBox.y >= 0)
  assert.ok(editorBox.x + editorBox.width <= 391, 'editor tidak terpotong kanan')
  await page.keyboard.press('Escape')

  assert.deepEqual(errors, [], `tidak ada error halaman: ${errors.join(' | ')}`)
  console.log('Kehadiran browser: Excel view, sticky, edit, Pengganti Hari Sama, KHK, access scope, export, persistence, and mobile passed.')
} finally {
  if (browser) await browser.close()
  await server.close()
  fs.rmSync(tempDir, { recursive: true, force: true })
}
