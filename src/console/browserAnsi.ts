/**
 * browserAnsi — tiny presentation-only helpers standing in for `ui-console/src/tui/ansi.ts`
 * (picocolors, Node-only, not importable here — doc 03 §3.5). Screens/events return plain
 * strings; color is purely additive and NOT required for acceptance, so this stays minimal:
 * a dimmed/right-padded seq prefix (the terminal prints `dim(seq.padStart(5))`, see
 * `ui-console/src/tui/screens.ts`'s `showEvents`) and an optional deterministic player->color
 * for a per-player accent (reusing `state/palette.ts`'s `playerColor` for cross-app consistency).
 */
import { playerColor } from '../state/palette'

/** Right-pads a sequence number to width 5, matching the terminal's `String(seq).padStart(5)`. */
export function padSeq(seq: number): string {
  return String(seq).padStart(5)
}

/**
 * Deterministic player -> CSS color. `sc-console`'s redacted `Player` has no `colorIndex` (unlike
 * ui-browser's own `PlayerSummary`), so a stable string hash stands in for one — the same player
 * name always maps to the same color within a session, though it won't necessarily match that
 * player's ui-browser mock-seat color (there's no shared roster identity between the two apps in
 * Phase 2 — see the phase-2 README's scope guards). Returns `undefined` for no player (falls back
 * to the panel's default accent).
 */
export function colorForPlayer(player: string | null | undefined): string | undefined {
  if (!player) return undefined
  let hash = 0
  for (let i = 0; i < player.length; i++) {
    hash = (hash * 31 + player.charCodeAt(i)) | 0
  }
  return playerColor(hash)
}
