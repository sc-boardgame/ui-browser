/**
 * ConnectBar — the browser analog of the terminal's startup connection resolution + `seat`/
 * `hotseat` commands (doc 03 §3.4): a base-URL field, an add-seat token input, a seat dropdown,
 * a hotseat toggle, a connection indicator, a resync button, and a transient notices area — all
 * driven by Stream B's `useConsole().actions` + `consoleStore`. Contains no transport/game logic
 * of its own; every control is a thin call into an already-implemented action.
 *
 * The "Map: live" toggle (hookup Phase 3, doc 02 §2.2) is the manual opt-out over
 * `consoleStore.mapLive` — unlike the other controls here, it has NO session dependency (it's a
 * pure store + persistence action, same shape as `toggleOpen`), so it reads/writes
 * `consoleStore` directly rather than going through `useConsole().actions`.
 */
import { useState } from 'react'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import { connectionLabel } from './connectionLabel'
import { planSeatSubmit } from './connectSubmit'
import './ConnectBar.css'

export function ConnectBar() {
  const { actions } = useConsole()
  const baseUrl = useConsoleStore((s) => s.baseUrl)
  const seats = useConsoleStore((s) => s.seats)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const hotseat = useConsoleStore((s) => s.hotseat)
  const mapLive = useConsoleStore((s) => s.mapLive)
  const setMapLive = useConsoleStore((s) => s.setMapLive)
  const connectionState = useConsoleStore((s) => s.connectionState)
  const notices = useConsoleStore((s) => s.notices)

  const [urlDraft, setUrlDraft] = useState(baseUrl)
  const [token, setToken] = useState('')
  const [addingSeat, setAddingSeat] = useState(false)

  // Compare against the LIVE committed baseUrl (not this render's snapshot) so a blur→click in the
  // same tick can't double-commit or race a stale closure.
  const commitUrl = () => {
    if (urlDraft !== useConsoleStore.getState().baseUrl) actions.connect(urlDraft)
  }

  const submitToken = () => {
    // The URL field is authoritative for the seat we're about to add: a typed OR cleared/blank
    // value is committed via connect() first, so a stale persisted baseUrl can't silently win.
    const plan = planSeatSubmit(urlDraft, useConsoleStore.getState().baseUrl, token)
    if (!plan.submit) return
    if (plan.connectTo !== undefined) actions.connect(plan.connectTo)
    setAddingSeat(true)
    void actions.addSeat(plan.token).finally(() => {
      setAddingSeat(false)
      setToken('')
    })
  }

  const label = connectionLabel(connectionState)

  return (
    <div className="console-connect">
      <div className="console-connect__row">
        <input
          className="console-connect__url"
          type="text"
          aria-label="Server base URL"
          placeholder="leave blank — same-origin proxy (recommended)"
          title="Leave blank to use the built-in same-origin proxy (recommended). An absolute URL (e.g. http://host:7070) reaches a different origin and requires server-side CORS."
          value={urlDraft}
          onChange={(e) => setUrlDraft(e.target.value)}
          onBlur={commitUrl}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitUrl()
          }}
        />
        <input
          className="console-connect__token"
          type="text"
          aria-label="Seat token"
          placeholder="seat token"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submitToken()
          }}
        />
        <button type="button" onClick={submitToken} disabled={addingSeat || !token.trim()}>
          add seat
        </button>
      </div>
      <div className="console-connect__hint">
        Base URL blank = same-origin proxy (recommended). An absolute URL needs server-side CORS.
      </div>
      <div className="console-connect__row">
        <select
          aria-label="Active seat"
          value={activeSeat ?? ''}
          onChange={(e) => void actions.switchSeat(e.target.value)}
          disabled={seats.length === 0}
        >
          {seats.length === 0 && <option value="">(no seats)</option>}
          {seats.map((s) => (
            <option key={s} value={s}>
              {s === activeSeat ? `● ${s}` : s}
            </option>
          ))}
        </select>
        <label className="console-connect__hotseat">
          <input
            type="checkbox"
            checked={hotseat}
            disabled={seats.length < 2}
            onChange={(e) => actions.setHotseat(e.target.checked)}
          />
          hotseat
        </label>
        <label className="console-connect__maplive" title="Map renders the real game once a seat is active; turn off to keep it on mock fixtures.">
          <input type="checkbox" checked={mapLive} onChange={(e) => setMapLive(e.target.checked)} />
          map: live
        </label>
        <span
          className={`console-connect__indicator console-connect__indicator--${label}`}
          aria-label={`connection: ${label}`}
        >
          ● {label}
        </span>
        <button type="button" onClick={() => void actions.resync()}>
          resync
        </button>
      </div>
      {notices.length > 0 && (
        <div className="console-connect__notices" aria-live="polite">
          {notices.slice(-3).map((n, i) => (
            <div key={i} className="console-connect__notice">
              {n}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
