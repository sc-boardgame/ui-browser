/**
 * Single source of truth for player colors (see docs .../06-assets-and-data.md §2, §4).
 * Fixed palette assigned by seat/colorIndex — reused everywhere a player color is
 * needed (badges, conquest chips, unit-group tokens, base markers).
 */
import type { Race } from '../engine/types'

export const PLAYER_COLORS = [
  '#d64545', // red
  '#3f78c9', // blue
  '#4caf6b', // green
  '#e0b53a', // yellow
  '#d98336', // orange
  '#8b5cc9', // purple
] as const

/**
 * Resolve a seat's color by its PlayerSummary.colorIndex. Wraps for any out-of-range
 * integer, including negative ones (JS `%` alone returns negative remainders for
 * negative operands, e.g. `-1 % 6 === -1`, which would index out of bounds — the
 * double-mod below normalizes that into `[0, PLAYER_COLORS.length)`).
 */
export function playerColor(colorIndex: number): string {
  const n = PLAYER_COLORS.length
  const normalized = ((colorIndex % n) + n) % n
  return PLAYER_COLORS[normalized]
}

/** Suggested default color index per race, for placeholder art before a seat is assigned. */
export const RACE_DEFAULT_COLOR_INDEX: Record<Race, number> = {
  terran: 0, // red
  protoss: 1, // blue
  zerg: 2, // green
}

export function raceColor(race: Race): string {
  return playerColor(RACE_DEFAULT_COLOR_INDEX[race])
}

/**
 * Resolve an owned piece's color: `playerColor(colorIndex)` when `owner` resolves through
 * `colorIndexById`, degrading to `raceColor(race)` when it doesn't (an owner with no seeded
 * `PlayerSummary` — e.g. iteration 8's `EXAMPLE_BATTLE` opponent, doc 06 §3.1 only ever seeds the
 * local player). Never a hard-coded/guessed hex, never a throw.
 *
 * Consolidated from two verbatim copies (`CombatStagingArea.tsx`'s and `CombatUnitSlots.tsx`'s own
 * `unitColor`, each `owner -> gameStore.players -> colorIndex -> playerColor` with this exact
 * degrade) — build `colorIndexById` once per render via
 * `new Map(players.map(p => [p.id, p.colorIndex]))` and pass it in, so this stays a plain,
 * allocation-free lookup per call.
 */
export function ownerColor(
  colorIndexById: ReadonlyMap<string, number>,
  owner: string,
  race: Race,
): string {
  const colorIndex = colorIndexById.get(owner)
  return colorIndex !== undefined ? playerColor(colorIndex) : raceColor(race)
}
