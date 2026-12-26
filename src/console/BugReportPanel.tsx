/**
 * BugReportPanel — the Console panel's Bugreport tab (console-tabs task, Contract 2), next to
 * Debug. A freetext box + Submit that POSTs to the server's `/api/bug-report`; the server owns
 * the GitHub call and the PAT needed to make it — this component (and everything in
 * `./bugReport.ts` it calls into) never reads, sends, or stores anything token-shaped.
 */
import { useEffect, useState } from 'react'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import {
  BUG_REPORT_TEXT_MAX,
  applySubmitResult,
  buildBugReportBody,
  buildEventLogLines,
  fetchBugReportConfig,
  submitBugReport,
  type BugReportClientContext,
  type BugReportConfigResult,
  type BugReportFormResult,
} from './bugReport'
import './BugReportPanel.css'

export function BugReportPanel({
  active,
  currentScreen,
}: {
  /** Whether the Bugreport tab is the one currently showing — drives the config re-check
   *  ("query GET /api/bug-report/config when the tab opens"). */
  active: boolean
  /** Which screen the user was looking at, for the report's client context — computed by
   *  `ConsolePanel` (it knows the top-level tab; only it can say "overview:board" vs "debug"). */
  currentScreen: string
}) {
  const { session } = useConsole()
  const baseUrl = useConsoleStore((s) => s.baseUrl)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const eventTail = useConsoleStore((s) => s.eventTail)

  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [config, setConfig] = useState<BugReportConfigResult | null>(null)
  const [lastResult, setLastResult] = useState<BugReportFormResult | null>(null)

  useEffect(() => {
    if (!active) return
    let cancelled = false
    setConfig(null) // re-checking — show the loading state again rather than the stale prior one.
    void fetchBugReportConfig(baseUrl).then((r) => {
      if (!cancelled) setConfig(r)
    })
    return () => {
      cancelled = true
    }
  }, [active, baseUrl])

  const configChecked = config !== null
  const configBlocksSubmit = config?.status === 'disabled'
  const submitDisabled =
    submitting || text.trim().length === 0 || !configChecked || configBlocksSubmit

  function onTextChange(next: string) {
    setText(next)
    if (lastResult) setLastResult(null) // stop showing a stale success/error banner once edited.
  }

  async function onSubmit() {
    if (submitDisabled) return
    setSubmitting(true)
    setLastResult(null)
    try {
      const fmtCtx = { viewer: session.activeSeat, catalog: session.catalog }
      const client: BugReportClientContext = {
        appVersion: __UI_VERSION__,
        userAgent: navigator.userAgent,
        seat: activeSeat,
        screen: currentScreen,
      }
      const body = buildBugReportBody(text, client, buildEventLogLines(eventTail, fmtCtx))
      const outcome = await submitBugReport(baseUrl, body)
      const applied = applySubmitResult(text, outcome)
      setText(applied.text)
      setLastResult(applied)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="bugreport-panel">
      <div className="bugreport-panel__hint">
        Describe the problem — what you were doing, what you expected. Your current screen, seat,
        and the event log you've seen are attached automatically.
      </div>

      {!configChecked && (
        <div className="bugreport-panel__notice bugreport-panel__notice--info">
          checking whether bug reporting is available…
        </div>
      )}
      {config?.status === 'disabled' && (
        <div className="bugreport-panel__notice bugreport-panel__notice--info">
          Bug reporting is not configured on this server.
        </div>
      )}
      {config?.status === 'unknown' && (
        <div className="bugreport-panel__notice bugreport-panel__notice--info">
          Couldn't confirm bug reporting is available ({config.error}) — you can still try to
          submit.
        </div>
      )}

      <textarea
        className="bugreport-panel__textarea"
        aria-label="Bug report"
        placeholder="What went wrong?"
        value={text}
        maxLength={BUG_REPORT_TEXT_MAX}
        disabled={configBlocksSubmit}
        onChange={(e) => onTextChange(e.target.value)}
      />
      <div className="bugreport-panel__charcount">
        {text.length} / {BUG_REPORT_TEXT_MAX} characters
      </div>

      <div className="bugreport-panel__actions">
        <button type="button" onClick={() => void onSubmit()} disabled={submitDisabled}>
          {submitting ? 'submitting…' : 'submit'}
        </button>
      </div>

      {lastResult?.phase === 'success' && (
        <div className="bugreport-panel__notice bugreport-panel__notice--success">
          Report filed:{' '}
          <a href={lastResult.successUrl} target="_blank" rel="noreferrer">
            {lastResult.successUrl}
          </a>{' '}
          (#{lastResult.successNumber})
        </div>
      )}
      {lastResult?.phase === 'error' && (
        <div
          className={
            lastResult.unconfigured
              ? 'bugreport-panel__notice bugreport-panel__notice--info'
              : 'bugreport-panel__notice bugreport-panel__notice--error'
          }
        >
          {lastResult.errorMessage}
        </div>
      )}
    </div>
  )
}
