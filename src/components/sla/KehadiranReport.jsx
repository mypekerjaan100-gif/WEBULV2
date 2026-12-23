import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../Icon.jsx'
import { Button, ConfirmationDialog, Modal } from '../ui/Primitives.jsx'
import {
  KEHADIRAN_ABSENCE_CODES,
  KEHADIRAN_CODE_INFO,
  KEHADIRAN_MONTH_OPTIONS,
  KEHADIRAN_REPLACEMENT_CODES,
  KEHADIRAN_SHIFT_CODES,
  buildKehadiranGroupsFromPayload,
  canEditGroup,
  computeGroupKhkRows,
  filterGroupRows,
  filterKhkRows,
  formatExcelDate,
  formatKehadiranDecimal,
  formatKehadiranNumber,
  formatMonthLabel,
  formatWorkLocation,
  monthDayHeaders,
  orderScheduleRows,
  summarizeKhkRows,
  visibleGroupsForAccess,
  workdayCount,
} from '../../data/kehadiranDomain.js'
import {
  clearKehadiranReview,
  continueKehadiranSchedule,
  finalizeKehadiranAttendance,
  getKehadiranMonth,
  publishKehadiranSchedule,
  reopenKehadiranAttendance,
  saveKehadiranCell,
  setKehadiranScheduleLocation,
  setKehadiranScheduleRowOrder,
  setKehadiranShiftHours,
  setKehadiranStdDays,
} from '../../data/kehadiranRepository.js'
import './KehadiranReport.css'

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

function currentMonthKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function previousMonthKey(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month || '')
  if (!match) return ''
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 2, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function normalizeMonthKey(value) {
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(String(value || ''))
  return match ? `${match[1]}-${match[2]}` : null
}

