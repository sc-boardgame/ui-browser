/**
 * sessionRegistry — a tiny module-level holder for the ONE live `GameSession`, so the
 * scene-facing gesture layer (`liveGestures.ts`) and the live HUD (`hud/CommandChooser.tsx`) can
 * submit commands without importing the console's `ConsoleContext`/`useConsole` (which the `live
 * → console` import boundary forbids — only `consoleStore`/`connectionConfig` are allowed).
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
