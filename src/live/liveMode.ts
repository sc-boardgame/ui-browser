/**
 * The live-mode policy: pure, unit-tested, no React/store access. Live mode turns on
 * automatically once the session has an active seat, with a persisted manual opt-out (`mapLive`,
 * default `true` — the "Map: live/mock" toggle in `ConnectBar`).
 *
 * No new machinery — a hotseat auto-switch or seat switch keeps live mode on (only the *seat*
 * changes, which re-projects the view for the new perspective).
 */
export interface LiveModeInputs {
  activeSeat: string | null
  mapLive: boolean
}

export function isLiveMode(s: LiveModeInputs): boolean {
  return s.mapLive && s.activeSeat !== null
}
