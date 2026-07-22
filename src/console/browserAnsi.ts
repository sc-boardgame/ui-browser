/**
 * browserAnsi — tiny presentation-only helpers standing in for `ui-console/src/tui/ansi.ts`
 * (picocolors, Node-only, not importable here — doc 03 §3.5). Screens/events return plain
 * strings; color is purely additive and NOT required for acceptance, so this stays minimal:
 * a dimmed/right-padded seq prefix (the terminal prints `dim(seq.padStart(5))`, see
 * `ui-console/src/tui/screens.ts`'s `showEvents`) and a player-id -> color resolver for a
 * per-player accent (reusing `state/factions.ts`'s faction color system for cross-app/cross-HUD
 * consistency — see below).
 */
import { factionColorFromFactionOrUndefined } from '../state/factions'

/** Right-pads a sequence number to width 5, matching the terminal's `String(seq).padStart(5)`. */
export function padSeq(seq: number): string {
  return String(seq).padStart(5)
}

/**
 * Player id -> CSS color, via the FACTION color system. `sc-console`'s `player` id IS the
 * lowercase faction name (e.g. `'raynor'`, `'kerrigan'` — verified against the `sc-console`
 * fixtures) when it's a genuine faction-controlled seat, so this resolves it through
 * `factionColorFromFactionOrUndefined` (which uppercases before lookup, so it accepts both the
 * lowercase console id and the wire `Faction` enum). Two players controlling the same faction
 * render the same color, matching the rest of the HUD's faction-based (not seat-based) color
 * identity.
 *
 * In hotseat/live play the active seat is often a GENERIC id like `'player1'`/`'player2'`
 * instead of a faction name — deliberately NOT `factionColorFromFaction`'s guaranteed-color
 * contract here, because that would force the Mengsk-red default onto every generic id (e.g. the
 * console's `--console-accent`, which fed straight into CSS overriding `--faction-accent`,
 * making a GREEN player's console render RED). Returning `undefined` for `null`/empty/unrecognized
 * ids lets callers fall back to their own default accent (in CSS: `var(--console-accent,
 * var(--faction-accent))`), which correctly inherits the LOCAL player's actual faction color.
 */
export function colorForPlayer(player: string | null | undefined): string | undefined {
  return factionColorFromFactionOrUndefined(player)
}
