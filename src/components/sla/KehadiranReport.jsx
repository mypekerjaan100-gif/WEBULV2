import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../Icon.jsx'
import { ConfirmationDialog } from '../ui/Primitives.jsx'
import { KEHADIRAN_DEMO_GROUPS, KEHADIRAN_PERIOD } from '../../data/kehadiranDemoData.js'
import {
  KEHADIRAN_ABSENCE_CODES,
  KEHADIRAN_CODE_INFO,
  KEHADIRAN_REPLACEMENT_CODES,
  KEHADIRAN_SHIFT_CODES,
  canEditGroup,
  cloneKehadiranGroups,
  computeGroupKhkRows,
  filterGroupRows,
  filterKhkRows,
  formatExcelDate,
  formatKehadiranDecimal,
  formatKehadiranNumber,
  formatKehadiranRupiah,
  formatMonthLabel,
  monthDayHeaders,
  restoreKehadiranGroups,
  serializeKehadiranState,
  summarizeKhkRows,
  visibleGroupsForAccess,
  workdayCount,
} from '../../data/kehadiranDomain.js'
import './KehadiranReport.css'

const STORAGE_KEY = 'kehadiran-local-v1'

const TABS = [
  { id: 'jadwal', label: 'Jadwal', icon: 'calendar' },
  { id: 'absensi', label: 'Absensi', icon: 'check-circle' },
  { id: 'khk', label: 'KHK', icon: 'chart-bar' },
]

const ROLE_INFO = {
  super: { label: 'Super Admin', helper: 'Akses penuh seluruh kelompok' },
  'admin-up3': { label: 'Admin UP3', helper: 'Kelola Koordinator, Admin & Operator BS · lihat ULP' },
  'admin-ulp': { label: 'Admin ULP', helper: 'Kelola unit ULP sendiri' },
}

const KHK_COLUMNS = [
  42, 82, 112, 180, 112, 158, 148, 64, 66, 56, 60,
  54, 50, 56, 50, 64, 60, 60, 60, 50, 50, 50, 52,
  60, 50, 58, 64, 88, 104, 58, 58, 64, 88, 104, 64,
]

const KHK_HEADER_CELLS = ['NO', 'TANGGAL', 'KODE UNIT', 'Nama', 'NIP', 'Username', 'UNIT', 'Jumlah Personil', 'Sistem Operasi', 'Shift (Jam)', 'Sinyal Cico']
const KHK_TAIL_HEADERS = ['Kelebihan Hari', 'KJK', 'KJK (JAM)', 'TOTAL JAM DIBAYAR', 'UPAH PER JAM', 'JUMLAH', 'Jadwal KHK', 'KJK (JAM)', 'TOTAL JAM DIBAYAR', 'UPAH PER JAM', 'JUMLAH', 'CONTROL']

function loadGroups(storageKey) {
  try {
    if (typeof window === 'undefined') return cloneKehadiranGroups(KEHADIRAN_DEMO_GROUPS)
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return cloneKehadiranGroups(KEHADIRAN_DEMO_GROUPS)
    return restoreKehadiranGroups(KEHADIRAN_DEMO_GROUPS, JSON.parse(raw))
  } catch {
    return cloneKehadiranGroups(KEHADIRAN_DEMO_GROUPS)
  }
}

function codeTone(code) {
  if (!code) return 'empty'
  if (code === 'P') return 'p'
  if (code === 'S') return 's'
  if (code === 'M') return 'm'
  if (code === 'SP') return 'sp'
  if (code === 'L') return 'l'
  if (['Sakit', 'Cuti', 'Izin'].includes(code)) return 'absence'
  if (['PGC', 'PGI', 'PGS'].includes(code)) return 'replacement'
  return 'plain'
}

function openEditorFromEvent(event, onOpen, payload) {
  const rect = event.currentTarget.getBoundingClientRect()
  onOpen?.({
    ...payload,
    anchor: {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    },
  })
}