function CustomDropdown({ ariaLabel, value, options, onChange, disabled = false, compact = false }) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [menuStyle, setMenuStyle] = useState(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const selectedIndex = options.findIndex((option) => String(option.value) === String(value))
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null

  const close = useCallback((restoreFocus = false) => {
    setOpen(false)
    if (restoreFocus) window.requestAnimationFrame(() => triggerRef.current?.focus())
  }, [])

  const positionMenu = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const gap = 6
    const availableBelow = window.innerHeight - rect.bottom - gap - 8
    const availableAbove = rect.top - gap - 8
    const maxHeight = Math.max(120, Math.min(280, Math.max(availableBelow, availableAbove)))
    const openAbove = availableBelow < 160 && availableAbove > availableBelow
    setMenuStyle({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 120) - 8)),
      top: openAbove ? Math.max(8, rect.top - Math.min(maxHeight, options.length * 38 + 10) - gap) : rect.bottom + gap,
      width: Math.max(rect.width, compact ? 72 : 160),
      maxHeight,
    })
  }, [compact, options.length])

  useEffect(() => {
    if (!open) return undefined
    positionMenu()
    const onPointerDown = (event) => {
      if (!triggerRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) close()
    }
    const onViewportChange = (event) => {
      if (event.type === 'scroll' && menuRef.current?.contains(event.target)) return
      close()
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [close, open, positionMenu])

  const choose = (option) => {
    if (!option || disabled) return
    onChange(option.value)
    close(true)
  }
  const handleKeyDown = (event) => {
    if (!open && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      setActiveIndex(Math.max(0, selectedIndex))
      setOpen(true)
      return
    }
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((index) => (index + step + options.length) % options.length)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      choose(options[activeIndex])
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      setActiveIndex(event.key === 'Home' ? 0 : options.length - 1)
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`kh-custom-select${compact ? ' is-compact' : ''}${open ? ' is-open' : ''}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onKeyDown={handleKeyDown}
        onClick={() => {
          if (disabled) return
          setActiveIndex(Math.max(0, selectedIndex))
          setOpen((current) => !current)
        }}
      >
        <span>{selected?.label || 'Pilih'}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      {open && menuStyle && createPortal(
        <div
          ref={menuRef}
          className={`kh-custom-select-menu${compact ? ' is-compact' : ''}`}
          style={menuStyle}
          role="listbox"
          aria-label={`${ariaLabel} pilihan`}
          onKeyDown={handleKeyDown}
        >
          {options.map((option, index) => (
            <button
              type="button"
              role="option"
              aria-selected={String(option.value) === String(value)}
              className={`${index === activeIndex ? 'is-active' : ''}${String(option.value) === String(value) ? ' is-selected' : ''}`}
              key={option.value}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(option)}
            >
              <span>{option.label}</span>
              {String(option.value) === String(value) && <Icon name="check" size={13} />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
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

const AttendanceGroupTable = memo(function AttendanceGroupTable({
  group, mode, days, monthLabel, editable, query, onOpenEditor, onOpenLocationEditor,
}) {
  const isPlan = mode === 'plan'
  const sourceRows = isPlan ? orderScheduleRows(group.rows ?? [], group.scheduleRowOrder) : group.rows
  const rows = filterGroupRows({ ...group, rows: sourceRows }, query)
  const metaCols = 7
  const gapCols = isPlan ? 0 : 1
  const replacementCols = isPlan ? 0 : days.length
  const totalCols = metaCols + days.length + gapCols + replacementCols + 1
  const openEditor = (event, row, kind, dayIndex, day) => {
    if (!editable) return
    const values = kind === 'plan' ? row.plan : kind === 'attendance' ? row.attendance : row.replacements
    openEditorFromEvent(event, onOpenEditor, {
      groupId: group.id,
      rowId: row.id,
      kind,
      dayIndex,
      day: days[dayIndex]?.day ?? day,
      name: row.name,
      currentCode: values?.[dayIndex] || '',
    })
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
  const openLocationEditor = (event, row) => {
    if (!isPlan || !editable) return
    openEditorFromEvent(event, onOpenLocationEditor, {
      groupId: group.id,
      rowId: row.id,
      name: row.name,
      currentLocationId: row.workLocationSource === 'OVERRIDE' ? row.workLocationId : null,
      currentLabel: row.workLocation,
      masterLabel: row.masterWorkLocation,
      options: group.locationOptions,
    })
  }
  return (
    <table className={`kh-grid-table kh-attendance-table${isPlan ? ' kh-plan-table' : ''}`}>
      <colgroup>
        <col style={{ width: 42 }} />
        <col style={{ width: 104 }} />
        <col style={{ width: 190 }} />
        <col style={{ width: 114 }} />
        <col style={{ width: 130 }} />
        <col style={{ width: 148 }} />
        <col style={{ width: 164 }} />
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
          <th rowSpan={2}>JABATAN</th>
          <th rowSpan={2}>LOKASI PENEMPATAN</th>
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
        {rows.map((row, rowIndex) => {
          const daily = isPlan ? row.plan : row.attendance
          const kind = isPlan ? 'plan' : 'attendance'
          return (
            <tr key={row.id} className={row.spanRows === 0 ? 'kh-continuation-row' : undefined}>
              {row.spanRows > 0 && (
                <td rowSpan={row.spanRows} className="kh-stick kh-stick-1 kh-no">{isPlan ? rowIndex + 1 : row.no}</td>
              )}
              <td className="kh-stick kh-stick-2 kh-unit-code">{row.unitCode}</td>
              <td className="kh-stick kh-stick-3 kh-name">{row.name}</td>
              <td className="kh-nip">{row.nip}</td>
              <td className="kh-unit-code-2">{row.unitCode2}</td>
              <td className="kh-unit">{row.unit}</td>
              <td className="kh-work-location">
                {isPlan && editable ? (
                  <button
                    type="button"
                    className="kh-location-trigger"
                    aria-label={`Ubah lokasi penempatan ${row.name}`}
                    aria-haspopup="listbox"
                    onClick={(event) => openLocationEditor(event, row)}
                  >
                    <span>{row.workLocation}</span>
                    {row.workLocationSource === 'OVERRIDE' && <small>Jadwal</small>}
                    <Icon name="chevron-down" size={13} />
                  </button>
                ) : row.workLocation}
              </td>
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

function KhkTable({ rows, monthLabel, canEditShift, onShiftChange, busy }) {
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
          const shiftOptions = [...new Set([8, 12, Number(row.shiftHours) || 8])].sort((a, b) => a - b)
          return (
            <tr key={row.key} data-khk-person={row.key} data-group={row.groupId}>
              <td className="kh-stick kh-stick-1 kh-no">{row.no}</td>
              <td className="kh-stick kh-stick-2 kh-center">{row.date ? formatExcelDate(row.date) : '—'}</td>
              <td className="kh-stick kh-stick-3 kh-unit-code">{row.unitCode}</td>
              <td className="kh-stick kh-stick-4 kh-name">{row.name}</td>
              <td className="kh-nip">{row.nip}</td>
              <td className="kh-username">{row.username || '—'}</td>
              <td className="kh-unit">{row.unit}</td>
              <td className="kh-num">{row.personnelCount}</td>
              <td className="kh-num">{row.os ?? '—'}</td>
              <td className="kh-num kh-shift-cell">
                {canEditShift(row) ? (
                  <CustomDropdown
                    ariaLabel={`Shift jam ${row.name}`}
                    value={row.shiftHours}
                    disabled={busy}
                    compact
                    options={shiftOptions.map((hours) => ({ value: hours, label: String(hours) }))}
                    onChange={(hours) => onShiftChange(row, Number(hours))}
                  />
                ) : row.shiftHours}
              </td>
              <td className="kh-center">{row.cico || '—'}</td>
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
              <td className="kh-num kh-disabled-cell" title="Nominal KHK belum diaktifkan sampai tarif terverifikasi">—</td>
              <td className="kh-num kh-disabled-cell" title="Nominal KHK belum diaktifkan sampai tarif terverifikasi">—</td>
              <td className="kh-num kh-disabled-cell" title="Nominal KHK belum diaktifkan sampai tarif terverifikasi">—</td>
              <td className={`kh-num${result.scheduleKhkDays > 0 ? ' is-positive' : ' is-zero'}`}>{formatKehadiranDecimal(result.scheduleKhkDays)}</td>
              <td className="kh-num">{formatKehadiranDecimal(result.scheduleKjkHours)}</td>
              <td className="kh-num kh-disabled-cell" title="Nominal KHK belum diaktifkan sampai tarif terverifikasi">—</td>
              <td className="kh-num kh-disabled-cell" title="Nominal KHK belum diaktifkan sampai tarif terverifikasi">—</td>
              <td className="kh-num kh-disabled-cell" title="Nominal KHK belum diaktifkan sampai tarif terverifikasi">—</td>
              <td className="kh-center kh-control-cell">{result.control}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function GroupActionBar({ group, tab, editable, busy, onReorder, onContinue, onPublish, onFinalize, onReopen, onClearReview }) {
  const isPlan = tab === 'jadwal'
  const published = group.scheduleStatus === 'PUBLISHED'
  const finalized = group.attendanceStatus === 'FINAL'
  const hasScheduleCells = group.rows.some((row) => row.plan.some(Boolean))
  return (
    <div className="kh-group-bar">
      <div className="kh-group-bar-title">
        <strong>{group.shortTitle}</strong>
        <span>{group.rows.length} petugas</span>
        {group.attendanceNeedsReview && !finalized && <span className="kh-status-pill is-warning">Perlu diperiksa</span>}
      </div>
      <div className="kh-group-bar-actions">
        {isPlan ? (
          <>
            <span className={`kh-status-pill ${published ? 'is-success' : 'is-neutral'}`}>
              {published ? 'Jadwal terbit' : 'Draf jadwal'}
            </span>
            {editable && group.rows.length > 1 && (
              <button
                type="button"
                className="kh-action-button"
                disabled={busy}
                onClick={() => onReorder(group)}
              >
                <Icon name="list" size={14} /> Atur Urutan
              </button>
            )}
            {editable && !published && !hasScheduleCells && (
              <button
                type="button"
                className="kh-action-button"
                disabled={busy}
                onClick={() => onContinue(group)}
              >
                <Icon name="calendar" size={14} /> Buat dari Bulan Sebelumnya
              </button>
            )}
            {editable && !published && (
              <button
                type="button"
                className="kh-action-button is-primary"
                disabled={busy || !group.scheduleExists}
                onClick={() => onPublish(group)}
              >
                <Icon name="check-circle" size={14} /> Terbitkan Jadwal
              </button>
            )}
            {editable && published && finalized && (
              <span className="kh-group-note">Absensi sudah final. Buka kembali untuk mengubah jadwal.</span>
            )}
          </>
        ) : (
          <>
            {!published ? (
              <span className="kh-status-pill is-warning">Jadwal belum terbit</span>
            ) : finalized ? (
              <span className="kh-status-pill is-success">Absensi final</span>
            ) : (
              <span className="kh-status-pill is-info">Absensi draf</span>
            )}
            {editable && published && group.attendanceNeedsReview && !finalized && (
              <button type="button" className="kh-action-button" disabled={busy} onClick={() => onClearReview(group)}>
                <Icon name="check" size={14} /> Tandai sudah diperiksa
              </button>
            )}
            {editable && published && !finalized && (
              <button type="button" className="kh-action-button is-primary" disabled={busy} onClick={() => onFinalize(group)}>
                <Icon name="lock" size={14} /> Finalkan Absensi
              </button>
            )}
            {editable && finalized && (
              <button type="button" className="kh-action-button" disabled={busy} onClick={() => onReopen(group)}>
                <Icon name="refresh-cw" size={14} /> Buka Kembali
              </button>
            )}
            {!editable && published && !finalized && <span className="kh-group-note">Hanya dapat dilihat</span>}
            {!editable && !published && <span className="kh-group-note">Terbitkan jadwal terlebih dahulu</span>}
          </>
        )}
      </div>
    </div>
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
                  title={info?.time && info.time !== '—' ? `${info.label} · ${info.time}` : info?.label}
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
        <Icon name="x-circle" size={14} /> {editor.kind === 'attendance' ? 'Kembalikan ke jadwal' : 'Kosongkan sel'}
      </button>
    </div>,
    document.body,
  )
}

function ScheduleLocationPicker({ editor, busy, onChoose, onClose }) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const panelId = useId()
  const panelRef = useRef(null)
  const searchRef = useRef(null)
  const options = useMemo(() => [{
    value: '',
    label: 'Ikuti Master Pegawai',
    description: editor.masterLabel || 'Belum ditetapkan',
  }, ...(editor.options ?? [])], [editor.masterLabel, editor.options])
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return options
    return options.filter((option) => `${option.label} ${option.description || ''}`.toLowerCase().includes(needle))
  }, [options, query])

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus())
    const onPointerDown = (event) => {
      if (!panelRef.current?.contains(event.target)) onClose()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [onClose])

  useEffect(() => setActiveIndex(0), [query])

  const width = Math.min(360, window.innerWidth - 16)
  const estimatedHeight = 340
  const left = Math.max(8, Math.min(editor.anchor.left, window.innerWidth - width - 8))
  const below = editor.anchor.bottom + 8
  const top = below + estimatedHeight <= window.innerHeight
    ? below
    : Math.max(8, editor.anchor.top - estimatedHeight - 8)
  const choose = (option) => {
    if (!option || busy) return
    onChoose(option.value)
  }
  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((current) => Math.min(filtered.length - 1, current + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((current) => Math.max(0, current - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(filtered[activeIndex])
    }
  }

  return createPortal(
    <div
      ref={panelRef}
      className="kh-location-picker"
      style={{ left, top, width }}
      role="dialog"
      aria-label={`Pilih lokasi penempatan ${editor.name}`}
    >
      <div className="kh-location-picker-head">
        <div>
          <strong>Lokasi penempatan</strong>
          <span>{editor.name}</span>
        </div>
        <button type="button" aria-label="Tutup pilihan lokasi" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="kh-location-picker-search">
        <Icon name="search" size={15} />
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Cari kantor ULP atau KJ..."
          aria-label="Cari lokasi penempatan"
          role="combobox"
          aria-expanded="true"
          aria-controls={panelId}
          aria-activedescendant={filtered[activeIndex] ? `${panelId}-${activeIndex}` : undefined}
          autoComplete="off"
        />
      </div>
      <div id={panelId} className="kh-location-picker-options" role="listbox" aria-label="Daftar lokasi penempatan">
        {!filtered.length ? <p>Tidak ada lokasi yang cocok.</p> : filtered.map((option, index) => {
          const selected = option.value
            ? editor.currentLocationId === option.value
            : !editor.currentLocationId
          return (
            <button
              key={option.value || '__master__'}
              id={`${panelId}-${index}`}
              type="button"
              role="option"
              aria-selected={selected}
              className={`${index === activeIndex ? 'is-active' : ''}${selected ? ' is-selected' : ''}`}
              disabled={busy}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(option)}
            >
              <span>
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </span>
              {selected && <Icon name="check" size={15} />}
            </button>
          )
        })}
      </div>
    </div>,
    document.body,
  )
}

export default function KehadiranReport({
  accessRole = 'super',
  ownUnitId = null,
  previewActive = false,
  contractId = null,
  up3Id = null,
  initialMonth = null,
  onMonthChange,
  defaultTab = 'jadwal',
  onEditorStateChange,
}) {
  const [month, setMonth] = useState(() => normalizeMonthKey(initialMonth) || currentMonthKey())
  const [groups, setGroups] = useState([])
  const [stdDays, setStdDays] = useState(22)
  const [stdDaysDraft, setStdDaysDraft] = useState('22')
  const [canEditStdDays, setCanEditStdDays] = useState(false)
  const [loadStatus, setLoadStatus] = useState('loading')
  const [loadError, setLoadError] = useState('')
  const [reloadToken, setReloadToken] = useState(0)
  const [saving, setSaving] = useState(false)
  const [busyAction, setBusyAction] = useState('')
  const [tab, setTab] = useState(defaultTab)
  const [groupFilter, setGroupFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [editor, setEditor] = useState(null)
  const [locationEditor, setLocationEditor] = useState(null)
  const [notice, setNotice] = useState(null)
  const [finalizeTarget, setFinalizeTarget] = useState(null)
  const [continueTarget, setContinueTarget] = useState(null)
  const [rowOrderTarget, setRowOrderTarget] = useState(null)
  const [reopenTarget, setReopenTarget] = useState(null)
  const [reopenReason, setReopenReason] = useState('')
  const [exporting, setExporting] = useState(false)
  const scrollRef = useRef(null)
  const savingRef = useRef(false)
  const days = useMemo(() => monthDayHeaders(month), [month])
  const monthLabel = formatMonthLabel(month).toUpperCase()

  useEffect(() => {
    const nextMonth = normalizeMonthKey(initialMonth)
    if (nextMonth && nextMonth !== month) {
      setLoadStatus('loading')
      setGroups([])
      setMonth(nextMonth)
      setGroupFilter('all')
      setQuery('')
      setEditor(null)
      setLocationEditor(null)
    }
  }, [initialMonth]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false
    if (!contractId || !up3Id) {
      setGroups([])
      setLoadStatus('error')
      setLoadError('Data organisasi belum tersedia untuk membuka Kehadiran.')
      return undefined
    }
    setLoadStatus('loading')
    setLoadError('')
    setEditor(null)
    setLocationEditor(null)
    setRowOrderTarget(null)
    getKehadiranMonth({ contractId, up3Id, month })
      .then((payload) => {
        if (cancelled) return
        const mapped = buildKehadiranGroupsFromPayload(payload)
        setGroups(mapped.groups)
        setStdDays(mapped.stdDays)
        setStdDaysDraft(String(mapped.stdDays))
        setCanEditStdDays(mapped.canEditStdDays)
        setLoadStatus('ready')
      })
      .catch((error) => {
        if (cancelled) return
        setGroups([])
        setLoadError(error?.message || 'Data kehadiran belum dapat dimuat.')
        setLoadStatus('error')
      })
    return () => { cancelled = true }
  }, [contractId, up3Id, month, reloadToken])

  useEffect(() => {
    onEditorStateChange?.({ dirty: false, busy: saving || Boolean(busyAction) })
  }, [busyAction, onEditorStateChange, saving])

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const visibleGroups = useMemo(
    () => visibleGroupsForAccess(groups, accessRole, ownUnitId),
    [accessRole, groups, ownUnitId],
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
  const khkBaseRows = useMemo(() => {
    const rows = scopedGroups.flatMap((group) => computeGroupKhkRows(group))
    const periodEndDate = month && days.length ? `${month}-${String(days.length).padStart(2, '0')}` : ''
    return rows.map((row, index) => ({ ...row, no: index + 1, date: row.date || periodEndDate }))
  }, [days.length, month, scopedGroups])
  const khkRows = useMemo(() => filterKhkRows(khkBaseRows, query), [khkBaseRows, query])
  const khkSummary = useMemo(() => summarizeKhkRows(khkBaseRows), [khkBaseRows])
  const editableGroupIds = useMemo(() => new Set(
    scopedGroups
      .filter((group) => group.canManageServer !== false && canEditGroup(group, accessRole, ownUnitId, previewActive))
      .map((group) => group.id),
  ), [accessRole, ownUnitId, previewActive, scopedGroups])
  const roleInfo = ROLE_INFO[accessRole] ?? ROLE_INFO.super
  const ownUnitName = accessRole === 'admin-ulp' ? visibleGroups[0]?.unitName ?? 'ULP' : null
  const isBusy = saving || Boolean(busyAction)

  const openEditor = useCallback((payload) => setEditor(payload), [])
  const closeEditor = useCallback(() => setEditor(null), [])
  const openLocationEditor = useCallback((payload) => setLocationEditor(payload), [])
  const closeLocationEditor = useCallback(() => setLocationEditor(null), [])

  const patchGroup = useCallback((groupId, updater) => {
    setGroups((current) => current.map((group) => (group.id === groupId ? updater(group) : group)))
  }, [])

  const handleChoose = async (code) => {
    if (!editor || savingRef.current) return
    const currentEditor = editor
    const group = groups.find((item) => item.id === currentEditor.groupId)
    const row = group?.rows.find((item) => item.id === currentEditor.rowId)
    if (!group || !row) {
      setEditor(null)
      return
    }
    const editableBase = group.canManageServer !== false && canEditGroup(group, accessRole, ownUnitId, previewActive)
    if (!editableBase) {
      setEditor(null)
      return
    }
    const dayIndex = currentEditor.dayIndex
    const kind = currentEditor.kind
    const targetCode = code || ''
    if (kind === 'plan' && group.attendanceStatus === 'FINAL') {
      setEditor(null)
      setNotice({ tone: 'warning', message: 'Absensi sudah final. Buka kembali absensi untuk mengubah jadwal.' })
      return
    }
    if (kind !== 'plan' && group.scheduleStatus !== 'PUBLISHED') {
      setEditor(null)
      setNotice({ tone: 'warning', message: 'Terbitkan jadwal terlebih dahulu sebelum mengisi absensi.' })
      return
    }
    if (kind !== 'plan' && group.attendanceStatus === 'FINAL') {
      setEditor(null)
      setNotice({ tone: 'warning', message: 'Absensi sudah final. Buka kembali absensi untuk melakukan koreksi.' })
      return
    }
    setEditor(null)
    setSaving(true)
    savingRef.current = true
    try {
      if (kind === 'plan') {
        const response = await saveKehadiranCell({
          contractId, up3Id, month, groupKey: group.id, employeeId: row.id,
          sheetKind: 'schedule', day: dayIndex + 1, code: targetCode || null,
          expectedRevision: group.scheduleRevision,
        })
        const wasPublished = group.scheduleStatus === 'PUBLISHED'
        const nextCode = response.code || ''
        patchGroup(group.id, (current) => ({
          ...current,
          scheduleExists: Boolean(current.scheduleExists || response.revision > 0 || nextCode),
          scheduleStatus: response.status,
          scheduleRevision: response.revision,
          attendanceNeedsReview: current.attendanceNeedsReview || response.needs_review === true,
          rows: current.rows.map((item) => {
            if (item.id !== row.id) return item
            const hasOverride = Boolean(item.overrides?.[dayIndex])
            return {
              ...item,
              plan: item.plan.map((value, index) => (index === dayIndex ? nextCode : value)),
              attendance: wasPublished && !hasOverride
                ? item.attendance.map((value, index) => (index === dayIndex ? nextCode : value))
                : item.attendance,
            }
          }),
        }))
        if (response.needs_review) {
          setNotice({ tone: 'warning', message: 'Jadwal diperbarui. Absensi kelompok ini ditandai perlu diperiksa kembali.' })
        }
      } else if (kind === 'attendance') {
        const planCode = row.plan[dayIndex] || ''
        const sendCode = targetCode === '' || targetCode === planCode ? null : targetCode
        const response = await saveKehadiranCell({
          contractId, up3Id, month, groupKey: group.id, employeeId: row.id,
          sheetKind: 'attendance_primary', day: dayIndex + 1, code: sendCode,
          expectedRevision: group.attendanceRevision,
        })
        patchGroup(group.id, (current) => ({
          ...current,
          attendanceExists: Boolean(current.attendanceExists || response.revision > 0 || response.override_code),
          attendanceStatus: response.status,
          attendanceRevision: response.revision,
          attendanceNeedsReview: response.needs_review === true,
          rows: current.rows.map((item) => (item.id === row.id ? {
            ...item,
            overrides: item.overrides.map((value, index) => (index === dayIndex ? (response.override_code || '') : value)),
            attendance: item.attendance.map((value, index) => (index === dayIndex ? (response.effective_code || '') : value)),
          } : item)),
        }))
      } else {
        const response = await saveKehadiranCell({
          contractId, up3Id, month, groupKey: group.id, employeeId: row.id,
          sheetKind: 'attendance_replacement', day: dayIndex + 1, code: targetCode || null,
          expectedRevision: group.attendanceRevision,
        })
        patchGroup(group.id, (current) => ({
          ...current,
          attendanceExists: Boolean(current.attendanceExists || response.revision > 0 || response.override_code),
          attendanceStatus: response.status,
          attendanceRevision: response.revision,
          attendanceNeedsReview: response.needs_review === true,
          rows: current.rows.map((item) => (item.id === row.id ? {
            ...item,
            replacements: item.replacements.map((value, index) => (index === dayIndex ? (response.override_code || '') : value)),
          } : item)),
        }))
      }
    } catch (error) {
      setNotice({ tone: 'error', message: error?.message || 'Perubahan belum dapat disimpan.' })
      if (error?.code === '40001') setReloadToken((value) => value + 1)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const handleLocationChoose = async (locationId) => {
    if (!locationEditor || savingRef.current) return
    const currentEditor = locationEditor
    const group = groups.find((item) => item.id === currentEditor.groupId)
    const row = group?.rows.find((item) => item.id === currentEditor.rowId)
    if (!group || !row) {
      setLocationEditor(null)
      return
    }
    const editableBase = group.canManageServer !== false
      && canEditGroup(group, accessRole, ownUnitId, previewActive)
      && group.attendanceStatus !== 'FINAL'
    if (!editableBase) {
      setLocationEditor(null)
      return
    }
    setLocationEditor(null)
    setSaving(true)
    savingRef.current = true
    try {
      const response = await setKehadiranScheduleLocation({
        contractId,
        up3Id,
        month,
        groupKey: group.id,
        employeeId: row.id,
        locationId: locationId || null,
        expectedRevision: row.workLocationRevision,
      })
      patchGroup(group.id, (current) => ({
        ...current,
        attendanceRevision: Number(response.attendance_revision ?? current.attendanceRevision),
        attendanceNeedsReview: current.attendanceNeedsReview || response.needs_review === true,
        rows: current.rows.map((item) => (item.id === row.id ? {
          ...item,
          workLocationId: response.location_id ?? null,
          workLocation: formatWorkLocation(response.location_name, response.location_type),
          workLocationSource: response.location_source ?? 'MASTER',
          workLocationRevision: Number(response.revision ?? 0),
        } : item)),
      }))
      setNotice({
        tone: response.needs_review ? 'warning' : 'success',
        message: response.needs_review
          ? 'Lokasi jadwal diperbarui. Absensi kelompok ini perlu diperiksa kembali.'
          : `Lokasi penempatan ${row.name} berhasil diperbarui.`,
      })
    } catch (error) {
      setNotice({ tone: 'error', message: error?.message || 'Lokasi penempatan belum dapat disimpan.' })
      if (error?.code === '40001') setReloadToken((value) => value + 1)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const runGroupAction = async (key, action) => {
    if (busyAction) return
    setBusyAction(key)
    try {
      await action()
    } catch (error) {
      setNotice({ tone: 'error', message: error?.message || 'Tindakan belum dapat dilakukan.' })
      if (error?.code === '40001') setReloadToken((value) => value + 1)
    } finally {
      setBusyAction('')
    }
  }

  const handlePublish = (group) => runGroupAction(`publish:${group.id}`, async () => {
    const response = await publishKehadiranSchedule({
      contractId, up3Id, month, groupKey: group.id, expectedRevision: group.scheduleRevision,
    })
    patchGroup(group.id, (current) => ({
      ...current,
      scheduleExists: current.scheduleExists || response.revision > 0,
      scheduleStatus: response.status,
      scheduleRevision: response.revision,
      schedulePublishedAt: response.published_at ?? current.schedulePublishedAt,
      attendanceNeedsReview: response.needs_review ? true : current.attendanceNeedsReview,
      rows: current.rows.map((row) => ({
        ...row,
        attendance: row.plan.map((code, index) => row.overrides?.[index] || code),
      })),
    }))
    setNotice({ tone: 'success', message: `Jadwal ${group.shortTitle} berhasil diterbitkan.` })
  })

  const openRowOrder = (group) => {
    const orderedRows = orderScheduleRows(group.rows, group.scheduleRowOrder)
    setRowOrderTarget({
      groupId: group.id,
      shortTitle: group.shortTitle,
      employeeIds: orderedRows.map((row) => row.id),
    })
  }
  const moveRowOrder = (employeeId, offset) => {
    setRowOrderTarget((current) => {
      if (!current) return current
      const index = current.employeeIds.indexOf(employeeId)
      const targetIndex = index + offset
      if (index < 0 || targetIndex < 0 || targetIndex >= current.employeeIds.length) return current
      const employeeIds = [...current.employeeIds]
      ;[employeeIds[index], employeeIds[targetIndex]] = [employeeIds[targetIndex], employeeIds[index]]
      return { ...current, employeeIds }
    })
  }
  const saveRowOrder = async () => {
    const target = rowOrderTarget
    const group = groups.find((item) => item.id === target?.groupId)
    if (!target || !group) return
    await runGroupAction(`row-order:${group.id}`, async () => {
      const response = await setKehadiranScheduleRowOrder({
        contractId,
        up3Id,
        month,
        groupKey: group.id,
        employeeIds: target.employeeIds,
        expectedRevision: group.scheduleRowOrderRevision,
      })
      patchGroup(group.id, (current) => ({
        ...current,
        scheduleRowOrder: response.employee_ids ?? target.employeeIds,
        scheduleRowOrderRevision: Number(response.revision ?? current.scheduleRowOrderRevision),
      }))
      setRowOrderTarget(null)
      setNotice({ tone: 'success', message: `Urutan pegawai Jadwal ${group.shortTitle} berhasil disimpan.` })
    })
  }

  const askContinue = (group) => setContinueTarget(group)
  const confirmContinue = async () => {
    const group = continueTarget
    if (!group) return
    setContinueTarget(null)
    await runGroupAction(`continue:${group.id}`, async () => {
      const response = await continueKehadiranSchedule({
        contractId,
        up3Id,
        month,
        groupKey: group.id,
        expectedRevision: group.scheduleRevision,
      })
      setNotice({
        tone: 'success',
        message: `Draf jadwal ${group.shortTitle} berhasil dibuat untuk ${response.employee_count} petugas dengan meneruskan rotasi bulan sebelumnya.`,
      })
      setReloadToken((value) => value + 1)
    })
  }

  const askFinalize = (group) => setFinalizeTarget(group)
  const confirmFinalize = async () => {
    const group = finalizeTarget
    if (!group) return
    setFinalizeTarget(null)
    await runGroupAction(`finalize:${group.id}`, async () => {
      const response = await finalizeKehadiranAttendance({
        contractId, up3Id, month, groupKey: group.id, expectedRevision: group.attendanceRevision,
      })
      patchGroup(group.id, (current) => ({
        ...current,
        attendanceExists: true,
        attendanceStatus: response.status,
        attendanceRevision: response.revision,
        attendanceNeedsReview: false,
        finalizedAt: response.finalized_at ?? current.finalizedAt,
      }))
      setNotice({ tone: 'success', message: `Absensi ${group.shortTitle} berhasil difinalkan.` })
    })
  }

  const askReopen = (group) => {
    setReopenReason('')
    setReopenTarget(group)
  }
  const confirmReopen = async () => {
    const group = reopenTarget
    const reason = reopenReason.trim()
    if (!group || reason.length < 3) return
    setReopenTarget(null)
    await runGroupAction(`reopen:${group.id}`, async () => {
      const response = await reopenKehadiranAttendance({
        contractId, up3Id, month, groupKey: group.id, reason, expectedRevision: group.attendanceRevision,
      })
      patchGroup(group.id, (current) => ({
        ...current,
        attendanceStatus: response.status,
        attendanceRevision: response.revision,
        attendanceNeedsReview: response.needs_review === true,
        finalizedAt: null,
      }))
      setReopenReason('')
      setNotice({ tone: 'success', message: `Absensi ${group.shortTitle} dibuka kembali untuk koreksi.` })
    })
  }

  const handleClearReview = (group) => runGroupAction(`review:${group.id}`, async () => {
    const response = await clearKehadiranReview({
      contractId, up3Id, month, groupKey: group.id, expectedRevision: group.attendanceRevision,
    })
    patchGroup(group.id, (current) => ({
      ...current,
      attendanceStatus: response.status,
      attendanceRevision: response.revision,
      attendanceNeedsReview: false,
    }))
    setNotice({ tone: 'success', message: `Absensi ${group.shortTitle} sudah ditandai diperiksa.` })
  })

  const handleStdDaysBlur = async () => {
    const next = Number(stdDaysDraft)
    const canEdit = canEditStdDays && !previewActive && (accessRole === 'super' || accessRole === 'admin-up3')
    if (!canEdit) {
      setStdDaysDraft(String(stdDays))
      return
    }
    if (!Number.isInteger(next) || next < 1 || next > 31) {
      setStdDaysDraft(String(stdDays))
      setNotice({ tone: 'warning', message: 'Hari kerja standar harus berupa angka 1 sampai 31.' })
      return
    }
    if (next === stdDays) return
    setBusyAction('std-days')
    try {
      const response = await setKehadiranStdDays({ contractId, up3Id, month, stdDays: next })
      const saved = Number(response?.std_days ?? next)
      setStdDays(saved)
      setStdDaysDraft(String(saved))
      setGroups((current) => current.map((group) => ({
        ...group,
        rows: group.rows.map((row) => ({ ...row, khk: { ...row.khk, stdDays: saved } })),
      })))
      setNotice({ tone: 'success', message: 'Hari kerja standar berhasil diperbarui.' })
    } catch (error) {
      setStdDaysDraft(String(stdDays))
      setNotice({ tone: 'error', message: error?.message || 'Hari kerja standar belum dapat disimpan.' })
    } finally {
      setBusyAction('')
    }
  }

  const handleShiftChange = async (row, shiftHours) => {
    if (busyAction || savingRef.current) return
    const group = groups.find((item) => item.id === row.groupId)
    if (!group) return
    setBusyAction(`shift:${row.key}`)
    try {
      const response = await setKehadiranShiftHours({
        contractId, up3Id, month, groupKey: group.id, employeeId: row.key, shiftHours,
      })
      const saved = Number(response?.shift_hours ?? shiftHours)
      patchGroup(group.id, (current) => ({
        ...current,
        rows: current.rows.map((item) => (item.id === row.key ? { ...item, khk: { ...item.khk, shiftHours: saved } } : item)),
      }))
      setNotice({ tone: 'success', message: `Jam shift ${row.name} diatur menjadi ${saved} jam.` })
    } catch (error) {
      setNotice({ tone: 'error', message: error?.message || 'Jam shift belum dapat disimpan.' })
    } finally {
      setBusyAction('')
    }
  }

  const handleTabClick = (nextTab) => {
    setTab(nextTab)
    setEditor(null)
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
      scrollRef.current.scrollLeft = 0
    }
  }

  const handleMonthChange = (nextMonth) => {
    if (nextMonth === month) return
    setLoadStatus('loading')
    setGroups([])
    setMonth(nextMonth)
    setGroupFilter('all')
    setQuery('')
    setEditor(null)
    onMonthChange?.(nextMonth)
  }

  const handleExport = async () => {
    if (exporting || loadStatus !== 'ready') return
    setExporting(true)
    try {
      const spreadsheetModule = await import('xlsx-js-style')
      const XLSX = spreadsheetModule.default || spreadsheetModule
      const { buildKehadiranWorkbook } = await import('../../data/kehadiranExcel.js')
      const exportGroups = scopedGroups
        .map((group) => {
          const rows = tab === 'jadwal' ? orderScheduleRows(group.rows, group.scheduleRowOrder) : group.rows
          return { ...group, rows: filterGroupRows({ ...group, rows }, query) }
        })
        .filter((group) => group.rows.length > 0)
      const { workbook, filename } = buildKehadiranWorkbook(XLSX, {
        tab,
        month,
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
  const rowOrderGroup = rowOrderTarget ? groups.find((group) => group.id === rowOrderTarget.groupId) : null
  const rowOrderRows = rowOrderTarget
    ? rowOrderTarget.employeeIds.map((employeeId) => rowOrderGroup?.rows.find((row) => row.id === employeeId)).filter(Boolean)
    : []
  const sheetFileLabel = tab === 'jadwal' ? 'Jadwal Piket' : tab === 'absensi' ? '11. ABSENSI' : '11. FORM KHK'
  const sheetMetaLabel = tab === 'khk'
    ? `${totalKhkPeople} petugas · ${formatMonthLabel(month)}`
    : `${totalVisiblePeople} petugas · ${totalVisibleRows} baris · ${days.length} hari`
  const canPickGroup = visibleGroups.length > 1
  const canEditStdDaysNow = canEditStdDays && !previewActive && (accessRole === 'super' || accessRole === 'admin-up3')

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
          <span className="kh-db-badge" title="Data kehadiran tersimpan di database dan dibatasi sesuai kewenangan akun.">
            <Icon name="check-circle" size={13} /> Data resmi · tersimpan di database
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
            <span className={`kh-autosave-chip${isBusy ? ' is-saving' : ''}`}>
              <Icon name={isBusy ? 'loader' : 'check-circle'} size={13} className={isBusy ? 'ui-icon-spin' : ''} />
              {isBusy ? 'Menyimpan...' : 'Tersimpan di database'}
            </span>
          )}
          <button type="button" className="kh-reset-button" onClick={() => setReloadToken((value) => value + 1)} disabled={loadStatus === 'loading'}>
            <Icon name="refresh-cw" size={13} /> Muat ulang
          </button>
        </div>
      </div>

      <div className="kh-filter-bar">
        <label className="kh-control">
          <span>Bulan</span>
          <CustomDropdown
            ariaLabel="Pilih bulan"
            value={month}
            options={KEHADIRAN_MONTH_OPTIONS.map((option) => ({ value: option, label: formatMonthLabel(option) }))}
            onChange={handleMonthChange}
          />
        </label>
        <label className="kh-control kh-control-group">
          <span>Kelompok / Unit</span>
          <CustomDropdown
            ariaLabel="Pilih kelompok"
            value={effectiveGroupFilter}
            disabled={!canPickGroup || loadStatus !== 'ready'}
            options={[
              ...(canPickGroup ? [{ value: 'all', label: `Semua kelompok (${visibleGroups.length})` }] : []),
              ...visibleGroups.map((group) => ({
                value: group.id,
                label: `${group.shortTitle}${accessRole === 'admin-up3' && group.manageScope !== 'up3' ? ' (lihat saja)' : ''}`,
              })),
            ]}
            onChange={(nextGroup) => {
              setGroupFilter(nextGroup)
              setEditor(null)
              if (scrollRef.current) {
                scrollRef.current.scrollTop = 0
                scrollRef.current.scrollLeft = 0
              }
            }}
          />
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
          <button type="button" className="kh-export-button" onClick={handleExport} disabled={exporting || loadStatus !== 'ready'}>
            <Icon name="download" size={14} /> {exporting ? 'Menyiapkan...' : 'Ekspor Excel'}
          </button>
        </div>
      </div>

      {notice && (
        <div className={`kh-notice is-${notice.tone}`} role="status">
          <Icon name={notice.tone === 'error' ? 'alert-triangle' : notice.tone === 'warning' ? 'alert-triangle' : 'check-circle'} size={14} />
          <span>{notice.message}</span>
        </div>
      )}

      {tab === 'khk' && loadStatus === 'ready' && (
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
            <span>Total PGC</span>
            <strong>{khkSummary.pgc} <em>hari</em></strong>
            <small>Nominal pembayaran belum diaktifkan</small>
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
              <>
                <label className="kh-std-days-control">
                  <span>Hari kerja standar</span>
                  <input
                    aria-label="Hari kerja standar"
                    type="number"
                    min="1"
                    max="31"
                    value={stdDaysDraft}
                    disabled={!canEditStdDaysNow || Boolean(busyAction) || loadStatus !== 'ready'}
                    onChange={(event) => setStdDaysDraft(event.target.value)}
                    onBlur={handleStdDaysBlur}
                    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
                  />
                </label>
                <span className="kh-sheet-meta">Sumber: tab Absensi · rumus Form KHK</span>
              </>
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
          {loadStatus === 'loading' ? (
            <div className="kh-empty-state">
              <Icon name="loader" size={22} className="ui-icon-spin" />
              <strong>Memuat data kehadiran</strong>
              <span>Mengambil jadwal, absensi, dan data pegawai dari database.</span>
            </div>
          ) : loadStatus === 'error' ? (
            <div className="kh-empty-state">
              <Icon name="alert-triangle" size={22} />
              <strong>Data kehadiran belum dapat dimuat</strong>
              <span>{loadError}</span>
              <button type="button" className="kh-action-button" onClick={() => setReloadToken((value) => value + 1)}>Coba lagi</button>
            </div>
          ) : tab === 'khk' ? (
            <KhkTable
              rows={khkRows}
              monthLabel={monthLabel}
              canEditShift={(row) => editableGroupIds.has(row.groupId) && !busyAction}
              onShiftChange={handleShiftChange}
              busy={Boolean(busyAction)}
            />
          ) : displayGroups.length === 0 ? (
            <div className="kh-empty-state">
              <Icon name={query.trim() ? 'search' : 'calendar'} size={22} />
              <strong>{query.trim() ? 'Petugas tidak ditemukan' : 'Belum ada kelompok yang dapat ditampilkan'}</strong>
              <span>{query.trim() ? 'Coba kata kunci nama, NIP, atau unit lain.' : 'Pastikan akun Anda terhubung ke unit yang tersedia.'}</span>
            </div>
          ) : displayGroups.map((group) => {
            const editableBase = group.canManageServer !== false && canEditGroup(group, accessRole, ownUnitId, previewActive)
            const editable = tab === 'jadwal'
              ? editableBase && group.attendanceStatus !== 'FINAL'
              : editableBase && group.scheduleStatus === 'PUBLISHED' && group.attendanceStatus !== 'FINAL'
            return (
              <div className="kh-group-block" key={`${tab}-${group.id}`}>
                <GroupActionBar
                  group={group}
                  tab={tab}
                  editable={editableBase}
                  busy={isBusy}
                  onReorder={openRowOrder}
                  onContinue={askContinue}
                  onPublish={handlePublish}
                  onFinalize={askFinalize}
                  onReopen={askReopen}
                  onClearReview={handleClearReview}
                />
                <AttendanceGroupTable
                  group={group}
                  mode={tab === 'jadwal' ? 'plan' : 'attendance'}
                  days={days}
                  monthLabel={monthLabel}
                  editable={editable}
                   query={query}
                   onOpenEditor={openEditor}
                   onOpenLocationEditor={openLocationEditor}
                />
              </div>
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
          <span>Nominal pembayaran belum diaktifkan sampai tabel Jam Lembur dan tarif terverifikasi.</span>
        </div>
        {!previewActive && (
          <div className="kh-footnote-block kh-footnote-hint">
            <strong>Alur pengisian</strong>
            <span>Susun dan terbitkan <b>Jadwal</b> terlebih dahulu. <b>Absensi</b> memakai jadwal terbit sebagai dasar; perubahan disimpan sebagai catatan absensi tanpa menimpa jadwal.</span>
            <span>Finalkan absensi setelah diperiksa. Koreksi absensi final dilakukan dengan membuka kembali dan menuliskan alasan yang tercatat di riwayat.</span>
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
      {locationEditor && (
        <ScheduleLocationPicker
          editor={locationEditor}
          busy={saving}
          onChoose={handleLocationChoose}
          onClose={closeLocationEditor}
        />
      )}

      <Modal
        open={Boolean(rowOrderTarget)}
        title={`Atur Urutan Pegawai · ${rowOrderTarget?.shortTitle || ''}`}
        size="small"
        closeOnBackdrop={!busyAction}
        dismissDisabled={Boolean(busyAction)}
        onClose={() => { if (!busyAction) setRowOrderTarget(null) }}
        footer={(
          <>
            <Button variant="secondary" disabled={Boolean(busyAction)} onClick={() => setRowOrderTarget(null)}>Batal</Button>
            <Button variant="primary" disabled={Boolean(busyAction) || rowOrderRows.length < 2} onClick={saveRowOrder}>
              {busyAction ? 'Menyimpan...' : 'Simpan Urutan'}
            </Button>
          </>
        )}
      >
        <p className="kh-modal-help">
          Urutan ini hanya berlaku pada tab Jadwal untuk kelompok dan bulan yang dipilih. Absensi dan KHK tidak berubah.
        </p>
        <div className="kh-row-order-list" aria-label="Urutan pegawai Jadwal">
          {rowOrderRows.map((row, index) => (
            <div className="kh-row-order-item" key={row.id}>
              <span className="kh-row-order-number">{index + 1}</span>
              <span className="kh-row-order-person">
                <strong>{row.name}</strong>
                <small>{row.nip}</small>
              </span>
              <span className="kh-row-order-actions">
                <button
                  type="button"
                  aria-label={`Naikkan ${row.name}`}
                  disabled={Boolean(busyAction) || index === 0}
                  onClick={() => moveRowOrder(row.id, -1)}
                >
                  <Icon name="arrow-up" size={15} />
                </button>
                <button
                  type="button"
                  aria-label={`Turunkan ${row.name}`}
                  disabled={Boolean(busyAction) || index === rowOrderRows.length - 1}
                  onClick={() => moveRowOrder(row.id, 1)}
                >
                  <Icon name="arrow-down" size={15} />
                </button>
              </span>
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmationDialog
        open={Boolean(continueTarget)}
        title="Buat jadwal dari bulan sebelumnya?"
        description={`Sistem akan meneruskan pola rotasi ${continueTarget?.shortTitle || ''} dari ${formatMonthLabel(previousMonthKey(month))} ke ${formatMonthLabel(month)}. Jadwal dibuat sebagai draf dan data bulan tujuan yang sudah terisi tidak akan ditimpa.`}
        confirmLabel="Buat Jadwal"
        cancelLabel="Batal"
        confirmTone="primary"
        icon="calendar"
        loading={Boolean(busyAction)}
        onConfirm={confirmContinue}
        onCancel={() => { if (!busyAction) setContinueTarget(null) }}
      />

      <ConfirmationDialog
        open={Boolean(finalizeTarget)}
        title="Finalkan absensi?"
        description={`Absensi ${finalizeTarget?.shortTitle || ''} akan dikunci. Setelah final, perubahan hanya dapat dilakukan dengan membuka kembali absensi dan menuliskan alasan koreksi.`}
        confirmLabel="Finalkan"
        cancelLabel="Batal"
        confirmTone="primary"
        icon="lock"
        loading={Boolean(busyAction)}
        onConfirm={confirmFinalize}
        onCancel={() => { if (!busyAction) setFinalizeTarget(null) }}
      />

      <Modal
        open={Boolean(reopenTarget)}
        title="Buka kembali absensi"
        size="small"
        closeOnBackdrop={!busyAction}
        dismissDisabled={Boolean(busyAction)}
        onClose={() => { if (!busyAction) { setReopenTarget(null); setReopenReason('') } }}
        footer={(
          <>
            <Button variant="secondary" disabled={Boolean(busyAction)} onClick={() => { setReopenTarget(null); setReopenReason('') }}>Batal</Button>
            <Button variant="primary" disabled={Boolean(busyAction) || reopenReason.trim().length < 3} onClick={confirmReopen}>
              {busyAction ? 'Memproses...' : 'Buka Kembali'}
            </Button>
          </>
        )}
      >
        <p className="kh-modal-help">
          Absensi {reopenTarget?.shortTitle || ''} akan dikembalikan ke draf untuk koreksi. Alasan koreksi wajib diisi dan akan tercatat di riwayat.
        </p>
        <textarea
          className="ui-control kh-reopen-textarea"
          aria-label="Alasan koreksi"
          rows={3}
          value={reopenReason}
          disabled={Boolean(busyAction)}
          placeholder="Contoh: koreksi kode pengganti cuti setelah verifikasi struk..."
          onChange={(event) => setReopenReason(event.target.value)}
        />
      </Modal>
    </section>
  )
}
