/**
 * connectionLabel — maps a `StreamState` (sc-console/core's SSE reconnect state machine) to the
 * status-line/connection-indicator segment, mirroring `ui-console/src/tui/screens.ts`'s
 * `connectionLabel` exactly (Node-only file, not importable here — the browser console
 * re-derives the same mapping as its own tiny pure module, per doc 03 §3.4).
 *
 * Used both by `ConnectBar`'s `●live`/`reconnecting`/`resyncing`/`offline` indicator and by the
 * status-line header's `formatStatusLine(status, { connection })` argument.
 */
import type { StreamState } from 'sc-console/core'

export type ConnectionLabel = 'live' | 'reconnecting' | 'resyncing' | 'offline'

export function connectionLabel(state: StreamState): ConnectionLabel {
  switch (state) {
    case 'live':
      return 'live'
    case 'connecting':
    case 'reconnecting':
      return 'reconnecting'
    case 'bootstrapRequired':
      return 'resyncing'
    default:
      return 'offline'
  }
}
