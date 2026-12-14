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
const excelNumberFormat = (value, maximumDigits) => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || Number.isInteger(numeric)) return '#,##0'
  const decimals = numeric.toFixed(maximumDigits).replace(/0+$/, '').split('.')[1]?.length || 0
  return decimals ? `#,##0.${'0'.repeat(decimals)}` : '#,##0'
}

export function buildBbmWorkbook(XLSX, { month, periodLabel, ulpName, vehicle, calculated, details, reportDate }) {
  const dailyGroupRow = 9
  const dailyHeaderRow = 10
  const dailyStartRow = 11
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
    ['DATA HARIAN', '', '', 'ODOMETER', '', 'BUKTI ODOMETER', 'PEMBELIAN BBM', '', '', '', 'BUKTI STRUK', 'TOTAL'],
    ['No', 'Hari', 'Tanggal', 'Stand Awal', 'Stand Akhir', 'Status', 'Liter', 'Harga/Liter', 'Jenis BBM', 'Tempat', 'Status', 'Jumlah Harga'],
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
    { s: { r: dailyGroupRow, c: 0 }, e: { r: dailyGroupRow, c: 2 } },
    { s: { r: dailyGroupRow, c: 3 }, e: { r: dailyGroupRow, c: 4 } },
    { s: { r: dailyGroupRow, c: 6 }, e: { r: dailyGroupRow, c: 9 } },
  ]

  const dailyRanges = []
  for (const [dayIndex, day] of calculated.days.entries()) {
    const purchases = day.row?.purchases?.length ? day.row.purchases : [null]
    const firstRow = data.length
    for (const [purchaseIndex, purchase] of purchases.entries()) {
      const first = purchaseIndex === 0
      data.push([
        first ? dayIndex + 1 : '',
        first ? dayName(day.date) : '',
        first ? longDate(day.date) : '',
        first && day.showStart ? number(day.start) : '',
        first ? number(day.end) : '',
        first ? (day.row?.photo ? 'Ada' : 'Belum ada') : '',
        purchase ? number(purchase.liters) : null,
        purchase ? number(purchase.price) : null,
        purchase ? `${text(purchase.fuel)}${purchase.input_mode === 'nominal' ? ' (Per Nominal)' : ''}` : DASH,
        purchase ? text(purchase.place) : DASH,
        purchase ? (purchase.photo ? 'Ada' : 'Belum ada') : DASH,
        purchase ? purchaseTotal(purchase) : null,
      ])
    }
    dailyRanges.push({ start: firstRow, end: firstRow + purchases.length - 1 })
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
  ws['!cols'] = [7, 15, 22, 16, 16, 18, 13, 18, 24, 18, 16, 20].map((wch) => ({ wch }))
  ws['!rows'] = data.map((_, index) => ({
    hpt: index < 3 ? 22
      : index === 4 ? 28
        : index === dailyGroupRow || index === dailyHeaderRow || index === samplingHeader ? 30
          : index >= samplingHeader + 1 && index <= samplingHeader + 3 ? 34
            : index >= noteRow && index <= noteRow + 2 ? 30
              : index >= dailyStartRow && index < totalStart ? 30
                : 21,
  }))
  ws['!margins'] = { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
  ws['!pageSetup'] = { orientation: 'landscape', paperSize: 9, fitToWidth: 1, fitToHeight: 0 }
  for (let row = dailyStartRow; row < totalStart; row++) {
    for (const [column, maximumDigits] of [[3, 1], [4, 1], [6, 3], [7, 2], [11, 2]]) {
      const cell = ws[XLSX.utils.encode_cell({ r: row, c: column })]
      if (cell?.t === 'n') cell.z = excelNumberFormat(cell.v, maximumDigits)
    }
  }
  const totalDigits = [1, 3, 3]
  totalDigits.forEach((maximumDigits, offset) => {
    const cell = ws[XLSX.utils.encode_cell({ r: totalStart + offset, c: 4 })]
    if (cell?.t === 'n') cell.z = excelNumberFormat(cell.v, maximumDigits)
  })
  const totalCostCell = ws[XLSX.utils.encode_cell({ r: totalStart, c: 11 })]
  if (totalCostCell?.t === 'n') totalCostCell.z = excelNumberFormat(totalCostCell.v, 2)

  const border = {
    top: { style: 'thin', color: { rgb: '7C919B' } },
    bottom: { style: 'thin', color: { rgb: '7C919B' } },
    left: { style: 'thin', color: { rgb: '7C919B' } },
    right: { style: 'thin', color: { rgb: '7C919B' } },
  }
  const ensureCell = (row, column) => {
    const address = XLSX.utils.encode_cell({ r: row, c: column })
    if (!ws[address]) ws[address] = { t: 's', v: '' }
    return ws[address]
  }
  const styleRange = (startRow, endRow, startColumn, endColumn, style) => {
    for (let row = startRow; row <= endRow; row++) {
      for (let column = startColumn; column <= endColumn; column++) ensureCell(row, column).s = style
    }
  }
  const titleStyles = [
    { font: { name: 'Arial', sz: 16, bold: true, color: { rgb: '16242B' } }, alignment: { horizontal: 'center', vertical: 'center' } },
    { font: { name: 'Arial', sz: 13, bold: true, color: { rgb: '16242B' } }, alignment: { horizontal: 'center', vertical: 'center' } },
    { font: { name: 'Arial', sz: 12, bold: true, color: { rgb: '16242B' } }, alignment: { horizontal: 'center', vertical: 'center' } },
  ]
  titleStyles.forEach((style, row) => styleRange(row, row, 0, 11, style))
  styleRange(4, 4, 0, 11, {
    font: { name: 'Arial', sz: 10, color: { rgb: '42536A' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
  })
  for (const row of [6, 7]) {
    for (const labelColumn of [0, 3, 6]) {
      ensureCell(row, labelColumn).s = {
        font: { name: 'Arial', sz: 10, bold: true, color: { rgb: '263944' } },
        fill: { patternType: 'solid', fgColor: { rgb: 'F0F3F5' } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border,
      }
      styleRange(row, row, labelColumn + 1, labelColumn === 6 ? 11 : labelColumn + 2, {
        font: { name: 'Arial', sz: 10, color: { rgb: '16242B' } },
        fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
        alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
        border,
      })
    }
  }
  styleRange(dailyGroupRow, dailyGroupRow, 0, 11, {
    font: { name: 'Arial', sz: 10, bold: true, color: { rgb: '16242B' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'DCE9ED' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border,
  })
  styleRange(dailyHeaderRow, dailyHeaderRow, 0, 11, {
    font: { name: 'Arial', sz: 10, bold: true, color: { rgb: '16242B' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'EAF2F5' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border,
  })
  for (const range of dailyRanges) {
    styleRange(range.start, range.end, 0, 11, {
      font: { name: 'Arial', sz: 9, color: { rgb: '16242B' } },
      fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border,
    })
    for (let row = range.start; row <= range.end; row++) {
      for (const column of [0, 1, 2, 3]) ensureCell(row, column).s = {
        ...ensureCell(row, column).s,
        font: { name: 'Arial', sz: 9, color: { rgb: '52616A' } },
        fill: { patternType: 'solid', fgColor: { rgb: 'F0F3F5' } },
      }
      ensureCell(row, 11).s = {
        ...ensureCell(row, 11).s,
        fill: { patternType: 'solid', fgColor: { rgb: 'F1F5F6' } },
      }
      for (const column of [3, 4, 6, 7, 11]) ensureCell(row, column).s = {
        ...ensureCell(row, column).s,
        alignment: { horizontal: 'right', vertical: 'center' },
      }
      for (const column of [8, 9]) ensureCell(row, column).s = {
        ...ensureCell(row, column).s,
        alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
      }
      for (const column of [5, 10]) {
        const cell = ensureCell(row, column)
        if (cell.v === 'Belum ada') cell.s = {
          ...cell.s,
          font: { name: 'Arial', sz: 9, color: { rgb: '7C5A13' } },
          fill: { patternType: 'solid', fgColor: { rgb: 'FFF8E8' } },
        }
        if (cell.v === 'Ada') cell.s = {
          ...cell.s,
          font: { name: 'Arial', sz: 9, color: { rgb: '1F6B41' } },
          fill: { patternType: 'solid', fgColor: { rgb: 'EDF8F1' } },
        }
      }
    }
  }
  styleRange(totalStart, totalStart + 2, 0, 11, {
    font: { name: 'Arial', sz: 10, bold: true, color: { rgb: '263944' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'EDF4F2' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border,
  })
  ensureCell(totalStart, 11).s = {
    font: { name: 'Arial', sz: 10, bold: true, color: { rgb: '263944' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'EDF4F2' } },
    alignment: { horizontal: 'right', vertical: 'center' },
    border,
  }
  styleRange(samplingTitle, samplingTitle, 1, 11, {
    font: { name: 'Arial', sz: 11, bold: true, color: { rgb: '16242B' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
    alignment: { horizontal: 'left', vertical: 'center' },
    border,
  })
  styleRange(samplingHeader, samplingHeader, 0, 11, {
    font: { name: 'Arial', sz: 10, bold: true, color: { rgb: '16242B' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'EAF2F5' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border,
  })
  styleRange(samplingHeader + 1, samplingHeader + 3, 0, 11, {
    font: { name: 'Arial', sz: 9, color: { rgb: '16242B' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
    border,
  })
  styleRange(noteRow, noteRow + 2, 0, 11, {
    font: { name: 'Arial', sz: 9, color: { rgb: '42536A' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
    border,
  })
  ensureCell(noteRow, 0).s = {
    font: { name: 'Arial', sz: 9, bold: true, color: { rgb: '16242B' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
    alignment: { horizontal: 'left', vertical: 'center' },
    border,
  }
  for (const row of [data.length - 5, data.length - 4, data.length - 1]) {
    styleRange(row, row, 0, 11, {
      font: { name: 'Arial', sz: 10, bold: row === data.length - 1, color: { rgb: '16242B' } },
      fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    })
  }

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
