import { EvidenceThumbs, formatDateTime } from './ToolEvidence.jsx'
import { toolIssueTimeline } from '../../data/toolIssueWorkflow.js'

export default function ToolIssueTimeline({ issue, compact = false }) {
  const stages = toolIssueTimeline(issue)
  if (!stages.length) return null
  return (
    <ol className={`tool-issue-timeline${compact ? ' is-compact' : ''}`}>
      {stages.map((stage) => (
        <li key={stage.key} className={`tool-issue-stage is-${stage.tone}`}>
          <span className="tool-issue-stage-dot" aria-hidden="true" />
          <div className="tool-issue-stage-body">
            <div className="tool-issue-stage-head">
              <strong>{stage.title}</strong>
              <time dateTime={stage.at}>{formatDateTime(stage.at)}</time>
            </div>
            <span className="tool-issue-stage-actor">oleh {stage.byName}</span>
            {stage.note && <p className="tool-issue-stage-note">{stage.note}</p>}
            {stage.photos?.length > 0 && (
              <div className="tool-issue-stage-evidence">
                <span>Bukti foto</span>
                <EvidenceThumbs paths={stage.photos} />
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
