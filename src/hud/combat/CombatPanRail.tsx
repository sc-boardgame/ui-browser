/**
 * CombatPanRail — the DOM rail that drives the x-axis pan (doc 03 §5.2).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **B.3** owns this file. It lives in the chrome
 * (band 3's bottom gutter, `pointer-events: auto`) but is documented with the scene, because what
 * it writes is `combatPan.ts`'s camera ref.
 *
 * Draggable left/right, plus `←`/`→` arrow keys while the viewport has focus.
 *
 * **Renders nothing when `limit === 0`** — i.e. whenever the whole battlefield already fits, which
 * is the common case. The affordance appears only when it does something, the same rule
 * `live/hud/CommandsArea.tsx` follows (*"vanishing entirely when nothing is legal"*). Doc 06 §3.2's
 * `EXAMPLE_BATTLE_WIDE` fixture exists precisely so this is reachable in review without
 * hand-editing a fixture: `combatPanLimit > 0` for it and `=== 0` for the default.
 */
export interface CombatPanRailProps {
  /** `combatPanLimit(halfExtentX, aspect, distance)`, world units. `0` → render `null`. */
  limit: number
}

export function CombatPanRail(_props: CombatPanRailProps) {
  return null
}
