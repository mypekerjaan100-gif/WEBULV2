import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../Icon.jsx'
import {
  Alert,
  Button,
  FormField,
  Input,
  Modal,
  Select,
  Textarea,
} from '../ui/Primitives.jsx'
import {
  CONDITION_LABELS,
  conditionMonthLabel,
  currentConditionMonth,
  evaluateCondition,
  groupConditionItems,
} from '../../data/ulpConditionDomain.js'
import {
  assetPeriodCoverage,
  assetPeriodEvidence,
  summarizeAssetCoverage,
} from '../../data/toolInspectionCoverage.js'
import { rangeLabel } from '../../data/inspectionRange.js'
import {
  resolveToolIssue,
  submitToolInspection,
  uploadToolEvidence,
} from '../../data/toolInspectionRepository.js'
import { prepareToolEvidence } from '../../data/toolEvidence.js'
import { toolIssueReadyForK3At, toolIssueStatus } from '../../data/toolIssueWorkflow.js'
import ToolIssueTimeline from './ToolIssueTimeline.jsx'
import {
  EvidenceThumbs,
  PhotoPicker,
  ageLabel,
  assetStatus,
  formatDateTime,
  inputValueToIso,
  pontianakInputValue,
} from './ToolEvidence.jsx'

function ConditionBadge({ status }) {
  return (
    <span className={`uc-status uc-status--${status || 'unfilled'}`}>
      {CONDITION_LABELS[status] || 'Belum Diisi'}
    </span>
  )
}

function ModalScope({ editor, vehicleLabel }) {
  const asset = editor.asset
  return (
    <p className="tool-modal-scope">
      <strong>Unit {asset.asset_sequence}</strong>
      <span>{vehicleLabel ? `${vehicleLabel} · ` : ''}{asset.equipment_name}</span>
      <span>
        {asset.commissioned_at
          ? `Mulai pakai ${formatDateTime(asset.commissioned_at)}`
          : 'Awal masa pakai belum tercatat'}
      </span>
    </p>
  )
}

function agePhrase(months, label = 'Umur') {
  return months == null ? `${label} belum diketahui` : `${label} ${ageLabel(months)}`
}

function EvidenceGroup({ label, paths = [], emptyLabel = 'Belum ada bukti' }) {
  return (
    <div className="tool-evidence-group">
      <h4><Icon name="camera" size={13} /> {label}</h4>
      {paths.length ? <EvidenceThumbs paths={paths} /> : <span className="tool-evidence-empty">{emptyLabel}</span>}
    </div>
  )
}

function UnitDetailCard({
  asset,
  highlightedIssueId,
  canViewToolIssues = false,
  coverage = null,
  periodEvidence = null,
  periodLabel = '',
}) {
  const issue = canViewToolIssues ? asset.open_issue : null
  const status = assetStatus(issue ? asset : { ...asset, open_issue: null })
  const handover = periodEvidence?.handover || asset.handover
  const age = issue ? issue.age_at_failure_months : asset.age_months
  const life = issue ? issue.standard_life_months : asset.useful_life_months
  const periodInspection = periodEvidence?.inspection || null
  const periodHandover = periodEvidence?.handover || null
  const lastCheckedAt = periodInspection?.inspected_at || periodHandover?.resolved_at || asset.latest_inspection?.inspected_at || asset.handover?.resolved_at
  const lastCheckedLabel = periodInspection
    ? `Inspeksi ${periodLabel || 'periode ini'}`
    : periodHandover
      ? `Serah terima ${periodLabel || 'periode ini'}`
      : asset.latest_inspection ? 'Inspeksi terakhir' : asset.handover ? 'Serah terima terakhir' : 'Inspeksi terakhir'
  const inspectionPhotoPaths = periodEvidence?.inspectionPhotoPaths ?? []
  const handoverPhotoPaths = periodEvidence?.handoverPhotoPaths ?? []
  const inspectionEmptyLabel = periodInspection || coverage?.covered
    ? 'Foto inspeksi tidak tersedia.'
    : `Belum ada inspeksi pada ${periodLabel || 'periode ini'}.`
  const handoverEmptyLabel = periodHandover
    ? 'Belum ada bukti serah terima.'
    : `Belum ada serah terima pada ${periodLabel || 'periode ini'}.`
  return (
    <article className={`tool-unit-card ${issue ? 'is-issue' : ''} ${issue && String(issue.id) === String(highlightedIssueId) ? 'is-highlighted' : ''}`}>
      <div className="tool-unit-card-head">
        <div>
          <div className="tool-detail-unit-labels">
            <span className="tool-unit-card-kicker">Unit {asset.asset_sequence}</span>
            {coverage && periodLabel && (
              <span className={`tool-period-chip ${coverage.covered ? 'is-done' : 'is-pending'}`}>
                {coverage.covered ? 'Sudah diinspeksi' : 'Belum diinspeksi'} · {periodLabel}
              </span>
            )}
          </div>
          <strong>Rincian masa pakai & bukti</strong>
        </div>
        <span className={`tool-badge tool-badge-${status.tone}`}>{status.label}</span>
      </div>
      <dl className="tool-age-facts">
        <div>
          <dt>Mulai pakai</dt>
          <dd>{asset.commissioned_at ? formatDateTime(asset.commissioned_at) : 'Belum tercatat'}</dd>
        </div>
        <div>
          <dt>{issue ? 'Umur saat rusak' : 'Umur saat ini'}</dt>
          <dd>{age == null ? 'Belum diketahui' : ageLabel(age)}</dd>
        </div>
        <div>
          <dt>Standar masa pakai</dt>
          <dd>{life == null ? 'Belum diisi' : ageLabel(life)}</dd>
        </div>
        <div>
          <dt>Sisa masa pakai</dt>
          <dd>{!issue && asset.remaining_months != null ? ageLabel(Math.max(0, asset.remaining_months)) : issue ? 'Tidak tersedia saat laporan kerusakan terbuka' : 'Belum diketahui'}</dd>
        </div>
      </dl>
      <div className="tool-age-inspection-meta">
        <span><strong>{lastCheckedLabel}</strong> {lastCheckedAt ? formatDateTime(lastCheckedAt) : 'Belum ada inspeksi'}</span>
        {(periodInspection?.inspected_by_name || asset.latest_inspection?.inspected_by_name) && (
          <span>Petugas: {periodInspection?.inspected_by_name || asset.latest_inspection?.inspected_by_name}</span>
        )}
        {!periodInspection && !asset.latest_inspection && (periodHandover || handover)?.resolved_at && (
          <span>Serah terima oleh {(periodHandover || handover)?.resolved_by_name || 'petugas'}</span>
        )}
      </div>
      {issue?.note && <span className="tool-unit-note">{issue.note}</span>}
      {issue?.damaged_before_life && <span className="tool-warning">Rusak sebelum masa pakai</span>}
      {issue && (
        <p className="tool-detail-unit-hint">
          <Icon name="clock" size={12} /> {toolIssueStatus(issue)}
        </p>
      )}
      {issue && <ToolIssueTimeline issue={issue} compact />}
      <div className="tool-evidence-groups">
        <EvidenceGroup
          label={`Bukti inspeksi/kerusakan${periodLabel ? ` · ${periodLabel}` : ''}`}
          paths={inspectionPhotoPaths}
          emptyLabel={inspectionEmptyLabel}
        />
        <EvidenceGroup
          label={`Bukti serah terima${periodLabel ? ` · ${periodLabel}` : ''}`}
          paths={handoverPhotoPaths}
          emptyLabel={handoverEmptyLabel}
        />
      </div>
    </article>
  )
}

