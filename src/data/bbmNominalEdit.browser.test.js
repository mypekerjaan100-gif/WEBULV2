import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
  plugins: [{
    name: 'bbm-nominal-edit-test',
    configureServer(vite) {
      vite.middlewares.use('/bbm-nominal-edit-test', (_req, res) => {
        res.setHeader('Content-Type', 'text/html')
        res.end('<!doctype html><main id="root"></main>')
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
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/src/data/bbmRepository.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      export const listBbmVehicles=async()=>[{
        id:'vehicle', ulp_id:'ulp', label:'RODA 4', plate_display:'KB 1382 AX',
        location_id:'loc-1', location_name:'Kantor ULP Pemangkat', location_type:'UNIT_OFFICE', can_write:true,
      }];
      export const listManagedBbmVehicles=async()=>({ vehicles:[], templates:[], locations:[] });
      export const createBbmVehicle=async()=>({});
      export const updateBbmVehicle=async()=>({});
      export const endBbmVehicle=async()=>({});
      export const getBbmSheet=async()=>window.bbmSaved;
      export const saveBbmSheet=async(v,m,rev,initial,rows,details)=>{
        window.savedPayload={ rows, details, initial };
        window.bbmSaved={ revision:rev+1, rows, details, initial_odometer:Number(initial), previous:null, can_write:true };
        return window.bbmSaved;
      };
      export const uploadBbmPhoto=async(v,date,kind,file)=>date+'/'+kind+'/'+file.name;
      export const getBbmPhoto=async()=>'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=';
    `,
  }))
  await page.route('**/src/data/aiRepository.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      export const getAiPublicStatus=async()=>({ enabled:false });
      export const validateBbmOdometer=async()=>({});
    `,
  }))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/bbm-nominal-edit-test`)
  await page.evaluate(async () => {
    localStorage.setItem('bbm-table-zoom', '100')
    const { default: Refresh } = await import('/@react-refresh')
    Refresh.injectIntoGlobalHook(window)
    window.$RefreshReg$ = () => {}
    window.$RefreshSig$ = () => (type) => type
    window.__vite_plugin_react_preamble_installed__ = true
    await import('/src/styles/index.css')
    const r = await import('/node_modules/.vite/deps/react.js')
    const React = r.default ?? r
    const dom = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { default: Report } = await import('/src/components/sla/BbmReport.jsx')
    window.bbmSaved = {
      revision: 3,
      initial_odometer: 50,
      previous: null,
      can_write: true,
      details: {},
      rows: [{
        date: '2026-10-01',
        end: 100,
        photo: 'vehicle/2026-10-01/odometer/odo.jpg',
        purchases: [{
          fuel: 'Pertalite',
          liters: '40',
          price: '10000',
          place: 'SPBU',
          photo: 'vehicle/2026-10-01/receipt/struk.jpg',
        }],
      }, {
        date: '2026-10-11',
        end: 120,
        photo: 'vehicle/2026-10-11/odometer/odo.jpg',
        purchases: [{
          fuel: '',
          liters: '',
          price: '',
          place: '',
          photo: '',
        }],
      }],
    }
    const root = (dom.createRoot ?? dom.default.createRoot)(document.getElementById('root'))
    root.render(React.createElement(Report, {
      contractId: 'contract',
      up3Id: 'up3',
      ownUlpId: 'ulp',
      units: [{ uuid: 'ulp', type: 'ULP', displayName: 'ULP Pemangkat' }],
      canWrite: true,
      previewActive: false,
      initialMonth: '2026-10-01',
      onEditorStateChange: (state) => { window.editor = state },
    }))
  })

  await page.getByRole('heading', { name: /BERITA ACARA/ }).waitFor()
  const modeSelect = page.getByLabel('Mode pengisian 2026-10-01 1', { exact: true })
  assert.match(await modeSelect.innerText(), /Per Liter/)
  const literInput = page.getByLabel('Liter 2026-10-01 1', { exact: true })
  assert.equal(await literInput.getAttribute('placeholder'), 'Isi liter')
  assert.equal(await page.getByLabel('Harga per liter 2026-10-01 1', { exact: true }).getAttribute('placeholder'), 'Isi harga')
  const calculatedAmount = page.getByLabel('Jumlah harga otomatis 2026-10-01 1', { exact: true })
  assert.equal(await calculatedAmount.getAttribute('title'), 'Otomatis: liter dikali harga per liter')
  const emptyCalculatedAmount = page.getByLabel('Jumlah harga otomatis 2026-10-11 1', { exact: true })
  assert.equal(await emptyCalculatedAmount.innerText(), 'Otomatis', 'Jumlah harga kosong harus ditandai sebagai hasil otomatis')
  await modeSelect.click()
  await page.getByRole('option', { name: 'Per Nominal', exact: true }).click()
  const nominalInput = page.getByLabel('Nominal pembelian 2026-10-01 1', { exact: true })
  await nominalInput.waitFor()
  assert.equal(await nominalInput.inputValue(), '400.000', 'Nominal awal dihitung dari liter × harga transaksi lama')
  assert.equal(await page.getByLabel('Liter otomatis 2026-10-01 1', { exact: true }).innerText(), '40')

  const row = page.locator('.bbm-grid').first().locator('tbody tr').first()
  await row.hover()
  await page.waitForTimeout(200)
  const overlap = await row.evaluate((el) => {
    const input = el.querySelector('[aria-label="Nominal pembelian 2026-10-01 1"]')
    const actions = el.querySelector('.bbm-row-actions')
    const a = input.getBoundingClientRect()
    const b = actions.getBoundingClientRect()
    return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
  })
  assert.equal(overlap, false, 'Tombol tambah/hapus tidak boleh menutupi kolom nominal')

  await nominalInput.click({ timeout: 5000 })
  assert.equal(await nominalInput.evaluate((el) => el === document.activeElement), true, 'Kolom nominal harus dapat diklik')
  await nominalInput.fill('650000')
  assert.equal(await nominalInput.inputValue(), '650.000', 'Nominal harus dapat diisi ulang')
  assert.equal(await page.getByLabel('Liter otomatis 2026-10-01 1', { exact: true }).innerText(), '65')
  await nominalInput.fill('700000')
  assert.equal(await nominalInput.inputValue(), '700.000', 'Nominal harus dapat diedit lagi')
  await page.getByLabel('Harga per liter 2026-10-01 1', { exact: true }).fill('14000')
  assert.equal(await page.getByLabel('Liter otomatis 2026-10-01 1', { exact: true }).innerText(), '50')

  // Transaksi baru dengan liter kosong harus tetap menyediakan bidang nominal
  // yang lebar, terlihat, dapat diklik, dan dapat diisi.
  const newModeSelect = page.getByLabel('Mode pengisian 2026-10-11 1', { exact: true })
  await newModeSelect.click()
  await page.getByRole('option', { name: 'Per Nominal', exact: true }).click()
  const emptyPriceInput = page.getByLabel('Harga per liter 2026-10-11 1', { exact: true })
  assert.equal(await emptyPriceInput.inputValue(), '')
  assert.equal(await emptyPriceInput.getAttribute('placeholder'), 'Isi harga')
  await emptyPriceInput.click()
  assert.equal(await emptyPriceInput.evaluate((el) => el === document.activeElement), true, 'Harga per liter kosong harus dapat diklik')
  const emptyNominalInput = page.getByLabel('Nominal pembelian 2026-10-11 1', { exact: true })
  const automaticLiter = page.getByLabel('Liter otomatis 2026-10-11 1', { exact: true })
  assert.equal(await automaticLiter.getAttribute('title'), 'Otomatis: nominal dibagi harga per liter')
  assert.equal(await automaticLiter.innerText(), 'Otomatis')
  assert.equal(await emptyNominalInput.inputValue(), '')
  assert.equal(await emptyNominalInput.getAttribute('placeholder'), 'Isi nominal')
  const emptyNominalLayout = await emptyNominalInput.evaluate((input) => {
    const cell = input.closest('.bbm-amount')
    const inputBox = input.getBoundingClientRect()
    const cellBox = cell.getBoundingClientRect()
    const style = getComputedStyle(input)
    return {
      width: inputBox.width,
      cellWidth: cellBox.width,
      pointerEvents: style.pointerEvents,
      visibility: style.visibility,
    }
  })
  assert(emptyNominalLayout.width >= 55, `Input nominal kosong harus cukup lebar, aktual ${emptyNominalLayout.width}px`)
  assert(emptyNominalLayout.width >= emptyNominalLayout.cellWidth * 0.55, 'Input nominal kosong harus memakai sebagian besar kolom')
  assert.equal(emptyNominalLayout.pointerEvents, 'auto')
  assert.equal(emptyNominalLayout.visibility, 'visible')
  await emptyNominalInput.click()
  assert.equal(await emptyNominalInput.evaluate((el) => el === document.activeElement), true, 'Nominal kosong harus dapat diklik')
  await emptyNominalInput.fill('500000')
  assert.equal(await emptyNominalInput.inputValue(), '500.000', 'Nominal transaksi baru harus dapat diisi')
  assert.equal(await automaticLiter.innerText(), 'Otomatis', 'Liter belum dihitung sebelum harga diisi')
  await emptyPriceInput.fill('16300')
  assert.equal(await emptyPriceInput.inputValue(), '16300', 'Harga per liter harus dapat diisi')
  assert.equal(await page.getByLabel('Liter otomatis 2026-10-11 1', { exact: true }).innerText(), '30,675')
  await emptyNominalInput.fill('750000')
  assert.equal(await emptyNominalInput.inputValue(), '750.000', 'Nominal transaksi baru harus dapat diedit lagi')

  await page.setViewportSize({ width: 390, height: 844 })
  await emptyNominalInput.scrollIntoViewIfNeeded()
  await emptyNominalInput.click()
  await emptyNominalInput.fill('800000')
  assert.equal(await emptyNominalInput.inputValue(), '800.000', 'Nominal harus tetap dapat diedit pada layar kecil')
  await page.setViewportSize({ width: 1600, height: 1100 })
  await page.getByLabel('Jenis BBM 2026-10-11 1', { exact: true }).click()
  await page.getByRole('option', { name: 'Pertalite', exact: true }).click()
  await page.getByLabel('Tempat pembelian 2026-10-11 1', { exact: true }).click()
  await page.getByRole('option', { name: 'SPBU', exact: true }).click()
  await page.getByLabel('Foto struk 1 2026-10-11', { exact: true }).setInputFiles({
    name: 'receipt.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('receipt'),
  })

  await page.getByRole('button', { name: 'Simpan laporan', exact: true }).click()
  await page.getByText('Laporan BBM tersimpan.', { exact: true }).waitFor()
  const saved = await page.evaluate(() => window.savedPayload.rows[0].purchases[0])
  assert.equal(saved.input_mode, 'nominal')
  assert.equal(saved.amount, '700000')
  assert.equal(saved.price, '14000')
  assert.equal(saved.liters, '50')

  await page.getByRole('button', { name: 'Muat ulang', exact: true }).click()
  await page.getByRole('heading', { name: /BERITA ACARA/ }).waitFor()
  await page.getByLabel('Nominal pembelian 2026-10-01 1', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('Nominal pembelian 2026-10-01 1', { exact: true }).inputValue(), '700.000')
  assert.equal(await page.getByLabel('Liter otomatis 2026-10-01 1', { exact: true }).innerText(), '50')
  assert.deepEqual(errors, [])
  console.log('BBM legacy liter to nominal edit browser check passed.')
} finally {
  await browser?.close()
  await server.close()
}
