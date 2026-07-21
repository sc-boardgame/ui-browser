/**
 * sessionRegistry — a tiny module-level holder for the ONE live `GameSession`, so the scene-facing
 * gesture layer (`liveGestures.ts`) and the live HUD (`hud/CommandChooser.tsx`) can submit commands
 * without importing the console's `ConsoleContext`/`useConsole` (which the `live → console` import
 * boundary forbids — only `consoleStore`/`connectionConfig` are allowed). The session itself is
 * owned by `ConsoleProvider`; this registry is written from `liveWiring.wireLive(session)` (called
 * once per session instance by `EngineProvider`, mirroring `wireSession`) and cleared when that
 * wiring is disposed. Read via `getLiveSession()`.
 *
 * Not a store (no React subscribers need it) — a plain ref, updated at the exact points the live
 * re-seed loop is wired/unwired, so it always tracks the current session across a `connect()`.
 */
import type { GameSession } from 'sc-console/core'

let current: GameSession | null = null

/** Record the active live session (called by `wireLive`). */
export function setLiveSession(session: GameSession | null): void {
  current = session
}

/** The active live session, or `null` when nothing is wired. */
export function getLiveSession(): GameSession | null {
  return current
}