function UnitInspectionCard({
  asset,
  coverage = null,
  periodEvidence = null,
  periodLabel = '',
  canInspect = false,
  canResolveIssue = false,
  canViewToolIssues = false,
  future = false,
  submitting = false,
  onInspect,
  onResolve,
  highlightedIssueId = null,
}) {
  const underlyingIssue = asset.open_issue
  const issue = canViewToolIssues ? underlyingIssue : null
  const periodInspection = periodEvidence?.inspection || null
  const status = assetStatus(issue ? asset : { ...asset, open_issue: null })
  const checkedAt = periodInspection?.inspected_at || asset.latest_inspection?.inspected_at || asset.handover?.resolved_at
  const inspectedByName = periodInspection?.inspected_by_name || asset.latest_inspection?.inspected_by_name
  const highlighted = issue && String(issue.id) === String(highlightedIssueId)
  const showResolve = Boolean(issue && canResolveIssue && !future)
  const showInspect = Boolean(!underlyingIssue && canInspect && canViewToolIssues && !future)
  const showReadOnly = Boolean(!underlyingIssue && !canInspect)
  const hasMeta = Boolean(
    inspectedByName
      || (!periodInspection && !asset.latest_inspection && asset.handover?.resolved_at),
  )

  return (
    <article className={`tool-detail-unit-card tool-detail-unit-card-compact ${issue ? 'is-issue' : ''} ${highlighted ? 'is-highlighted' : ''}`}>
      <div className="tool-detail-unit-head">
        <div className="tool-detail-unit-title">
          <div className="tool-detail-unit-labels">
            <span className="tool-unit-id">Unit {asset.asset_sequence}</span>
            {periodLabel && coverage && (
              <span className={`tool-period-chip ${coverage.covered ? 'is-done' : 'is-pending'}`}>
                {coverage.covered ? 'Sudah diinspeksi' : 'Belum diinspeksi'} · {periodLabel}
              </span>
            )}
          </div>
          <span className="tool-detail-unit-caption">
            {checkedAt ? `Terakhir diperiksa ${formatDateTime(checkedAt)}` : 'Belum ada inspeksi'}
          </span>
        </div>
        <span className={`tool-badge tool-badge-${status.tone}`}>{status.label}</span>
      </div>
      {hasMeta && (
        <div className="tool-detail-unit-meta">
          {inspectedByName && <span>oleh {inspectedByName}</span>}
          {!periodInspection && !asset.latest_inspection && asset.handover?.resolved_at && (
            <span>Serah terima oleh {asset.handover.resolved_by_name || 'petugas'}</span>
          )}
        </div>
      )}
      {coverage && (
        <div className="tool-unit-inspection-evidence">
          <span className="tool-evidence-caption">
            <Icon name="camera" size={12} /> Foto inspeksi{periodLabel ? ` · ${periodLabel}` : ''}
          </span>
          {periodEvidence?.inspectionPhotoPaths?.length ? (
            <EvidenceThumbs paths={periodEvidence.inspectionPhotoPaths} />
          ) : (
            <span className="tool-evidence-empty">
              {coverage.covered ? 'Foto inspeksi tidak tersedia.' : `Belum ada inspeksi pada ${periodLabel || 'periode ini'}.`}
            </span>
          )}
          {periodEvidence?.handoverPhotoPaths?.length > 0 && (
            <div className="tool-unit-handover-evidence">
              <span className="tool-evidence-caption">
                <Icon name="camera" size={12} /> Bukti serah terima{periodLabel ? ` · ${periodLabel}` : ''}
              </span>
              <EvidenceThumbs paths={periodEvidence.handoverPhotoPaths} />
            </div>
          )}
        </div>
      )}
      {issue?.note && <p className="tool-detail-unit-note">{issue.note}</p>}
      {issue && (
        <span className="tool-detail-unit-hint">
          <Icon name="clock" size={12} />
          {toolIssueStatus(issue)}
        </span>
      )}
      {(showResolve || showInspect || showReadOnly) && (
        <div className="tool-detail-unit-actions">
          {showResolve && (
            <button
              type="button"
              className="tool-action-btn is-warning"
              disabled={submitting || !toolIssueReadyForK3At(issue)}
              onClick={() => onResolve?.(asset)}
            >
              <Icon name="check-circle" size={12} /> Konfirmasi Penerimaan
            </button>
          )}
          {showInspect && (
            <button
              type="button"
              className="tool-action-btn"
              disabled={submitting}
              onClick={() => onInspect?.(asset)}
            >
              <Icon name="shield" size={12} /> Inspeksi
            </button>
          )}
          {showReadOnly && (
            <span className="tool-detail-unit-hint">
              <Icon name="shield" size={12} /> Hanya lihat
            </span>
          )}
        </div>
      )}
    </article>
  )
}

