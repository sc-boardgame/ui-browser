/**
 * browserAnsi — tiny presentation-only helpers standing in for `ui-console/src/tui/ansi.ts`
 * (picocolors, Node-only, not importable here — doc 03 §3.5). Screens/events return plain
 * strings; color is purely additive and NOT required for acceptance, so this stays minimal:
 * a dimmed/right-padded seq prefix (the terminal prints `dim(seq.padStart(5))`, see
 * `ui-console/src/tui/screens.ts`'s `showEvents`) and a player-id -> color resolver for a
 * per-player accent (reusing `state/factions.ts`'s faction color system for cross-app/cross-HUD
 * consistency — see below).
 */
import { factionColorFromFaction } from '../state/factions'

/** Right-pads a sequence number to width 5, matching the terminal's `String(seq).padStart(5)`. */
export function padSeq(seq: number): string {
  return String(seq).padStart(5)
}

/**
 * Player id -> CSS color, via the FACTION color system. `sc-console`'s `player` id IS the
 * lowercase faction name (e.g. `'raynor'`, `'kerrigan'` — verified against the `sc-console`
 * fixtures), so this simply resolves it through `factionColorFromFaction` (which uppercases
 * before lookup, so it accepts both the lowercase console id and the wire `Faction` enum).
 * Two players controlling the same faction render the same color, matching the rest of the HUD's
 * faction-based (not seat-based) color identity. Returns `undefined` for no player (unchanged —
 * callers keep falling back to their own default accent); unrecognized ids fall back to the
 * shared default faction color rather than throwing.
 */
export function colorForPlayer(player: string | null | undefined): string | undefined {
  if (!player) return undefined
  return factionColorFromFaction(player)
}
