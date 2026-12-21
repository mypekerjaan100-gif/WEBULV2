// Ekspor Excel lokal untuk menu Kehadiran. Struktur & warna mengikuti template
// "absensi template.xlsx" dan "formkhk.xlsx". Modul ini murni membentuk workbook
// di browser; tidak melakukan request database.

import { formatExcelDate, workdayCount } from './kehadiranDomain.js'

const FONT = 'Aptos'
const BORDER_COLOR = '7C9C94'
const TITLE_FILL = 'E7F6F9'
const HEADER_FILL = '06D6A0'

const thinBorder = { style: 'thin', color: { rgb: BORDER_COLOR } }
const border = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder }

const titleStyle = {
  font: { name: FONT, sz: 12, bold: true, color: { rgb: '0B3E46' } },
  fill: { patternType: 'solid', fgColor: { rgb: TITLE_FILL } },
  alignment: { horizontal: 'center', vertical: 'center' },
  border,
}
const monthStyle = {
  font: { name: FONT, sz: 10.5, bold: true, color: { rgb: '123F47' } },
  fill: { patternType: 'solid', fgColor: { rgb: TITLE_FILL } },
  alignment: { horizontal: 'center', vertical: 'center' },
  border,
}
const headerStyle = {
  font: { name: FONT, sz: 10, bold: true, color: { rgb: '043B2F' } },
  fill: { patternType: 'solid', fgColor: { rgb: HEADER_FILL } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border,
}
const baseCellStyle = {
  font: { name: FONT, sz: 10, color: { rgb: '172B26' } },
  fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
  alignment: { horizontal: 'center', vertical: 'center' },
  border,
}

function ensureCell(XLSX, ws, row, column) {
  const address = XLSX.utils.encode_cell({ r: row, c: column })
  if (!ws[address]) ws[address] = { t: 's', v: '' }
  return ws[address]
}

function styleRange(XLSX, ws, startRow, endRow, startColumn, endColumn, style) {
  for (let row = startRow; row <= endRow; row++) {
    for (let column = startColumn; column <= endColumn; column++) {
      ensureCell(XLSX, ws, row, column).s = style
    }
  }
}

function mergeRange(merges, r1, c1, r2, c2) {
  merges.push({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } })
}