function ToolHistoryList({ entries = [], assets = [] }) {
  if (!entries.length) {
    return <p className="tool-muted">Belum ada riwayat penggantian untuk alat ini.</p>
  }

  const orderedEntries = [...entries].sort((a, b) => {
    const aTime = new Date(a.resolved_at || a.handover_verified_at || a.opened_at || 0).getTime()
    const bTime = new Date(b.resolved_at || b.handover_verified_at || b.opened_at || 0).getTime()
    return bTime - aTime
  })

  return (
    <ol className="tool-history-timeline">
      {orderedEntries.map((entry) => {
        const sequence = assets.find((asset) => String(asset.id) === String(entry.asset_id))?.asset_sequence
        return (
          <li key={entry.issue_id} className="tool-history-timeline-item">
            <span className="tool-history-timeline-marker"><Icon name="refresh-cw" size={13} /></span>
            <article className="tool-history-entry">
              <div className="tool-history-entry-head">
                <div>
                  <span className="tool-history-eyebrow">Penggantian alat</span>
                  <strong>{sequence ? `Unit ${sequence}` : 'Unit alat'}</strong>
                </div>
                <span className="tool-history-status">Selesai</span>
              </div>
              <ToolIssueTimeline issue={entry} />
              <dl className="tool-history-facts">
                <div>
                  <dt>Umur saat rusak</dt>
                  <dd>{entry.age_at_failure_months == null ? 'Belum diketahui' : ageLabel(entry.age_at_failure_months)}</dd>
                </div>
                <div>
                  <dt>Standar masa pakai</dt>
                  <dd>{entry.standard_life_months == null ? 'Belum diisi' : ageLabel(entry.standard_life_months)}</dd>
                </div>
              </dl>
              {entry.damaged_before_life && <span className="tool-warning">Rusak sebelum masa pakai</span>}
            </article>
          </li>
        )
      })}
    </ol>
  )
}

