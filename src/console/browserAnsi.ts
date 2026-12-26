/**
 * browserAnsi — tiny presentation-only helpers standing in for `ui-console/src/tui/ansi.ts`.
 * Screens/events return plain strings; color is purely additive and NOT required for acceptance,
 * so this stays minimal: a dimmed/right-padded seq prefix (the terminal prints
 * `dim(seq.padStart(5))`, see `ui-console/src/tui/screens.ts`'s `showEvents`) and a player-id ->
 * color resolver for a per-player accent.
 */
import { factionColorFromFactionOrUndefined } from '../state/factions'

/** Right-pads a sequence number to width 5, matching the terminal's `String(seq).padStart(5)`. */
export function padSeq(seq: number): string {
  return String(seq).padStart(5)
}

/** Player id -> CSS color, via the FACTION color system. */
export function colorForPlayer(player: string | null | undefined): string | undefined {
  return factionColorFromFactionOrUndefined(player)
}