const AttendanceGroupTable = memo(function AttendanceGroupTable({ group, mode, days, monthLabel, editable, query, onOpenEditor }) {
  const isPlan = mode === 'plan'
  const rows = filterGroupRows(group, query)
  const metaCols = 6
  const gapCols = isPlan ? 0 : 1
  const replacementCols = isPlan ? 0 : days.length
  const totalCols = metaCols + days.length + gapCols + replacementCols + 1
  const openEditor = (event, row, kind, dayIndex, day) => {
    if (!editable) return
    const payload = {
      groupId: group.id,
      rowId: row.id,
      kind,
      dayIndex,
      day: days[dayIndex]?.day ?? day,
      name: row.name,
      currentCode: (kind === 'plan' ? row.plan : kind === 'attendance' ? row.attendance : row.replacements)[dayIndex] || '',
    }
    openEditorFromEvent(event, onOpenEditor, payload)
  }
  const onCellKeyDown = (event, row, kind, dayIndex, day) => {
    if (!editable) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openEditor(event, row, kind, dayIndex, day)
    }
  }
  const renderCodeCell = (row, kind, dayIndex, day, code, replacement = false) => (
    <td
      key={`${row.id}-${kind}-${dayIndex}`}
      className={`kh-code-cell kh-code-${codeTone(code)}${editable ? ' is-editable' : ''}${replacement ? ' kh-replacement-cell' : ''}`}
      data-kh-cell="true"
      data-group={group.id}
      data-row={row.id}
      data-kind={kind}
      data-day={dayIndex + 1}
      data-code={code}
      role={editable ? 'button' : undefined}
      tabIndex={editable ? 0 : undefined}
      aria-label={`${row.name}, ${day.day} ${monthLabel}: ${code || 'kosong'}${editable ? '. Klik untuk ubah.' : ''}`}
      title={editable ? 'Klik untuk ubah' : 'Hanya dapat dilihat'}
      onClick={(event) => openEditor(event, row, kind, dayIndex, day.day)}
      onKeyDown={(event) => onCellKeyDown(event, row, kind, dayIndex, day.day)}
    >
      {code}
    </td>
  )
  return (
    <table className={`kh-grid-table kh-attendance-table${isPlan ? ' kh-plan-table' : ''}`}>
      <colgroup>
        <col style={{ width: 42 }} />
        <col style={{ width: 104 }} />
        <col style={{ width: 190 }} />
        <col style={{ width: 114 }} />
        <col style={{ width: 130 }} />
        <col style={{ width: 148 }} />
        {days.map((day) => <col key={`d-${day.day}`} style={{ width: 36 }} />)}
        {!isPlan && <col style={{ width: 12 }} />}
        {!isPlan && days.map((day) => <col key={`r-${day.day}`} style={{ width: 36 }} />)}
        <col style={{ width: 76 }} />
      </colgroup>
      <thead>
        <tr className="kh-title-row">
          <th colSpan={totalCols}><span className="kh-title-text">{isPlan ? group.scheduleTitle : group.title}</span></th>
        </tr>
        <tr className="kh-month-row">
          <th colSpan={totalCols}><span className="kh-title-text">BULAN {monthLabel}</span></th>
        </tr>
        <tr className="kh-head-main">
          <th rowSpan={2} className="kh-stick kh-stick-1">NO</th>
          <th rowSpan={2} className="kh-stick kh-stick-2">Kode Unit</th>
          <th rowSpan={2} className="kh-stick kh-stick-3">NAMA/TANGGAL</th>
          <th rowSpan={2}>NIP</th>
          <th rowSpan={2}>Kode Unit</th>
          <th rowSpan={2}>UNIT</th>
          {days.map((day) => <th key={`head-w-${day.day}`}>{day.weekday}</th>)}
          {!isPlan && <th rowSpan={2} className="kh-col-gap" aria-hidden="true" />}
          {!isPlan && <th colSpan={days.length} className="kh-head-replacement">PENGGANTI HARI SAMA</th>}
          <th rowSpan={2} className="kh-head-work">HARI KERJA</th>
        </tr>
        <tr className="kh-head-days">
          {days.map((day) => <th key={`head-d-${day.day}`}>{day.day}</th>)}
          {!isPlan && days.map((day) => <th key={`head-rd-${day.day}`}>{day.day}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const daily = isPlan ? row.plan : row.attendance
          const kind = isPlan ? 'plan' : 'attendance'
          return (
            <tr key={row.id} className={row.spanRows === 0 ? 'kh-continuation-row' : undefined}>
              {row.spanRows > 0 && (
                <td rowSpan={row.spanRows} className="kh-stick kh-stick-1 kh-no">{row.no}</td>
              )}
              <td className="kh-stick kh-stick-2 kh-unit-code">{row.unitCode}</td>
              <td className="kh-stick kh-stick-3 kh-name">{row.name}</td>
              <td className="kh-nip">{row.nip}</td>
              <td className="kh-unit-code-2">{row.unitCode2}</td>
              <td className="kh-unit">{row.unit}</td>
              {days.map((day, index) => renderCodeCell(row, kind, index, day, daily[index] || ''))}
              {!isPlan && <td className="kh-col-gap" aria-hidden="true" />}
              {!isPlan && days.map((day, index) => renderCodeCell(row, 'replacements', index, day, row.replacements[index] || '', true))}
              <td className="kh-work-total">{workdayCount(daily)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
})

function KhkTable({ rows, monthLabel }) {
  return (
    <table className="kh-grid-table kh-khk-table">
      <colgroup>
        {KHK_COLUMNS.map((width, index) => <col key={index} style={{ width }} />)}
      </colgroup>
      <thead>
        <tr className="kh-title-row kh-khk-title">
          <th colSpan={KHK_COLUMNS.length}><span className="kh-title-text">KELEBIHAN HARI KERJA UP3 SINGKAWANG</span></th>
        </tr>
        <tr className="kh-month-row">
          <th colSpan={KHK_COLUMNS.length}><span className="kh-title-text">BULAN {monthLabel}</span></th>
        </tr>
        <tr className="kh-head-main kh-khk-head-1">
          {KHK_HEADER_CELLS.slice(0, 4).map((label, index) => (
            <th key={label} rowSpan={3} className={`kh-stick kh-stick-${index + 1}`}>{label}</th>
          ))}
          {KHK_HEADER_CELLS.slice(4).map((label) => <th key={label} rowSpan={3}>{label}</th>)}
          <th colSpan={4}>Jam Kerja / Bulan</th>
          <th rowSpan={2}>Realisasi Libur Nasional<br />( 0 Hari )</th>
          <th colSpan={3} rowSpan={2}>Kelebihan Hari Kerja</th>
          <th colSpan={4} rowSpan={2}>Kekurangan Hari Kerja</th>
          {KHK_TAIL_HEADERS.map((label, index) => <th key={`${label}-${index}`} rowSpan={3}>{label}</th>)}
        </tr>
        <tr className="kh-head-sub kh-khk-head-2">
          <th colSpan={2}>Seharusnya</th>
          <th colSpan={2}>Absensi</th>
        </tr>
        <tr className="kh-head-days kh-khk-head-3">
          <th>Hari</th><th>Jam</th><th>Hari</th><th>Jam</th>
          <th>Hari</th>
          <th>Ganti Sakit</th><th>Ganti Izin</th><th>Ganti Cuti</th>
          <th>Sakit</th><th>Cuti</th><th>Ijin</th><th>TOTAL</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr><td colSpan={KHK_COLUMNS.length} className="kh-empty-row">Tidak ada data KHK untuk pilihan ini.</td></tr>
        ) : rows.map((row) => {
          const result = row.result
          return (
            <tr key={row.key} data-khk-person={row.key} data-group={row.groupId}>
              <td className="kh-stick kh-stick-1 kh-no">{row.no}</td>
              <td className="kh-stick kh-stick-2 kh-center">{formatExcelDate(row.date)}</td>
              <td className="kh-stick kh-stick-3 kh-unit-code">{row.unitCode}</td>
              <td className="kh-stick kh-stick-4 kh-name">{row.name}</td>
              <td className="kh-nip">{row.nip}</td>
              <td className="kh-username">{row.username}</td>
              <td className="kh-unit">{row.unit}</td>
              <td className="kh-num">{row.personnelCount}</td>
              <td className="kh-num">{row.os}</td>
              <td className="kh-num">{row.shiftHours}</td>
              <td className="kh-center">{row.cico}</td>
              <td className="kh-num">{result.stdDays}</td>
              <td className="kh-num">{formatKehadiranNumber(result.stdHours)}</td>
              <td className="kh-num">{result.attDays}</td>
              <td className="kh-num">{formatKehadiranNumber(result.attHours)}</td>
              <td className="kh-num">{result.nationalHolidayDays}</td>
              <td className="kh-num">{result.pgs}</td>
              <td className="kh-num">{result.pgi}</td>
              <td className="kh-num">{result.pgc}</td>
              <td className="kh-num">{result.sick}</td>
              <td className="kh-num">{result.leave}</td>
              <td className="kh-num">{result.permit}</td>
              <td className="kh-num">{result.totalAbsence}</td>
              <td className={`kh-num${result.excessDays > 0 ? ' is-positive' : ' is-zero'}`}>{formatKehadiranDecimal(result.excessDays)}</td>
              <td className="kh-num">—</td>
              <td className="kh-num">{formatKehadiranDecimal(result.kjkHours)}</td>
              <td className="kh-num">{formatKehadiranDecimal(result.paidHours)}</td>
              <td className="kh-num" title={Number(row.rate).toLocaleString('id-ID', { maximumFractionDigits: 4 })}>{formatKehadiranNumber(row.rate, { maximumFractionDigits: 0 })}</td>
              <td className="kh-num kh-amount" title={Number(result.amount).toLocaleString('id-ID', { maximumFractionDigits: 2 })}>{formatKehadiranNumber(result.amount, { maximumFractionDigits: 0 })}</td>
              <td className={`kh-num${result.scheduleKhkDays > 0 ? ' is-positive' : ' is-zero'}`}>{formatKehadiranDecimal(result.scheduleKhkDays)}</td>
              <td className="kh-num">{formatKehadiranDecimal(result.scheduleKjkHours)}</td>
              <td className="kh-num">{formatKehadiranDecimal(result.schedulePaidHours)}</td>
              <td className="kh-num">{formatKehadiranNumber(result.scheduleRate, { maximumFractionDigits: 0 })}</td>
              <td className="kh-num kh-amount">{formatKehadiranNumber(result.scheduleAmount, { maximumFractionDigits: 0 })}</td>
              <td className="kh-center kh-control-cell">{result.control}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function CellEditor({ editor, days, monthLabel, onChoose, onClose }) {
  const style = useMemo(() => {
    if (typeof window === 'undefined') return {}
    const width = editor.kind === 'attendance' ? 304 : 236
    const margin = 8
    const left = Math.min(Math.max(margin, editor.anchor.left + editor.anchor.width / 2 - width / 2), window.innerWidth - width - margin)
    const estimatedHeight = editor.kind === 'attendance' ? 286 : editor.kind === 'replacements' ? 236 : 172
    let top = editor.anchor.bottom + 6
    if (top + estimatedHeight > window.innerHeight - margin) {
      top = Math.max(margin, editor.anchor.top - estimatedHeight - 6)
    }
    return { left, top, width }
  }, [editor])

  useEffect(() => {
    const onPointerDown = (event) => {
      if (event.target?.closest?.('.kh-cell-editor')) return
      if (event.target?.closest?.('[data-kh-cell]')) return
      onClose()
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const dayInfo = days[editor.dayIndex]
  const sections = editor.kind === 'plan'
    ? [{ label: 'Shift', codes: KEHADIRAN_SHIFT_CODES }]
    : editor.kind === 'replacements'
      ? [{ label: 'Pengganti', codes: KEHADIRAN_REPLACEMENT_CODES }]
      : [
        { label: 'Shift', codes: KEHADIRAN_SHIFT_CODES },
        { label: 'Keterangan', codes: KEHADIRAN_ABSENCE_CODES },
      ]
  const current = editor.currentCode || ''
  return createPortal(
    <div
      className="kh-cell-editor"
      style={style}
      role="dialog"
      aria-label={`Ubah ${editor.name} tanggal ${editor.day}`}
    >
      <div className="kh-cell-editor-head">
        <div>
          <strong>{editor.name}</strong>
          <span>{dayInfo ? `${dayInfo.weekday}, ${dayInfo.day} ${monthLabel}` : `${editor.day}`}</span>
        </div>
        <button type="button" className="kh-cell-editor-close" aria-label="Tutup editor" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      {sections.map((section) => (
        <div key={section.label} className="kh-cell-editor-section">
          <span className="kh-cell-editor-label">{section.label}</span>
          <div className={`kh-cell-editor-options${section.codes.length <= 3 ? ' is-compact' : ''}`}>
            {section.codes.map((code) => {
              const info = KEHADIRAN_CODE_INFO[code]
              return (
                <button
                  key={code}
                  type="button"
                  className={`kh-cell-option${current === code ? ' is-current' : ''}`}
                  aria-label={`Pilih ${code}`}
                  aria-pressed={current === code}
                  onClick={() => onChoose(code)}
                >
                  <strong>{code}</strong>
                  <span>{info?.label ?? ''}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
      <button type="button" className="kh-cell-clear" aria-label="Pilih kosong" data-kh-option="__clear__" onClick={() => onChoose('')}>
        <Icon name="x-circle" size={14} /> Kosongkan sel
      </button>
    </div>,
    document.body,
  )
}

export default function KehadiranReport({
  accessRole = 'super',
  ownUnitId = null,
  previewActive = false,
  storageKey = STORAGE_KEY,
  defaultTab = 'absensi',
  onEditorStateChange,
}) {
  const [groups, setGroups] = useState(() => loadGroups(storageKey))
  const [tab, setTab] = useState(defaultTab)
  const [groupFilter, setGroupFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [editor, setEditor] = useState(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState(null)
  const scrollRef = useRef(null)
  const days = useMemo(() => monthDayHeaders(KEHADIRAN_PERIOD.month), [])
  const monthLabel = KEHADIRAN_PERIOD.label

  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(storageKey, JSON.stringify(serializeKehadiranState(groups)))
      }
    } catch {
      // Prototipe lokal tetap berjalan meski localStorage dibatasi browser.
    }
  }, [groups, storageKey])

  useEffect(() => {
    onEditorStateChange?.({ dirty: false, busy: false })
  }, [onEditorStateChange])

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const visibleGroups = useMemo(
    () => visibleGroupsForAccess(groups, accessRole, ownUnitId),
    [groups, accessRole, ownUnitId],
  )
  const effectiveGroupFilter = useMemo(() => {
    if (visibleGroups.length === 1) return visibleGroups[0].id
    if (groupFilter !== 'all' && visibleGroups.some((group) => group.id === groupFilter)) return groupFilter
    return 'all'
  }, [groupFilter, visibleGroups])
  const scopedGroups = useMemo(
    () => visibleGroups.filter((group) => effectiveGroupFilter === 'all' || group.id === effectiveGroupFilter),
    [effectiveGroupFilter, visibleGroups],
  )
  const displayGroups = useMemo(
    () => scopedGroups.filter((group) => !query.trim() || filterGroupRows(group, query).length > 0),
    [query, scopedGroups],
  )
  const khkBaseRows = useMemo(
    () => scopedGroups.flatMap((group) => computeGroupKhkRows(group)).sort((a, b) => a.no - b.no),
    [scopedGroups],
  )
  const khkRows = useMemo(() => filterKhkRows(khkBaseRows, query), [khkBaseRows, query])
  const khkSummary = useMemo(() => summarizeKhkRows(khkBaseRows), [khkBaseRows])
  const roleInfo = ROLE_INFO[accessRole] ?? ROLE_INFO.super
  const ownUnitName = accessRole === 'admin-ulp'
    ? visibleGroups[0]?.unitName ?? 'ULP'
    : null

  const openEditor = useCallback((payload) => {
    setEditor(payload)
  }, [])
  const closeEditor = useCallback(() => setEditor(null), [])
  const handleChoose = useCallback((code) => {
    if (!editor) return
    const { groupId, rowId, kind, dayIndex } = editor
    setGroups((current) => current.map((group) => {
      if (group.id !== groupId) return group
      return {
        ...group,
        rows: group.rows.map((row) => {
          if (row.id !== rowId) return row
          const currentValues = row[kind] || []
          return {
            ...row,
            [kind]: currentValues.map((value, index) => (index === dayIndex ? code : value)),
          }
        }),
      }
    }))
    setEditor(null)
  }, [editor])

  const handleTabChange = (nextTab) => {
    setTab(nextTab)
    setEditor(null)
  }
  const scrollSheetToTop = () => {
    if (!scrollRef.current) return
    scrollRef.current.scrollTop = 0
    scrollRef.current.scrollLeft = 0
  }
  const handleTabClick = (nextTab) => {
    handleTabChange(nextTab)
    scrollSheetToTop()
  }

  const handleReset = () => {
    setGroups(cloneKehadiranGroups(KEHADIRAN_DEMO_GROUPS))
    setGroupFilter('all')
    setQuery('')
    setEditor(null)
    setResetOpen(false)
    setNotice({ tone: 'success', message: 'Data contoh lokal dikembalikan ke kondisi awal.' })
  }

  const handleExport = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const spreadsheetModule = await import('xlsx-js-style')
      const XLSX = spreadsheetModule.default || spreadsheetModule
      const { buildKehadiranWorkbook } = await import('../../data/kehadiranExcel.js')
      const exportGroups = scopedGroups
        .map((group) => ({ ...group, rows: filterGroupRows(group, query) }))
        .filter((group) => group.rows.length > 0)
      const { workbook, filename } = buildKehadiranWorkbook(XLSX, {
        tab,
        month: KEHADIRAN_PERIOD.month,
        monthLabel,
        days,
        groups: exportGroups,
        khkRows,
        accessLabel: roleInfo.label + (ownUnitName ? ` — ${ownUnitName}` : ''),
      })
      XLSX.writeFile(workbook, filename, { compression: true })
      setNotice({ tone: 'success', message: `File Excel ${tab === 'jadwal' ? 'Jadwal' : tab === 'absensi' ? 'Absensi' : 'KHK'} berhasil dibuat.` })
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'File Excel belum dapat dibuat. Silakan coba lagi.' })
    } finally {
      setExporting(false)
    }
  }

  const totalVisiblePeople = useMemo(
    () => displayGroups.reduce((total, group) => total + new Set(group.rows.map((row) => row.personId)).size, 0),
    [displayGroups],
  )
  const totalVisibleRows = useMemo(
    () => displayGroups.reduce((total, group) => total + filterGroupRows(group, query).length, 0),
    [displayGroups, query],
  )
  const totalKhkPeople = khkSummary.people
  const sheetFileLabel = tab === 'jadwal' ? 'Jadwal Piket' : tab === 'absensi' ? '11. ABSENSI' : '11. FORM KHK'
  const sheetMetaLabel = tab === 'khk'
    ? `${totalKhkPeople} petugas · ${formatMonthLabel(KEHADIRAN_PERIOD.month)}`
    : `${totalVisiblePeople} petugas · ${totalVisibleRows} baris · ${days.length} hari`
  const canPickGroup = visibleGroups.length > 1

  return (
    <section className="kh-module" aria-label="Kehadiran">
      <div className="kh-hero">
        <div className="kh-hero-copy">
          <span className="kh-kicker">Operasional Pelayanan Teknik</span>
          <h2>Kehadiran</h2>
          <p>Jadwal piket, realisasi absensi, dan perhitungan kelebihan hari kerja (KHK) — UP3 Singkawang.</p>
        </div>
        <div className="kh-hero-badges">
          <span className="kh-role-badge" title={roleInfo.helper}>
            <Icon name="shield" size={14} />
            <span>
              <strong>{roleInfo.label}{ownUnitName ? ` · ${ownUnitName}` : ''}</strong>
              <small>{roleInfo.helper}</small>
            </span>
          </span>
          <span className="kh-local-badge" title="Prototipe lokal: data contoh tersimpan di browser ini, tidak terhubung ke database.">
            <Icon name="lock" size={12} /> Data lokal · belum ke database
          </span>
        </div>
      </div>

      <div className="kh-tabs-line">
        <div className="kh-tabs" role="tablist" aria-label="Tab Kehadiran">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`kh-tab-${item.id}`}
              aria-selected={tab === item.id}
              aria-controls={`kh-panel-${item.id}`}
              className={`kh-tab${tab === item.id ? ' is-active' : ''}`}
              onClick={() => handleTabClick(item.id)}
            >
              <Icon name={item.icon} size={15} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
        <div className="kh-tabs-note">
          {previewActive ? (
            <span className="kh-readonly-chip"><Icon name="lock" size={12} /> Mode pratinjau · hanya lihat</span>
          ) : (
            <span className="kh-autosave-chip"><Icon name="check-circle" size={13} /> Tersimpan otomatis di perangkat ini</span>
          )}
          {!previewActive && (
            <button type="button" className="kh-reset-button" onClick={() => setResetOpen(true)}>
              <Icon name="refresh-cw" size={13} /> Reset data contoh
            </button>
          )}
        </div>
      </div>

      <div className="kh-filter-bar">
        <label className="kh-control">
          <span>Bulan</span>
          <select aria-label="Pilih bulan" value={KEHADIRAN_PERIOD.month} onChange={() => {}}>
            <option value={KEHADIRAN_PERIOD.month}>{formatMonthLabel(KEHADIRAN_PERIOD.month)}</option>
          </select>
        </label>
        <label className="kh-control kh-control-group">
          <span>Kelompok / Unit</span>
          <select
            aria-label="Pilih kelompok"
            value={effectiveGroupFilter}
            disabled={!canPickGroup}
            onChange={(event) => { setGroupFilter(event.target.value); setEditor(null); scrollSheetToTop() }}
          >
            {canPickGroup && <option value="all">Semua kelompok ({visibleGroups.length})</option>}
            {visibleGroups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.shortTitle}{accessRole === 'admin-up3' && group.manageScope !== 'up3' ? ' (lihat saja)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="kh-search-control">
          <span>Cari petugas</span>
          <span className="kh-search-input">
            <Icon name="search" size={14} />
            <input
              aria-label="Cari petugas"
              type="search"
              value={query}
              placeholder="Nama, NIP, atau unit..."
              onChange={(event) => { setQuery(event.target.value); setEditor(null) }}
            />
          </span>
        </label>
        <div className="kh-filter-actions">
          <button type="button" className="kh-export-button" onClick={handleExport} disabled={exporting}>
            <Icon name="download" size={14} /> {exporting ? 'Menyiapkan...' : 'Ekspor Excel'}
          </button>
        </div>
      </div>

      {notice && (
        <div className={`kh-notice is-${notice.tone}`} role="status">
          <Icon name={notice.tone === 'error' ? 'alert-triangle' : 'check-circle'} size={14} />
          <span>{notice.message}</span>
        </div>
      )}

      {tab === 'khk' && (
        <div className="kh-stats" aria-label="Ringkasan KHK">
          <div className="kh-stat">
            <span>Petugas KHK</span>
            <strong>{khkSummary.people}</strong>
            <small>{scopedGroups.length} kelompok · PGC {khkSummary.pgc} · PGS {khkSummary.pgs} · PGI {khkSummary.pgi}</small>
          </div>
          <div className="kh-stat">
            <span>Kelebihan Hari Kerja</span>
            <strong>{formatKehadiranDecimal(khkSummary.excessDays)} <em>hari</em></strong>
            <small>Hanya PGC yang menambah KHK</small>
          </div>
          <div className="kh-stat">
            <span>Jadwal KHK</span>
            <strong>{formatKehadiranDecimal(khkSummary.scheduleKhkDays)} <em>hari</em></strong>
            <small>Rumus Form KHK · Sakit/Cuti/Izin 1 jam/hari</small>
          </div>
          <div className="kh-stat">
            <span>Jumlah KHK</span>
            <strong>{formatKehadiranRupiah(khkSummary.amount)}</strong>
            <small>Estimasi dari upah per jam contoh</small>
          </div>
        </div>
      )}

      <div className={`kh-sheet-card${tab === 'khk' ? ' is-khk' : ''}`}>
        <div className="kh-sheet-bar">
          <div className="kh-sheet-bar-left">
            <span className="kh-sheet-file"><Icon name="file-text" size={14} /> {sheetFileLabel}</span>
            <span className="kh-sheet-meta">{sheetMetaLabel}</span>
          </div>
          <div className="kh-sheet-bar-right">
            {tab !== 'khk' ? (
              <div className="kh-legend" aria-label="Legenda kode">
                <span><i className="kh-legend-dot is-p" />P</span>
                <span><i className="kh-legend-dot is-s" />S</span>
                <span><i className="kh-legend-dot is-m" />M</span>
                <span><i className="kh-legend-dot is-sp" />SP</span>
                <span><i className="kh-legend-dot is-l" />L</span>
                <span><i className="kh-legend-dot is-absence" />Sakit/Cuti/Izin</span>
                <span><i className="kh-legend-dot is-replacement" />PGC/PGI/PGS</span>
              </div>
            ) : (
              <span className="kh-sheet-meta">Sumber: tab Absensi · rumus mengikuti Form KHK</span>
            )}
          </div>
        </div>
        <div
          className="kh-sheet-scroll"
          ref={scrollRef}
          tabIndex={0}
          aria-label="Lembar kerja Kehadiran, geser horizontal untuk seluruh kolom"
          onScroll={() => { if (editor) setEditor(null) }}
        >
          {tab === 'khk' ? (
            <KhkTable rows={khkRows} monthLabel={monthLabel} />
          ) : displayGroups.length === 0 ? (
            <div className="kh-empty-state">
              <Icon name="search" size={22} />
              <strong>{query.trim() ? 'Petugas tidak ditemukan' : 'Belum ada kelompok yang dapat ditampilkan'}</strong>
              <span>{query.trim() ? 'Coba kata kunci nama, NIP, atau unit lain.' : 'Pastikan akun Anda terhubung ke unit yang tersedia.'}</span>
            </div>
          ) : displayGroups.map((group) => {
            const editable = canEditGroup(group, accessRole, ownUnitId, previewActive)
            return (
              <AttendanceGroupTable
                key={`${tab}-${group.id}`}
                group={group}
                mode={tab === 'jadwal' ? 'plan' : 'attendance'}
                days={days}
                monthLabel={monthLabel}
                editable={editable}
                query={query}
                onOpenEditor={openEditor}
              />
            )
          })}
        </div>
      </div>

      <div className="kh-footnote">
        <div className="kh-footnote-block">
          <strong>Keterangan shift</strong>
          <span><b>P</b> Pagi 08.00–16.00</span>
          <span><b>S</b> Sore 16.00–00.00</span>
          <span><b>M</b> Malam 00.00–08.00</span>
          <span><b>SP</b> Sore–Pagi 16.00–06.00</span>
          <span><b>L</b> Libur</span>
        </div>
        <div className="kh-footnote-block">
          <strong>Pengganti &amp; KHK</strong>
          <span><b>PGC</b> Pengganti Cuti</span>
          <span><b>PGI</b> Pengganti Izin</span>
          <span><b>PGS</b> Pengganti Sakit</span>
          <span>Hanya <b>PGC</b> yang menambah KHK; <b>TK</b> tidak digunakan.</span>
        </div>
        {!previewActive && (
          <div className="kh-footnote-block kh-footnote-hint">
            <strong>Cara edit</strong>
            <span>Klik sel kode untuk mengubah. Pada tab Jadwal hanya tersedia <b>P, S, M, SP, L</b>; tab Absensi juga menerima <b>Sakit, Cuti, Izin, PGC, PGI, PGS</b> dan kolom <b>Pengganti Hari Sama</b>.</span>
            <span>Kolom KHK menghitung otomatis dari Absensi. Perubahan disimpan di browser lokal ini.</span>
          </div>
        )}
      </div>

      {editor && (
        <CellEditor
          editor={editor}
          days={days}
          monthLabel={monthLabel}
          onChoose={handleChoose}
          onClose={closeEditor}
        />
      )}

      <ConfirmationDialog
        open={resetOpen}
        title="Kembalikan data contoh?"
        description="Semua perubahan lokal pada Jadwal, Absensi, Pengganti Hari Sama, dan KHK akan dikembalikan ke data template November 2026. Tindakan ini tidak menyentuh database."
        confirmLabel="Kembalikan"
        cancelLabel="Batal"
        confirmTone="warning"
        icon="refresh-cw"
        onConfirm={handleReset}
        onCancel={() => setResetOpen(false)}
      />
    </section>
  )
}
