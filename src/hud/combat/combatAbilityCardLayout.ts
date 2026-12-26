/** combatAbilityCardLayout — how wide a start-of-battle ability tile is, at any viewport. */

/** Never below this — a card face smaller than this stops being recognisable at all. */
export const ABILITY_CARD_MIN_W_PX = 96

/** Never above this — past here a bigger tile costs a row and buys no legibility. */
export const ABILITY_CARD_MAX_W_PX = 240

function clamp(lo: number, v: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi)
}

/** One ability tile's width in px at a given viewport. */
export function startOfBattleCardWidthPx(vw: number, vh: number): number {
  return clamp(ABILITY_CARD_MIN_W_PX, Math.min(0.34 * vw, 0.28 * vh), ABILITY_CARD_MAX_W_PX)
}