function ToolDetailContent({
  item,
  assets = [],
  history = [],
  month,
  activeTab = 'units',
  onTabChange,
  canInspect = false,
  canResolveIssue = false,
  canViewToolIssues = false,
  canViewIssueCounts = false,
  future = false,
  submitting = false,
  highlightedIssueId = null,
  rangeStart = null,
  onInspect,
  onResolve,
}) {
  const periodMonth = month || currentConditionMonth()
  const periodLabel = rangeStart ? rangeLabel(rangeStart) : conditionMonthLabel(periodMonth)
  const coverageById = new Map(assets.map((asset) => [String(asset.id), assetPeriodCoverage(asset, periodMonth, rangeStart)]))
  const evidenceById = new Map(assets.map((asset) => [String(asset.id), assetPeriodEvidence(asset, periodMonth, rangeStart)]))
  const presentAssets = assets.filter((asset) => coverageById.get(String(asset.id))?.present !== false)
  const coveredAssets = presentAssets.filter((asset) => coverageById.get(String(asset.id))?.covered)
  const uncheckedAssets = presentAssets.filter((asset) => !coverageById.get(String(asset.id))?.covered)
  const checkedCount = coveredAssets.length
  const uncheckedCount = uncheckedAssets.length
  const issueCount = assets.filter((asset) => asset.open_issue).length
  const goodCount = presentAssets.filter((asset) => {
    const issue = canViewToolIssues ? asset.open_issue : null
    return assetStatus(issue ? asset : { ...asset, open_issue: null }).tone === 'success'
  }).length
  const statusForAsset = (asset) => {
    const issue = canViewToolIssues ? asset.open_issue : null
    return assetStatus(issue ? asset : { ...asset, open_issue: null })
  }
  const attentionAssets = presentAssets.filter((asset) => {
    const checked = Boolean(coverageById.get(String(asset.id))?.covered)
    return !checked || statusForAsset(asset).tone === 'danger'
  })
  const attentionCount = attentionAssets.length
  const [unitFilter, setUnitFilter] = useState('all')

  const filteredAssets = unitFilter === 'unchecked'
    ? uncheckedAssets
    : unitFilter === 'attention'
      ? attentionAssets
      : assets
  const tabs = [
    { id: 'units', label: 'Unit & Inspeksi', count: assets.length },
    { id: 'age', label: 'Umur & Bukti', count: assets.length },
    ...(canViewToolIssues ? [{ id: 'history', label: 'Riwayat Penggantian', count: history.length }] : []),
  ]

  return (
    <div className="tool-detail-content">
      <div className="tool-detail-summary">
        <div>
          <span className="tool-detail-eyebrow">Informasi alat</span>
          <strong>{item.unit}{item.specification ? ` · ${item.specification}` : ''}</strong>
          <span>
            {rangeStart
              ? `Status inspeksi mengikuti rentang tanggal ${periodLabel}. Serah terima alat pengganti tidak menggantikan inspeksi.`
              : `Status inspeksi mengikuti periode ${periodLabel}. Serah terima alat pengganti dihitung sudah diinspeksi pada bulannya.`}
          </span>
        </div>
        <div className="tool-detail-summary-meta">
          <span><strong>{presentAssets.length}</strong> unit fisik</span>
          <span className="is-success"><strong>{checkedCount}</strong> sudah diinspeksi</span>
          <span className={uncheckedCount > 0 ? 'is-warning' : ''}><strong>{uncheckedCount}</strong> belum diinspeksi</span>
          {canViewIssueCounts && <span className={issueCount > 0 ? 'is-warning' : ''}><strong>{issueCount}</strong> laporan terbuka</span>}
        </div>
      </div>

      <div className="tool-detail-tabs" role="tablist" aria-label={`Rincian ${item.name}`}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`tool-detail-tab ${activeTab === tab.id ? 'is-active' : ''}`}
            onClick={() => onTabChange?.(tab.id)}
          >
            {tab.label}
            <span>{tab.count}</span>
          </button>
        ))}
      </div>

      {activeTab === 'units' && (
        <section className="tool-detail-panel" role="tabpanel">
          <div className="tool-detail-panel-heading">
            <div>
              <h3>Unit & inspeksi</h3>
              <p>Periksa status setiap unit dan buka form inspeksi tanpa memanjangkan tabel utama.</p>
            </div>
            <div className="tool-detail-stat-grid">
              <div><strong>{checkedCount}/{presentAssets.length}</strong><span>Sudah diinspeksi</span></div>
              <div className={uncheckedCount > 0 ? 'is-warning' : ''}><strong>{uncheckedCount}</strong><span>Belum diinspeksi</span></div>
              <div><strong>{goodCount}</strong><span>Baik</span></div>
              <div className={attentionCount > 0 ? 'is-warning' : ''}><strong>{attentionCount}</strong><span>Perlu perhatian</span></div>
            </div>
          </div>
          {assets.length > 0 && (
            <div className="tool-unit-filter-bar" role="group" aria-label="Filter unit inspeksi">
              <span className="tool-unit-filter-label">Tampilkan</span>
              <div className="tool-unit-filter-options">
                {[
                  { id: 'all', label: 'Semua', count: assets.length },
                  { id: 'unchecked', label: 'Belum diperiksa', count: uncheckedAssets.length },
                  { id: 'attention', label: 'Perlu perhatian', count: attentionCount },
                ].map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    className={`tool-unit-filter ${unitFilter === filter.id ? 'is-active' : ''}`}
                    aria-pressed={unitFilter === filter.id}
                    onClick={() => setUnitFilter(filter.id)}
                  >
                    {filter.label}<span>{filter.count}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {assets.length ? (
            filteredAssets.length ? (
              <div className="tool-detail-unit-list">
                {filteredAssets.map((asset) => (
                  <UnitInspectionCard
                    key={asset.id}
                    asset={asset}
                    coverage={coverageById.get(String(asset.id)) || null}
                    periodEvidence={evidenceById.get(String(asset.id)) || null}
                    periodLabel={periodLabel}
                    canInspect={canInspect}
                    canResolveIssue={canResolveIssue}
                    canViewToolIssues={canViewToolIssues}
                    future={future}
                    submitting={submitting}
                    highlightedIssueId={highlightedIssueId}
                    onInspect={(target) => onInspect?.(item, target)}
                    onResolve={(target) => onResolve?.(item, target)}
                  />
                ))}
              </div>
            ) : (
              <div className="tool-detail-empty">Tidak ada unit yang sesuai dengan filter ini.</div>
            )
          ) : (
            <div className="tool-detail-empty">Belum ada unit fisik untuk alat ini.</div>
          )}
        </section>
      )}

      {activeTab === 'age' && (
        <section className="tool-detail-panel" role="tabpanel">
          <div className="tool-detail-panel-heading">
            <div>
              <h3>Umur & bukti</h3>
              <p>Semua unit ditampilkan sekaligus. Gulir isi modal untuk melihat unit lainnya.</p>
            </div>
          </div>
          {assets.length ? (
            <div className="tool-matrix-units tool-detail-age-grid">
              {assets.map((asset) => (
                <UnitDetailCard
                  key={asset.id}
                  asset={asset}
                  coverage={coverageById.get(String(asset.id)) || null}
                  periodEvidence={evidenceById.get(String(asset.id)) || null}
                  periodLabel={periodLabel}
                  highlightedIssueId={highlightedIssueId}
                  canViewToolIssues={canViewToolIssues}
                />
              ))}
            </div>
          ) : (
            <div className="tool-detail-empty">Belum ada unit fisik untuk alat ini.</div>
          )}
        </section>
      )}

      {activeTab === 'history' && canViewToolIssues && (
        <section className="tool-detail-panel" role="tabpanel">
          <div className="tool-detail-panel-heading">
            <div>
              <h3>Riwayat penggantian</h3>
              <p>Riwayat kerusakan, verifikasi, serah terima, dan bukti terkait.</p>
            </div>
          </div>
          <ToolHistoryList entries={history} assets={assets} />
        </section>
      )}
    </div>
  )
}

export default function UlpToolInspectionMatrix({
  items = [],
  assets = [],
  history = [],
  canManage = false,
  canInspect = false,
  canResolveIssue = false,
  canViewToolIssues = false,
  canViewIssueCounts = false,
  showInspections = true,
  future = false,
  inspectionStatus = 'ready',
  isDefaultVehicle = false,
  vehicleLabel = '',
  month,
  rangeStart = null,
  contractUuid,
  up3Uuid,
  ulpId,
  highlightedIssueId = null,
  onNoteChange,
  onChanged,
  onMessage,
  onEditorStateChange,
}) {
  const [editor, setEditor] = useState(null)
  const [inspectForm, setInspectForm] = useState({ condition: 'GOOD', inspectedAt: pontianakInputValue(), note: '', files: [] })
  const [resolveForm, setResolveForm] = useState({ resolvedAt: pontianakInputValue(), note: '', files: [] })
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [detailModal, setDetailModal] = useState(null)
  const [query, setQuery] = useState('')
  const [onlyAttention, setOnlyAttention] = useState(false)
  const [inspectionFilter, setInspectionFilter] = useState('all')
  const editorInitRef = useRef(null)
  const columnCount = showInspections ? 8 : 7
  const periodMonth = month || currentConditionMonth()
  const periodLabel = rangeStart ? rangeLabel(rangeStart) : conditionMonthLabel(periodMonth)
  const coverageSummary = useMemo(
    () => summarizeAssetCoverage(assets, periodMonth, rangeStart),
    [assets, periodMonth, rangeStart],
  )
  const coverageByAsset = useMemo(
    () => new Map(coverageSummary.rows.map(({ asset, coverage }) => [String(asset.id), coverage])),
    [coverageSummary],
  )

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return groupConditionItems(items)
      .map(([category, rows]) => [
        category,
        rows.filter((item) => {
          if (onlyAttention) {
            const result = evaluateCondition(item)
            const hasIssue = canViewIssueCounts && assets.some(
              (asset) => asset.equipment_id === item.equipment_id && asset.open_issue,
            )
            if (!hasIssue && !['non_compliant', 'invalid'].includes(result.status)) return false
          }
          if (showInspections && inspectionFilter !== 'all') {
            const matches = coverageSummary.rows.some(({ asset, coverage }) => (
              asset.equipment_id === item.equipment_id
              && coverage.present
              && (inspectionFilter === 'uninspected' ? !coverage.covered : coverage.covered)
            ))
            if (!matches) return false
          }
          if (!needle) return true
          return [item.name, item.specification, item.unit, category]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(needle))
        }),
      ])
      .filter(([, rows]) => rows.length > 0)
  }, [assets, canViewIssueCounts, coverageSummary, inspectionFilter, items, onlyAttention, query, showInspections])
  const visibleItemCount = groups.reduce((total, [, rows]) => total + rows.length, 0)
  const editorItem = editor ? items.find((item) => item.key === editor.itemKey) || null : null
  const detailItem = detailModal ? items.find((item) => item.key === detailModal.itemKey) || null : null
  const detailAssets = detailItem
    ? assets.filter((asset) => asset.equipment_id === detailItem.equipment_id)
    : []
  const detailHistory = detailItem
    ? history.filter((entry) => entry.equipment_name === detailItem.name)
    : []

  useEffect(() => {
    onEditorStateChange?.({ dirty: Boolean(editor), busy: submitting })
    return () => onEditorStateChange?.({ dirty: false, busy: false })
  }, [editor, submitting, onEditorStateChange])

  const formDirty = (() => {
    if (!editor) return false
    const init = editorInitRef.current || {}
    if (editor.mode === 'inspect') {
      return inspectForm.condition !== init.condition
        || inspectForm.inspectedAt !== init.inspectedAt
        || inspectForm.note !== init.note
        || inspectForm.files.length > 0
    }
    return resolveForm.resolvedAt !== init.resolvedAt
      || resolveForm.note !== init.note
      || resolveForm.files.length > 0
  })()

  const confirmSwitch = (assetId) => {
    if (!editor || editor.asset.id === assetId) return true
    return window.confirm('Isian unit ini belum disimpan. Pindah ke unit lain?')
  }

  const openInspect = (item, asset) => {
    if (submitting || !canInspect || !canViewToolIssues || asset.open_issue || future) return
    if (!confirmSwitch(asset.id)) return
    const init = { condition: 'GOOD', inspectedAt: pontianakInputValue(), note: '' }
    editorInitRef.current = init
    setDetailModal(null)
    setEditor({ mode: 'inspect', itemKey: item.key, asset })
    setInspectForm({ ...init, files: [] })
    setFormError('')
  }

  const openResolve = (item, asset) => {
    if (submitting || !canResolveIssue || !toolIssueReadyForK3At(asset.open_issue) || future) return
    if (!confirmSwitch(asset.id)) return
    const init = {
      resolvedAt: pontianakInputValue(),
      note: '',
    }
    editorInitRef.current = init
    setDetailModal(null)
    setEditor({ mode: 'resolve', itemKey: item.key, asset })
    setResolveForm({ ...init, files: [] })
    setFormError('')
  }

  const openDetails = (item, tab = 'units') => {
    if (submitting) return
    setEditor(null)
    setDetailModal({ itemKey: item.key, tab })
    setFormError('')
  }

  const closeEditor = () => {
    setEditor(null)
    setFormError('')
  }

  const closeDetails = () => {
    if (submitting) return
    setDetailModal(null)
  }

  const requestEditorClose = () => {
    if (submitting) return
    if (formDirty && !window.confirm('Isian belum disimpan. Tutup formulir?')) return
    closeEditor()
  }

  const requestModalClose = () => {
    if (editor) {
      requestEditorClose()
      return
    }
    closeDetails()
  }


  const submitInspection = async (event) => {
    event.preventDefault()
    if (!editor) return
    setFormError('')
    if (!inspectForm.inspectedAt) { setFormError('Tanggal dan waktu inspeksi wajib diisi.'); return }
    if (inspectForm.condition === 'DAMAGED' && !inspectForm.note.trim()) {
      setFormError('Catatan kerusakan wajib diisi.')
      return
    }
    if (!inspectForm.files.length) { setFormError('Minimal satu foto bukti wajib diunggah.'); return }
    setSubmitting(true)
    try {
      const paths = []
      for (const file of inspectForm.files) {
        const prepared = await prepareToolEvidence(file)
        paths.push(await uploadToolEvidence({
          contractId: contractUuid,
          up3Id: up3Uuid,
          ulpId,
          assetId: editor.asset.id,
          file: prepared,
        }))
      }
      const result = await submitToolInspection({
        assetId: editor.asset.id,
        inspectedAt: inputValueToIso(inspectForm.inspectedAt),
        condition: inspectForm.condition,
        note: inspectForm.note.trim(),
        photoPaths: paths,
      })
      onMessage?.(result?.issue
        ? `Kerusakan ${editor.asset.equipment_name} dicatat. Laporan menunggu verifikasi Koordinator ULP.`
        : `Kondisi ${editor.asset.equipment_name} unit ${editor.asset.asset_sequence} tersimpan sebagai Baik.`)
      setEditor(null)
      await onChanged?.()
    } catch (submitError) {
      setFormError(submitError.message)
    } finally {
      setSubmitting(false)
    }
  }

  const submitResolution = async (event) => {
    event.preventDefault()
    if (!toolIssueReadyForK3At(editor?.asset?.open_issue)) return
    setFormError('')
    if (!resolveForm.resolvedAt) { setFormError('Tanggal dan waktu penerimaan akhir wajib diisi.'); return }
    if (!resolveForm.note.trim()) { setFormError('Catatan penerimaan akhir wajib diisi.'); return }
    if (!resolveForm.files.length) { setFormError('Minimal satu foto bukti penerimaan alat pengganti wajib diunggah.'); return }
    setSubmitting(true)
    try {
      const issue = editor.asset.open_issue
      const paths = []
      for (const file of resolveForm.files) {
        const prepared = await prepareToolEvidence(file)
        paths.push(await uploadToolEvidence({
          contractId: contractUuid,
          up3Id: up3Uuid,
          ulpId,
          assetId: editor.asset.id,
          file: prepared,
        }))
      }
      await resolveToolIssue({
        issueId: issue.id,
        resolvedAt: inputValueToIso(resolveForm.resolvedAt),
        note: resolveForm.note.trim(),
        photoPaths: paths,
        expectedRevision: issue.revision,
      })
      onMessage?.(`Penerimaan ${editor.asset.equipment_name} unit ${editor.asset.asset_sequence} dikonfirmasi. Laporan kerusakan selesai; alat pengganti aktif pada unit yang sama dan tercatat sudah diperiksa.`)
      setEditor(null)
      await onChanged?.()
    } catch (submitError) {
      setFormError(submitError.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (!items.length) {
    return <p className="tool-empty">Tidak ada peralatan pada template kendaraan ini.</p>
  }

  return (
    <div className="tool-sheet">
      {showInspections && (
        <div className="tool-inspection-overview" aria-label={`Ringkasan inspeksi ${periodLabel}`}>
          <div className="tool-inspection-overview-head">
            <span className="tool-inspection-overview-title">
              <Icon name="shield" size={14} />
              Ringkasan inspeksi · {periodLabel}
            </span>
            <span className="tool-inspection-overview-hint">
              {inspectionStatus === 'ready'
                ? (rangeStart
                  ? `Unit fisik dihitung sekali per rentang tanggal. Inspeksi pada ${periodLabel} dihitung sudah diinspeksi; serah terima pengganti tidak menggantikan inspeksi. Klik angka untuk menyaring daftar alat.`
                  : `Unit fisik dihitung sekali. Inspeksi atau serah terima alat pengganti pada ${periodLabel} dihitung sudah diinspeksi. Klik angka untuk menyaring daftar alat.`)
                : inspectionStatus === 'error'
                  ? 'Ringkasan inspeksi tidak tersedia.'
                  : 'Memuat ringkasan inspeksi…'}
            </span>
          </div>
          {inspectionStatus === 'ready' && (
            <div className="tool-inspection-overview-stats" role="group" aria-label="Saring alat menurut status inspeksi">
              <button
                type="button"
                className={`tool-inspection-stat ${inspectionFilter === 'all' ? 'is-active' : ''}`}
                aria-label={`Total alat: ${coverageSummary.total}`}
                aria-pressed={inspectionFilter === 'all'}
                onClick={() => setInspectionFilter('all')}
              >
                <strong>{coverageSummary.total}</strong>
                <span>Total alat</span>
              </button>
              <button
                type="button"
                className={`tool-inspection-stat ${coverageSummary.inspected > 0 ? 'is-success' : ''} ${inspectionFilter === 'inspected' ? 'is-active' : ''}`}
                aria-label={`Sudah diinspeksi: ${coverageSummary.inspected} alat`}
                aria-pressed={inspectionFilter === 'inspected'}
                onClick={() => setInspectionFilter((current) => (current === 'inspected' ? 'all' : 'inspected'))}
              >
                <strong>{coverageSummary.inspected}</strong>
                <span>Sudah diinspeksi</span>
              </button>
              <button
                type="button"
                className={`tool-inspection-stat ${coverageSummary.uninspected > 0 ? 'is-warning' : ''} ${inspectionFilter === 'uninspected' ? 'is-active' : ''}`}
                aria-label={`Belum diinspeksi: ${coverageSummary.uninspected} alat`}
                aria-pressed={inspectionFilter === 'uninspected'}
                onClick={() => setInspectionFilter((current) => (current === 'uninspected' ? 'all' : 'uninspected'))}
              >
                <strong>{coverageSummary.uninspected}</strong>
                <span>Belum diinspeksi</span>
              </button>
            </div>
          )}
        </div>
      )}
      <div className="tool-sheet-toolbar">
        <div className="tool-sheet-search">
          <Icon name="search" size={14} />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari alat atau spesifikasi"
            aria-label="Cari alat"
          />
          {query && (
            <button type="button" className="tool-sheet-clear" onClick={() => setQuery('')} aria-label="Hapus pencarian">
              <Icon name="close" size={12} />
            </button>
          )}
        </div>
        <label className={`tool-sheet-toggle ${onlyAttention ? 'is-active' : ''}`}>
          <input type="checkbox" checked={onlyAttention} onChange={(event) => setOnlyAttention(event.target.checked)} />
          <Icon name="filter" size={13} />
          Hanya perlu perhatian
        </label>
        <span className="tool-sheet-count">{visibleItemCount} dari {items.length} jenis alat</span>
      </div>
      <div className="tool-matrix-wrap">
        <table className={`tool-matrix ${showInspections ? 'has-inspections' : 'no-inspections'}`} aria-label="Rekap peralatan dan inspeksi">
          <thead>
            <tr>
              <th scope="col">
                <span className="tool-matrix-th"><Icon name="operations" size={13} /> Peralatan</span>
              </th>
              <th scope="col" className="is-num tool-matrix-contract">
                <span className="tool-matrix-th"><Icon name="layers" size={13} /> Kontrak</span>
              </th>
              <th scope="col" className="is-num tool-matrix-present">
                <span className="tool-matrix-th"><Icon name="dashboard" size={13} /> Ada di ULP</span>
              </th>
              <th scope="col" className="is-num tool-matrix-qty">
                <span className="tool-matrix-th"><Icon name="check-circle" size={13} />Baik</span>
              </th>
              <th scope="col" className="is-num tool-matrix-qty">
                <span className="tool-matrix-th"><Icon name="alert-triangle" size={13} />Rusak</span>
              </th>
              <th scope="col" className="is-num">
                <span className="tool-matrix-th"><Icon name="pie-chart" size={13} />%</span>
              </th>
              {showInspections && (
                <th scope="col" className="tool-matrix-inspection">
                  <span className="tool-matrix-th"><Icon name="shield" size={13} /> Inspeksi per unit</span>
                </th>
              )}
              <th scope="col" className="tool-matrix-status">
                <span className="tool-matrix-th"><Icon name="info" size={13} /> Status</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.map(([category, rows]) => (
              <Fragment key={category}>
                <tr className="tool-matrix-category">
                  <th colSpan={columnCount}>{category}<span>{rows.length} jenis</span></th>
                </tr>
              {rows.map((item, rowIndex) => {
                const result = evaluateCondition(item)
                const unitAssets = assets.filter((asset) => asset.equipment_id === item.equipment_id)
                const issueCount = unitAssets.filter((asset) => asset.open_issue).length
                const itemHistory = history.filter((entry) => entry.equipment_name === item.name)
                const percentage = result.percentage == null
                  ? null
                  : Math.max(0, Math.min(100, Number(result.percentage.toFixed(1))))
                const percentageTone = percentage == null ? '' : percentage >= 100 ? '' : percentage >= 50 ? 'is-warning' : 'is-danger'
                const unitCoverage = unitAssets.map((asset) => ({
                  asset,
                  coverage: coverageByAsset.get(String(asset.id)) || { present: true, covered: false },
                }))
                const presentUnitAssets = unitCoverage.filter(({ coverage }) => coverage.present)
                const checkedCount = presentUnitAssets.filter(({ coverage }) => coverage.covered).length
                const uncheckedCount = presentUnitAssets.length - checkedCount
                const goodCount = presentUnitAssets.filter(({ asset }) => {
                  const issue = canViewToolIssues ? asset.open_issue : null
                  return assetStatus(issue ? asset : { ...asset, open_issue: null }).tone === 'success'
                }).length
                return (
                  <Fragment key={item.key}>
                    <tr className={`tool-matrix-row ${result.status === 'non_compliant' ? 'is-non-compliant' : ''} ${rowIndex % 2 === 1 ? 'is-zebra' : ''}`}>
                      <td className="tool-matrix-tool">
                        <div className="tool-name">
                          <span className="tool-name-icon"><Icon name="operations" size={13} /></span>
                          <div className="tool-name-body">
                            <strong>{item.name}</strong>
                            <span className="tool-muted">{item.unit}{item.specification ? ` · ${item.specification}` : ''}</span>
                          </div>
                        </div>
                        <details className="uc-note">
                          <summary><Icon name="info" size={11} /> Catatan{item.note ? ' terisi' : ''}</summary>
                          {canManage ? (
                            <textarea
                              aria-label={`Catatan ${item.name}`}
                              maxLength={2000}
                              value={item.note || ''}
                              onChange={(event) => onNoteChange?.(item, event.target.value)}
                            />
                          ) : <p>{item.note || 'Tidak ada catatan.'}</p>}
                        </details>
                      </td>
                      <td className="tool-matrix-number tool-matrix-contract"><span className="tool-qty-value">{item.required_qty}</span></td>
                      <td className="tool-matrix-number tool-matrix-present"><span className="tool-qty-value">{item.required_qty}</span></td>
                      <td className="tool-matrix-number tool-matrix-qty">
                        <span className="tool-qty-value" title="Otomatis dari inspeksi dan serah terima">{item.good_qty ?? '-'}</span>
                      </td>
                      <td className="tool-matrix-number tool-matrix-qty">
                        <span className="tool-qty-value" title="Otomatis dari inspeksi dan serah terima">{item.bad_qty ?? '-'}</span>
                      </td>
                      <td className="tool-matrix-number tool-matrix-percent">
                        {percentage == null ? (
                          <span className="tool-percent-value is-muted">-</span>
                        ) : (
                          <span className="tool-percent">
                            <span className="tool-percent-track" aria-hidden="true">
                              <span className={`tool-percent-fill ${percentageTone}`} style={{ width: `${percentage}%` }} />
                            </span>
                            <span className="tool-percent-value">{percentage}%</span>
                          </span>
                        )}
                      </td>
                      {showInspections && (
                        <td className="tool-matrix-inspection">
                          {(inspectionStatus === 'idle' || inspectionStatus === 'loading') && <span className="tool-muted">Memuat rincian unit…</span>}
                          {inspectionStatus === 'error' && <span className="tool-muted">Rincian unit tidak tersedia.</span>}
                          {inspectionStatus === 'ready' && unitAssets.length > 0 && (
                            <div className="tool-matrix-inspection-summary">
                              <div className="tool-inspection-summary-stats">
                                <span><strong>{checkedCount}/{presentUnitAssets.length}</strong> sudah diinspeksi</span>
                                <span className={uncheckedCount > 0 ? 'is-warning' : ''}><strong>{uncheckedCount}</strong> belum diinspeksi</span>
                                <span><strong>{goodCount}</strong> baik</span>
                                {canViewIssueCounts && issueCount > 0 && (
                                  <span className="is-warning"><strong>{issueCount}</strong> laporan</span>
                                )}
                              </div>
                              <div className="tool-matrix-inspection-actions">
                                <button type="button" className="tool-action-btn" onClick={() => openDetails(item, 'units')}>
                                  <Icon name="layers" size={12} /> Lihat rincian
                                </button>
                              </div>
                            </div>
                          )}
                          {inspectionStatus === 'ready' && !unitAssets.length && <span className="tool-muted">Belum ada unit fisik.</span>}
                        </td>
                      )}
                      <td className="tool-matrix-status">
                        <div className="tool-status-block">
                          <ConditionBadge status={result.status} />
                          {result.status === 'non_compliant' && (
                            <span className="tool-status-note is-danger">
                              <Icon name="alert-triangle" size={11} />
                              {Number(item.bad_qty) > 0 ? 'Ada kondisi rusak' : 'Jumlah baik kurang'}
                            </span>
                          )}
                          {result.status === 'invalid' && (
                            <span className="tool-status-note is-danger">
                              <Icon name="x-circle" size={11} />
                              {result.issue || 'Periksa jumlah kondisi.'}
                            </span>
                          )}
                          {isDefaultVehicle && (
                            <span className="tool-status-note">
                              <Icon name="info" size={11} />
                              Default rekap · belum disimpan bulan ini
                            </span>
                          )}
                          {showInspections && canViewIssueCounts && issueCount > 0 && (
                            <span className="tool-status-note is-warning">
                              <Icon name="alert-triangle" size={11} />
                              {issueCount} issue unit terbuka
                            </span>
                          )}
                          {showInspections && canViewToolIssues && itemHistory.length > 0 && (
                            <button
                              type="button"
                              className="tool-link-button"
                              onClick={() => openDetails(item, 'history')}
                            >
                              <Icon name="refresh-cw" size={11} />
                              Riwayat penggantian ({itemHistory.length})
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  </Fragment>
                )
              })}
            </Fragment>
          ))}
          {!groups.length && (
            <tr>
              <td className="tool-sheet-empty" colSpan={columnCount}>
                <Icon name="search" size={15} />
                <span>
                  {inspectionFilter === 'uninspected' && !query && !onlyAttention
                    ? `Semua alat sudah diinspeksi pada ${periodLabel}.`
                    : inspectionFilter === 'inspected' && !query && !onlyAttention
                      ? `Belum ada alat yang sudah diinspeksi pada ${periodLabel}.`
                      : 'Tidak ada alat yang cocok dengan pencarian atau filter.'}
                </span>
                {inspectionFilter !== 'all' && (
                  <button type="button" className="tool-link-button" onClick={() => setInspectionFilter('all')}>
                    Tampilkan semua alat
                  </button>
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
      <Modal
        open={Boolean(editor || (detailModal && detailItem))}
        onClose={requestModalClose}
        size={editor ? 'large' : 'wide'}
        className={editor ? 'tool-editor-modal' : 'tool-detail-modal'}
        dismissDisabled={submitting}
        title={editor
          ? editor.mode === 'inspect'
            ? `Isi Inspeksi · ${editorItem?.name || editor?.asset.equipment_name || 'Alat'}`
            : `Konfirmasi Penerimaan Alat Pengganti · ${editorItem?.name || editor?.asset.equipment_name || 'Alat'}`
          : `Rincian Peralatan · ${detailItem?.name || 'Alat'}${vehicleLabel ? ` · ${vehicleLabel}` : ''}`}
        footer={editor ? (
          <div className="tool-modal-actions">
            <Button variant="ghost" disabled={submitting} onClick={requestEditorClose}>Batal</Button>
            <Button
              variant="primary"
              disabled={submitting}
              onClick={editor?.mode === 'inspect' ? submitInspection : submitResolution}
            >
              {submitting ? 'Menyimpan...' : editor?.mode === 'inspect' ? 'Simpan Inspeksi' : 'Konfirmasi Penerimaan'}
            </Button>
          </div>
        ) : (
          <div className="tool-modal-actions">
            <Button variant="secondary" onClick={closeDetails}>Tutup</Button>
          </div>
        )}
      >
        {editor ? (
          editor.mode === 'inspect' ? (
            <form className="tool-form" onSubmit={submitInspection}>
              {formError && <Alert tone="danger">{formError}</Alert>}
              <ModalScope editor={editor} vehicleLabel={vehicleLabel} />
              <div className="tool-form-grid">
                <FormField label="Kondisi alat" required>
                  <Select value={inspectForm.condition} onChange={(event) => setInspectForm((current) => ({ ...current, condition: event.target.value }))}>
                    <option value="GOOD">Baik</option>
                    <option value="DAMAGED">Rusak</option>
                  </Select>
                </FormField>
                <FormField label="Tanggal & waktu inspeksi" required>
                  <Input
                    type="datetime-local"
                    value={inspectForm.inspectedAt}
                    min={editor.asset.commissioned_at ? pontianakInputValue(new Date(editor.asset.commissioned_at)) : undefined}
                    max={pontianakInputValue()}
                    onChange={(event) => setInspectForm((current) => ({ ...current, inspectedAt: event.target.value }))}
                  />
                </FormField>
                <FormField label={inspectForm.condition === 'DAMAGED' ? 'Catatan kerusakan' : 'Catatan'} required={inspectForm.condition === 'DAMAGED'}>
                  <Textarea
                    rows={2}
                    maxLength={2000}
                    value={inspectForm.note}
                    onChange={(event) => setInspectForm((current) => ({ ...current, note: event.target.value }))}
                    placeholder={inspectForm.condition === 'DAMAGED' ? 'Jelaskan kerusakan yang ditemukan' : 'Catatan pemeriksaan (opsional)'}
                  />
                </FormField>
                <FormField label="Foto bukti" required>
                  <PhotoPicker
                    files={inspectForm.files}
                    disabled={submitting}
                    onChange={(files) => setInspectForm((current) => ({ ...current, files }))}
                  />
                </FormField>
              </div>
              {inspectForm.condition === 'DAMAGED' && (
                <Alert tone="warning">
                  Kondisi Rusak membuka laporan kerusakan. Laporan tetap terbuka sampai Koordinator ULP menyerahkan
                  alat pengganti kepada K3 dan K3 mengonfirmasi penerimaan akhir.
                </Alert>
              )}
            </form>
          ) : (
            <form className="tool-form" onSubmit={submitResolution}>
              {formError && <Alert tone="danger">{formError}</Alert>}
              <ModalScope editor={editor} vehicleLabel={vehicleLabel} />
              <div className="tool-issue-scope">
                <span>Ditemukan {formatDateTime(editor.asset.open_issue?.opened_at)}</span>
                <span>{agePhrase(editor.asset.open_issue?.age_at_failure_months, 'Umur saat rusak')} · standar {editor.asset.open_issue?.standard_life_months == null ? 'belum diisi' : ageLabel(editor.asset.open_issue.standard_life_months)}</span>
                {editor.asset.open_issue?.damaged_before_life && <span className="tool-warning">Rusak sebelum masa pakai standar</span>}
              </div>
              <details className="tool-issue-history-details">
                <summary>Riwayat tahap sebelumnya</summary>
                <ToolIssueTimeline issue={editor.asset.open_issue} compact />
              </details>
              <div className="tool-form-grid">
                <FormField label="Tanggal & waktu penerimaan akhir" required>
                  <Input
                    type="datetime-local"
                    value={resolveForm.resolvedAt}
                    min={toolIssueReadyForK3At(editor.asset.open_issue) ? pontianakInputValue(new Date(toolIssueReadyForK3At(editor.asset.open_issue))) : undefined}
                    max={pontianakInputValue()}
                    onChange={(event) => setResolveForm((current) => ({ ...current, resolvedAt: event.target.value }))}
                  />
                </FormField>
                <FormField label="Catatan penerimaan akhir" required>
                  <Input
                    value={resolveForm.note}
                    maxLength={2000}
                    placeholder="Tuliskan kondisi alat pengganti saat diterima dari Koordinator ULP."
                    onChange={(event) => setResolveForm((current) => ({ ...current, note: event.target.value }))}
                  />
                </FormField>
              </div>
              <FormField label="Foto bukti penerimaan alat pengganti" required>
                <PhotoPicker
                  files={resolveForm.files}
                  disabled={submitting}
                  onChange={(files) => setResolveForm((current) => ({ ...current, files }))}
                />
              </FormField>
              <Alert tone="info">
                Konfirmasi ini disimpan setelah Anda menerima alat pengganti dari Koordinator ULP, baik melalui
                penyelesaian ULP maupun bantuan Area. Setelah
                dikonfirmasi, laporan kerusakan ditutup dan alat pengganti aktif pada nomor unit yang sama,
                tercatat sudah diperiksa, dan dihitung mulai waktu penerimaan.
              </Alert>
            </form>
          )
        ) : detailItem ? (
          <ToolDetailContent
            item={detailItem}
            month={periodMonth}
            rangeStart={rangeStart}
            assets={detailAssets}
            history={detailHistory}
            activeTab={detailModal?.tab || 'units'}
            onTabChange={(tab) => setDetailModal((current) => current ? { ...current, tab } : current)}
            canInspect={canInspect}
            canResolveIssue={canResolveIssue}
            canViewToolIssues={canViewToolIssues}
            canViewIssueCounts={canViewIssueCounts}
            future={future}
            submitting={submitting}
            highlightedIssueId={highlightedIssueId}
            onInspect={openInspect}
            onResolve={openResolve}
          />
        ) : null}
      </Modal>
    </div>
  )
}
