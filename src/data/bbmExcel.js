import { purchaseTotal } from './bbmDomain.js'

const DASH = '—'
const text = (value) => String(value || '').trim() || DASH
const number = (value) => value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value)
const dayName = (date) => new Intl.DateTimeFormat('id-ID', { weekday: 'long' }).format(new Date(`${date}T12:00:00`))
const longDate = (date) => {
  if (!date) return DASH
  const parsed = new Date(`${date}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? DASH : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(parsed)
}
const safeName = (value) => String(value || 'Kendaraan').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, '-').slice(0, 60)

export function buildBbmWorkbook(XLSX, { month, periodLabel, ulpName, vehicle, calculated, details, reportDate }) {
  const data = [
    ['BERITA ACARA VERIFIKASI PEMAKAIAN BAHAN BAKAR MINYAK (BBM)'],
    ['KENDARAAN OPERASIONAL PELAYANAN TEKNIK'],
    [String(ulpName || 'ULP').toUpperCase()],
    [],
    [`Verifikasi pemakaian dan biaya BBM kendaraan operasional selama ${periodLabel}.`],
    [],
    ['Periode', periodLabel, '', 'ULP', ulpName, '', 'Jenis kendaraan', vehicle?.label || DASH],
    ['Nomor polisi', vehicle?.plate_display || DASH, '', 'Lokasi', vehicle?.location_name || DASH, '', 'Tanggal berita acara', longDate(reportDate)],
    [],
    ['No', 'Hari', 'Tanggal', 'Stand Awal', 'Stand Akhir', 'Foto Odometer', 'Liter', 'Harga/Liter', 'Jenis BBM', 'Tempat', 'Struk', 'Jumlah Harga'],
  ]
  const merges = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 11 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 11 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 11 } },
    { s: { r: 4, c: 0 }, e: { r: 4, c: 11 } },
    { s: { r: 6, c: 1 }, e: { r: 6, c: 2 } },
    { s: { r: 6, c: 4 }, e: { r: 6, c: 5 } },
    { s: { r: 6, c: 7 }, e: { r: 6, c: 11 } },
    { s: { r: 7, c: 1 }, e: { r: 7, c: 2 } },
    { s: { r: 7, c: 4 }, e: { r: 7, c: 5 } },
    { s: { r: 7, c: 7 }, e: { r: 7, c: 11 } },
  ]

  for (const [dayIndex, day] of calculated.days.entries()) {
    const purchases = day.row?.purchases?.length ? day.row.purchases : [null]
    const firstRow = data.length
    for (const [purchaseIndex, purchase] of purchases.entries()) {
      const first = purchaseIndex === 0
      data.push([
        first ? dayIndex + 1 : '',
        first ? dayName(day.date) : '',
        first ? longDate(day.date) : '',
        first ? number(day.start) : '',
        first ? number(day.end) : '',
        first ? (day.row?.photo ? 'Ada' : 'Belum ada') : '',
        purchase ? number(purchase.liters) : null,
        purchase ? number(purchase.price) : null,
        purchase ? text(purchase.fuel) : DASH,
        purchase ? text(purchase.place) : DASH,
        purchase ? (purchase.photo ? 'Ada' : 'Belum ada') : DASH,
        purchase ? purchaseTotal(purchase) : null,
      ])
    }
    if (purchases.length > 1) {
      for (let column = 0; column <= 5; column++) merges.push({
        s: { r: firstRow, c: column },
        e: { r: firstRow + purchases.length - 1, c: column },
      })
    }
  }

  const totalStart = data.length
  data.push(
    ['TOTAL KILOMETER', '', '', '', calculated.km, 'km', '', '', '', '', 'TOTAL BIAYA', calculated.total],
    ['TOTAL LITER', '', '', '', calculated.liters, 'liter', '', '', '', '', '', ''],
    ['RASIO', '', '', '', calculated.ratio, 'km/liter', '', '', '', '', '', ''],
  )
  merges.push(
    { s: { r: totalStart, c: 0 }, e: { r: totalStart, c: 3 } },
    { s: { r: totalStart, c: 6 }, e: { r: totalStart, c: 9 } },
    { s: { r: totalStart + 1, c: 0 }, e: { r: totalStart + 1, c: 3 } },
    { s: { r: totalStart + 2, c: 0 }, e: { r: totalStart + 2, c: 3 } },
  )

  data.push([], ['SAMPLING'], ['No', 'Hari', 'Tanggal', 'Hasil pemeriksaan', 'Keterangan', 'Kesimpulan'])
  const samplingTitle = totalStart + 4
  const samplingHeader = samplingTitle + 1
  merges.push({ s: { r: samplingTitle, c: 1 }, e: { r: samplingTitle, c: 11 } })
  merges.push(
    { s: { r: samplingHeader, c: 3 }, e: { r: samplingHeader, c: 5 } },
    { s: { r: samplingHeader, c: 6 }, e: { r: samplingHeader, c: 8 } },
    { s: { r: samplingHeader, c: 9 }, e: { r: samplingHeader, c: 11 } },
  )
  for (let index = 0; index < 3; index++) {
    const date = details[`sample_date_${index}`]
    const row = data.length
    data.push([
      index + 1,
      date ? dayName(date) : DASH,
      longDate(date),
      text(details[`sample_check_${index}`]), '', '',
      text(details[`sample_note_${index}`]), '', '',
      text(details[`sample_result_${index}`]), '', '',
    ])
    merges.push(
      { s: { r: row, c: 3 }, e: { r: row, c: 5 } },
      { s: { r: row, c: 6 }, e: { r: row, c: 8 } },
      { s: { r: row, c: 9 }, e: { r: row, c: 11 } },
    )
  }

  data.push(
    [],
    ['KETERANGAN', 'Pembelian sesuai transaksi pada struk. Bukti foto tetap tersimpan privat dan tidak disertakan dalam file ini.'],
    ['Tempat pembelian', text(details.purchase_note)],
    ['Nota / kuitansi', text(details.receipt_note)],
    [],
    ['Diperiksa,', '', '', '', `${text(details.city)}${reportDate ? `, ${longDate(reportDate)}` : ''}`, '', '', '', 'Mengetahui,'],
    [text(details.inspector_title), '', '', '', text(details.coordinator_title), '', '', '', text(details.manager_title)],
    [],
    [],
    [text(details.inspector_name), '', '', '', text(details.coordinator_name), '', '', '', text(details.manager_name)],
  )
  const noteRow = data.length - 9
  merges.push(
    { s: { r: noteRow, c: 1 }, e: { r: noteRow, c: 11 } },
    { s: { r: noteRow + 1, c: 1 }, e: { r: noteRow + 1, c: 11 } },
    { s: { r: noteRow + 2, c: 1 }, e: { r: noteRow + 2, c: 11 } },
  )
  for (const row of [data.length - 5, data.length - 4, data.length - 1]) {
    merges.push(
      { s: { r: row, c: 0 }, e: { r: row, c: 3 } },
      { s: { r: row, c: 4 }, e: { r: row, c: 7 } },
      { s: { r: row, c: 8 }, e: { r: row, c: 11 } },
    )
  }

  const ws = XLSX.utils.aoa_to_sheet(data)
  ws['!merges'] = merges
  ws['!cols'] = [5, 13, 19, 14, 14, 16, 12, 16, 22, 16, 14, 18].map((wch) => ({ wch }))
  ws['!rows'] = data.map((_, index) => ({ hpt: index < 3 ? 22 : index === 4 ? 28 : index === 9 || index === samplingHeader ? 30 : 20 }))
  ws['!margins'] = { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
  ws['!pageSetup'] = { orientation: 'landscape', paperSize: 9, fitToWidth: 1, fitToHeight: 0 }
  for (let row = 10; row < totalStart; row++) {
    for (const [column, format] of [[3, '#,##0.0'], [4, '#,##0.0'], [6, '#,##0.000'], [7, '#,##0.00'], [11, '#,##0.00']]) {
      const cell = ws[XLSX.utils.encode_cell({ r: row, c: column })]
      if (cell?.t === 'n') cell.z = format
    }
  }
  const totalFormats = ['#,##0.0', '#,##0.000', '#,##0.000']
  totalFormats.forEach((format, offset) => {
    const cell = ws[XLSX.utils.encode_cell({ r: totalStart + offset, c: 4 })]
    if (cell?.t === 'n') cell.z = format
  })
  if (ws[XLSX.utils.encode_cell({ r: totalStart, c: 11 })]) ws[XLSX.utils.encode_cell({ r: totalStart, c: 11 })].z = '#,##0.00'

  const wb = XLSX.utils.book_new()
  wb.Props = {
    Title: `Laporan BBM ${vehicle?.plate_display || ''} ${periodLabel}`.trim(),
    Subject: 'Berita Acara Verifikasi Pemakaian BBM',
    Author: 'Sistem Laporan Harian',
    CreatedDate: new Date(),
  }
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan BBM')
  return {
    workbook: wb,
    filename: `Laporan-BBM-${safeName(vehicle?.plate_display)}-${month}.xlsx`,
  }
}
