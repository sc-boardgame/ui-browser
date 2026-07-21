/**
 * The live-mode policy (hookup Phase 3, Stream B, doc 02 §2.2): pure, unit-tested, no React/store
 * access. Live mode turns on automatically once the session has an active seat, with a persisted
 * manual opt-out (`mapLive`, default `true` — the "Map: live/mock" toggle in `ConnectBar`).
 *
 * Inputs are fully derivable from existing state: `activeSeat` (already projected onto
 * `consoleStore` by `syncSeatMeta`) and the new persisted `mapLive` flag. No new machinery — a
 * hotseat auto-switch or seat switch keeps live mode on (only the *seat* changes, which
 * re-projects the view for the new perspective).
 *
 * `src/console/sessionWiring.ts` cannot import this module (the import boundary is `live →
 * console`, never the reverse — see `src/live/importBoundary.test.ts`), so its own widened
 * view-refresh gate re-expresses this same predicate directly against `consoleStore` fields as
 * `liveMapWantsView`. `liveMode.test.ts` asserts the two stay in agreement.
 */
export interface LiveModeInputs {
  activeSeat: string | null
  mapLive: boolean
}

export function isLiveMode(s: LiveModeInputs): boolean {
  return s.mapLive && s.activeSeat !== null
}