function finishSheet(XLSX, rows, merges, cols, rowHeights) {
  const ws = XLSX.utils.aoa_to_sheet(rows)
  ws['!merges'] = merges
  ws['!cols'] = cols.map((wch) => ({ wch }))
  ws['!rows'] = rows.map((_, index) => ({ hpt: rowHeights?.[index] ?? 19 }))
  ws['!margins'] = { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
  ws['!pageSetup'] = { orientation: 'landscape', paperSize: 9, fitToWidth: 1, fitToHeight: 0 }
  return ws
}

function buildAttendanceSheet(XLSX, { groups, days, monthLabel, plan }) {
  const rows = []
  const merges = []
  const rowHeights = []
  const blocks = []
  const dayCount = days.length
  const metaCount = 7
  const gapCount = plan ? 0 : 1
  const replacementCount = plan ? 0 : dayCount
  const totalColumns = metaCount + dayCount + gapCount + replacementCount + 1
  const firstDayColumn = metaCount
  const gapColumn = firstDayColumn + dayCount
  const replacementStart = gapColumn + 1
  const workColumn = totalColumns - 1

  groups.forEach((group, groupIndex) => {
    if (groupIndex > 0) {
      rows.push([])
      rowHeights.push(8)
    }
    const titleRow = rows.length
    rows.push([plan ? group.scheduleTitle : group.title])
    merges.push({ s: { r: titleRow, c: 0 }, e: { r: titleRow, c: totalColumns - 1 } })
    rowHeights.push(24)

    const monthRow = rows.length
    rows.push([`BULAN ${monthLabel}`])
    merges.push({ s: { r: monthRow, c: 0 }, e: { r: monthRow, c: totalColumns - 1 } })
    rowHeights.push(20)

    const headerTop = rows.length
    const headerRow1 = new Array(totalColumns).fill('')
    const metaLabels = ['NO', 'Kode Unit', 'NAMA/TANGGAL', 'NIP', 'Kode Unit', 'JABATAN', 'LOKASI PENEMPATAN']
    metaLabels.forEach((label, index) => { headerRow1[index] = label })
    days.forEach((day, index) => { headerRow1[firstDayColumn + index] = day.weekday })
    if (!plan) headerRow1[replacementStart] = 'PENGGANTI HARI SAMA'
    headerRow1[workColumn] = 'HARI KERJA'
    rows.push(headerRow1)
    const headerRow2 = new Array(totalColumns).fill('')
    days.forEach((day, index) => {
      headerRow2[firstDayColumn + index] = day.day
      if (!plan) headerRow2[replacementStart + index] = day.day
    })
    rows.push(headerRow2)
    rowHeights.push(28, 22)

    for (let column = 0; column < metaCount; column++) mergeRange(merges, headerTop, column, headerTop + 1, column)
    if (!plan) {
      mergeRange(merges, headerTop, gapColumn, headerTop + 1, gapColumn)
      mergeRange(merges, headerTop, replacementStart, headerTop, replacementStart + dayCount - 1)
    }
    mergeRange(merges, headerTop, workColumn, headerTop + 1, workColumn)

    const dataStart = rows.length
    group.rows.forEach((row) => {
      const values = new Array(totalColumns).fill('')
      values[0] = row.spanRows > 0 ? row.no : ''
      values[1] = row.unitCode
      values[2] = row.name
      values[3] = row.nip
      values[4] = row.unitCode2
      values[5] = row.unit
      values[6] = row.workLocation
      const daily = plan ? row.plan : row.attendance
      days.forEach((_, index) => {
        values[firstDayColumn + index] = daily[index] || ''
        if (!plan) values[replacementStart + index] = row.replacements[index] || ''
      })
      values[workColumn] = workdayCount(daily)
      rows.push(values)
      rowHeights.push(18)
    })
    const dataEnd = rows.length - 1

    // Merge NO untuk baris shift ganda (seperti template).
    let cursor = 0
    while (cursor < group.rows.length) {
      const row = group.rows[cursor]
      if (row.spanRows > 1) mergeRange(merges, dataStart + cursor, 0, dataStart + cursor + row.spanRows - 1, 0)
      cursor += Math.max(1, row.spanRows || 1)
    }

    blocks.push({
      titleRow, monthRow, headerTop, dataStart, dataEnd, totalColumns,
      firstDayColumn, replacementStart, workColumn, gapColumn,
    })
  })

  const cols = []
  cols.push(6, 15, 27, 16, 18, 20, 24)
  for (let i = 0; i < dayCount; i++) cols.push(4.6)
  if (!plan) cols.push(2)
  if (!plan) for (let i = 0; i < dayCount; i++) cols.push(4.6)
  cols.push(10)

  const ws = finishSheet(XLSX, rows, merges, cols, rowHeights)
  for (const block of blocks) {
    styleRange(XLSX, ws, block.titleRow, block.titleRow, 0, block.totalColumns - 1, titleStyle)
    styleRange(XLSX, ws, block.monthRow, block.monthRow, 0, block.totalColumns - 1, monthStyle)
    styleRange(XLSX, ws, block.headerTop, block.headerTop + 1, 0, block.totalColumns - 1, headerStyle)
    styleRange(XLSX, ws, block.dataStart, block.dataEnd, 0, block.totalColumns - 1, baseCellStyle)
    for (let row = block.dataStart; row <= block.dataEnd; row++) {
      ensureCell(XLSX, ws, row, 0).s = { ...baseCellStyle, alignment: { horizontal: 'center', vertical: 'center' } }
      ensureCell(XLSX, ws, row, 1).s = { ...baseCellStyle, font: { name: FONT, sz: 9, color: { rgb: '365650' } }, alignment: { horizontal: 'left', vertical: 'center' } }
      ensureCell(XLSX, ws, row, 2).s = { ...baseCellStyle, font: { name: FONT, sz: 10, bold: true, color: { rgb: '0D332B' } }, alignment: { horizontal: 'left', vertical: 'center' } }
      ensureCell(XLSX, ws, row, 3).s = { ...baseCellStyle, font: { name: FONT, sz: 9, color: { rgb: '3D5550' } }, alignment: { horizontal: 'left', vertical: 'center' } }
      ensureCell(XLSX, ws, row, 4).s = { ...baseCellStyle, font: { name: FONT, sz: 9, color: { rgb: '4B635D' } }, alignment: { horizontal: 'left', vertical: 'center' } }
      ensureCell(XLSX, ws, row, 5).s = { ...baseCellStyle, font: { name: FONT, sz: 9, color: { rgb: '3D5550' } }, alignment: { horizontal: 'left', vertical: 'center' } }
      ensureCell(XLSX, ws, row, 6).s = { ...baseCellStyle, font: { name: FONT, sz: 9, bold: true, color: { rgb: '0B5A47' } }, alignment: { horizontal: 'left', vertical: 'center' } }
      const workCell = ensureCell(XLSX, ws, row, block.workColumn)
      workCell.s = { ...baseCellStyle, font: { name: FONT, sz: 10, bold: true, color: { rgb: '0B5A47' } }, fill: { patternType: 'solid', fgColor: { rgb: 'EEF9F5' } } }
      for (let column = block.firstDayColumn; column < block.firstDayColumn + dayCount; column++) {
        const cell = ensureCell(XLSX, ws, row, column)
        const code = String(cell.v ?? '')
        if (['Sakit', 'Cuti', 'Izin'].includes(code)) {
          cell.s = { ...baseCellStyle, font: { name: FONT, sz: 9, bold: true, color: { rgb: 'A13B34' } } }
        } else if (['PGC', 'PGI', 'PGS'].includes(code)) {
          cell.s = { ...baseCellStyle, font: { name: FONT, sz: 9, bold: true, color: { rgb: '1C5C9D' } } }
        }
      }
      if (!plan) {
        for (let column = block.replacementStart; column < block.replacementStart + dayCount; column++) {
          const cell = ensureCell(XLSX, ws, row, column)
          const code = String(cell.v ?? '')
          if (['PGC', 'PGI', 'PGS'].includes(code)) {
            cell.s = { ...baseCellStyle, font: { name: FONT, sz: 9, bold: true, color: { rgb: '1C5C9D' } } }
          }
        }
      }
    }
  }
  return ws
}

function buildKhkSheet(XLSX, { rows, monthLabel }) {
  const headers = [
    'NO', 'TANGGAL', 'KODE UNIT', 'Nama', 'NIP', 'Username', 'UNIT', 'Jumlah Personil', 'Sistem Operasi', 'Shift (Jam)', 'Sinyal Cico',
  ]
  const tail = [
    'Kelebihan Hari', 'KJK', 'KJK (JAM)', 'TOTAL JAM DIBAYAR', 'UPAH PER JAM', 'JUMLAH',
    'Jadwal KHK', 'KJK (JAM)', 'TOTAL JAM DIBAYAR', 'UPAH PER JAM', 'JUMLAH', 'CONTROL',
  ]
  const totalColumns = 35
  const data = []
  const merges = []
  const rowHeights = []

  const titleRow = data.length
  data.push(['KELEBIHAN HARI KERJA UP3 SINGKAWANG'])
  merges.push({ s: { r: titleRow, c: 0 }, e: { r: titleRow, c: totalColumns - 1 } })
  rowHeights.push(24)
  const monthRow = data.length
  data.push([`BULAN ${monthLabel}`])
  merges.push({ s: { r: monthRow, c: 0 }, e: { r: monthRow, c: totalColumns - 1 } })
  rowHeights.push(20)

  const headerTop = data.length
  const row1 = new Array(totalColumns).fill('')
  headers.forEach((label, index) => { row1[index] = label })
  row1[11] = 'Jam Kerja / Bulan'
  row1[15] = 'Realisasi Libur Nasional\n( 0 Hari )'
  row1[16] = 'Kelebihan Hari Kerja'
  row1[19] = 'Kekurangan Hari Kerja'
  tail.forEach((label, index) => { row1[23 + index] = label })
  data.push(row1)
  const row2 = new Array(totalColumns).fill('')
  row2[11] = 'Seharusnya'
  row2[13] = 'Absensi'
  data.push(row2)
  const row3 = new Array(totalColumns).fill('')
  row3[11] = 'Hari'; row3[12] = 'Jam'; row3[13] = 'Hari'; row3[14] = 'Jam'
  row3[15] = 'Hari'
  row3[16] = 'Ganti Sakit'; row3[17] = 'Ganti Izin'; row3[18] = 'Ganti Cuti'
  row3[19] = 'Sakit'; row3[20] = 'Cuti'; row3[21] = 'Ijin'; row3[22] = 'TOTAL'
  data.push(row3)
  rowHeights.push(34, 22, 22)

  for (let column = 0; column <= 10; column++) mergeRange(merges, headerTop, column, headerTop + 2, column)
  mergeRange(merges, headerTop, 11, headerTop, 14)
  mergeRange(merges, headerTop + 1, 11, headerTop + 1, 12)
  mergeRange(merges, headerTop + 1, 13, headerTop + 1, 14)
  mergeRange(merges, headerTop, 15, headerTop + 1, 15)
  mergeRange(merges, headerTop, 16, headerTop + 1, 18)
  mergeRange(merges, headerTop, 19, headerTop + 1, 22)
  for (let column = 23; column < totalColumns; column++) mergeRange(merges, headerTop, column, headerTop + 2, column)

  const dataStart = data.length
  for (const row of rows) {
    const result = row.result
    data.push([
      row.no,
      formatExcelDate(row.date),
      row.unitCode,
      row.name,
      row.nip,
      row.username,
      row.unit,
      row.personnelCount,
      row.os,
      row.shiftHours,
      row.cico,
      result.stdDays,
      result.stdHours,
      result.attDays,
      result.attHours,
      result.nationalHolidayDays,
      result.pgs,
      result.pgi,
      result.pgc,
      result.sick,
      result.leave,
      result.permit,
      result.totalAbsence,
      result.excessDays,
      '',
      result.kjkHours,
      '',
      '',
      '',
      result.scheduleKhkDays,
      result.scheduleKjkHours,
      '',
      '',
      '',
      result.control,
    ])
    rowHeights.push(18)
  }
  const dataEnd = data.length - 1

  const cols = [5, 11, 16, 26, 15, 22, 20, 9, 9, 8, 8, 8, 7, 8, 7, 10, 9, 9, 9, 7, 7, 7, 7, 9, 7, 8, 10, 12, 14, 9, 8, 10, 12, 14, 9]
  const ws = finishSheet(XLSX, data, merges, cols, rowHeights)
  styleRange(XLSX, ws, titleRow, titleRow, 0, totalColumns - 1, titleStyle)
  styleRange(XLSX, ws, monthRow, monthRow, 0, totalColumns - 1, monthStyle)
  styleRange(XLSX, ws, headerTop, headerTop + 2, 0, totalColumns - 1, headerStyle)
  if (dataEnd >= dataStart) {
    styleRange(XLSX, ws, dataStart, dataEnd, 0, totalColumns - 1, baseCellStyle)
    for (let row = dataStart; row <= dataEnd; row++) {
      for (const column of [0, 1, 2, 3, 4, 5, 6]) {
        ensureCell(XLSX, ws, row, column).s = {
          ...baseCellStyle,
          alignment: { horizontal: column >= 3 && column <= 6 ? 'left' : 'center', vertical: 'center' },
        }
      }
      for (const column of [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 29, 30]) {
        ensureCell(XLSX, ws, row, column).s = { ...baseCellStyle, alignment: { horizontal: 'right', vertical: 'center' } }
      }
      for (const column of [26, 27, 28, 31, 32, 33]) {
        ensureCell(XLSX, ws, row, column).s = {
          ...baseCellStyle,
          font: { name: FONT, sz: 10, color: { rgb: '9AAC9F' } },
          alignment: { horizontal: 'right', vertical: 'center' },
        }
      }
      for (const column of [23, 29]) {
        const cell = ensureCell(XLSX, ws, row, column)
        if (cell.t === 'n') cell.z = '0.0'
        if (Number(cell.v) > 0) cell.s = { ...cell.s, font: { name: FONT, sz: 10, bold: true, color: { rgb: '075F49' } }, fill: { patternType: 'solid', fgColor: { rgb: 'EEF9F5' } } }
      }
      for (const column of [25, 26, 30, 31]) {
        const cell = ensureCell(XLSX, ws, row, column)
        if (cell.t === 'n') cell.z = '0.0'
      }
      ensureCell(XLSX, ws, row, 34).s = { ...baseCellStyle, font: { name: FONT, sz: 10, bold: true, color: { rgb: '0A5D49' } }, fill: { patternType: 'solid', fgColor: { rgb: 'F1FAF6' } } }
    }
  }
  return ws
}

export function buildKehadiranWorkbook(XLSX, { tab, month, monthLabel, days, groups, khkRows, accessLabel }) {
  const workbook = XLSX.utils.book_new()
  workbook.Props = {
    Title: `Kehadiran ${tab} - ${monthLabel}`,
    Subject: `Kehadiran ${accessLabel || 'UP3 Singkawang'}`,
    Author: 'Aplikasi Pelayanan Teknik',
    CreatedDate: new Date(),
  }
  let sheetName
  let filename
  if (tab === 'khk') {
    sheetName = '11. FORM KHK'
    const ws = buildKhkSheet(XLSX, { rows: khkRows, monthLabel })
    XLSX.utils.book_append_sheet(workbook, ws, sheetName)
    filename = `Form-KHK-${monthLabel.replace(/\s+/g, '-')}.xlsx`
  } else if (tab === 'jadwal') {
    sheetName = 'JADWAL PIKET'
    const ws = buildAttendanceSheet(XLSX, { groups, days, monthLabel, plan: true })
    XLSX.utils.book_append_sheet(workbook, ws, sheetName)
    filename = `Jadwal-Piket-${monthLabel.replace(/\s+/g, '-')}.xlsx`
  } else {
    sheetName = '11. ABSENSI'
    const ws = buildAttendanceSheet(XLSX, { groups, days, monthLabel, plan: false })
    XLSX.utils.book_append_sheet(workbook, ws, sheetName)
    filename = `Absensi-Piket-${monthLabel.replace(/\s+/g, '-')}.xlsx`
  }
  return { workbook, filename, sheetName, month }
}
