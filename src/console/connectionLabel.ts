/**
 * connectionLabel — maps a `StreamState` (sc-console/core's SSE reconnect state machine) to the
 * status-line/connection-indicator segment, mirroring `ui-console/src/tui/screens.ts`'s
 * `connectionLabel` exactly.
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
