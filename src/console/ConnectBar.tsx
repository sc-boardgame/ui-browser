/**
 * ConnectBar — the browser analog of the terminal's startup connection resolution + `seat`/
 * `hotseat` commands: a base-URL field, an add-seat token input, a seat dropdown, a hotseat
 * toggle, a connection indicator, a resync button, and a transient notices area — all driven by
 * Stream B's `useConsole.actions` + `consoleStore`. Contains no transport/game logic of its own;
 * every control is a thin call into an already-implemented action.
 */
import { useState } from 'react'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import { connectionLabel } from './connectionLabel'
import { planSeatLinkSubmit, planSeatSubmit } from './connectSubmit'
import { parseSeatInput } from './seatInputParse'
import { useNamePlayers } from '../state/playerNames'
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

  const namePlayers = useNamePlayers()

  const [urlDraft, setUrlDraft] = useState(baseUrl)
  const [token, setToken] = useState('')
  const [addingSeat, setAddingSeat] = useState(false)

  // Compare against the LIVE committed baseUrl (not this render's snapshot) so a blur→click in the
  // same tick can't double-commit or race a stale closure.
  const commitUrl = () => {
    if (urlDraft !== useConsoleStore.getState().baseUrl) actions.connect(urlDraft)
  }

  const submitToken = () => {
    // The box accepts three shapes of paste: a bare seat token, the manager's full join link
    // (https://<host>/join#b=...&t=...&p=...), or a bare fragment copied without the link's own
    // prefix — `parseSeatInput` (shared with `../join/joinHandoff.ts`'s own validation, so there is
    // exactly one place that decides what a valid handoff looks like) tells these apart.
    const parsed = parseSeatInput(token)
    if (parsed.kind === 'empty') return

    if (parsed.kind === 'invalidLink') {
      // Fragment-SHAPED input that failed validation: say so specifically, rather than letting it
      // fall through to addSeat as a doomed bearer token and surfacing a confusing "auth error"
      // that gives the user no idea they pasted a mangled link. Clear the box regardless — even a
      // malformed paste may carry a live credential and must not linger.
      useConsoleStore.getState().pushNotice(`join link could not be read — ${parsed.detail}.`)
      setToken('')
      return
    }

    if (parsed.kind === 'link') {
      // A link carries its OWN base URL — decoded, validated, and (unlike the URL field) already
      // normalized — so it governs the seat request directly; the URL field is updated to match
      // so it isn't left showing a stale value.
      const plan = planSeatLinkSubmit(useConsoleStore.getState().baseUrl, parsed.handoff)
      setUrlDraft(parsed.handoff.baseUrl)
      if (plan.connectTo !== undefined) actions.connect(plan.connectTo)
      setAddingSeat(true)
      void actions.addSeat(plan.token).finally(() => {
        setAddingSeat(false)
        setToken('')
      })
      return
    }

    // Bare token: the URL field is authoritative for the seat we're about to add — a typed OR
    // cleared/blank value is committed via connect() first, so a stale persisted baseUrl can't
    // silently win.
    const plan = planSeatSubmit(urlDraft, useConsoleStore.getState().baseUrl, parsed.token)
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
          type="password"
          autoComplete="off"
          aria-label="Seat token"
          placeholder="seat token or join link"
          title="A bare seat token, or the manager's join link (sets the base URL and adds the seat together)."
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
              {namePlayers(s === activeSeat ? `● ${s}` : s)}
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
        <label
          className="console-connect__maplive"
          title="Map renders the real game once a seat is active; turn off to keep it on mock fixtures."
        >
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
        <div className="console-connect__notices" role="log" aria-label="Messages" tabIndex={0}>
          {notices.toReversed().map(({ line, count }) => (
            <div key={line} className="console-connect__notice">
              {count > 1 && <span className="console-connect__notice-count">×{count} </span>}
              {namePlayers(line)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
