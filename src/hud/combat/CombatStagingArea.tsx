/**
 * CombatStagingArea — band 2, rendered TWICE: `side="opponent"` left, `side="viewer"` right
 * (doc 02 §2.2).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **B.6** owns this file and
 * `CombatStagingArea.css`.
 *
 * The ask: *"Above the skirmishes, we have staging areas for both players on both sides. When
 * combat is started, these contain the units that are currently in the area. Only the right staging
 * area is actually controllable, the other just updates accordingly to how the other player places
 * units."*
 *
 * ## ⚠ The tiles are REAL 3D assets. Reuse `StagingTile`; do not author a third staging tile.
 *
 * Each unit renders through `hud/common/staging/StagingTile.tsx` — the shared component that frames
 * a piece's real `.obj` in its own mini `<Canvas>` (with `PieceLights`), already used by both
 * `hud/build/ModelTile.tsx` and `hud/setup/SetupStaging.tsx`. This is not a style preference:
 * Iteration 7's live report was *"it looks like the agents completely recreated a staging area
 * instead of reusing it"*, and `StagingTile` is the component that report produced (hazard H4).
 *
 * A tile needs `{ unitDefId, race, color }`, all of which `CombatUnit` carries; the model resolves
 * through `unitModelFor` and the colour through `state/palette.ts`'s `playerColor()`.
 *
 * **Do not build a second full-band canvas** — the staging tiles are mini-canvases, a different
 * thing from the one full-bleed battlefield `<Canvas>`.
 *
 * | | `side="opponent"` (left) | `side="viewer"` (right) |
 * |---|---|---|
 * | Contents | `selectStaging(state, 'opponent')` | `selectStaging(state, 'viewer')` |
 * | Drag source | **no** — `pointerdown` does nothing | **yes** — starts a `combatUnit` drag (doc 04 §2) |
 * | Drop target | **no** | **yes** — a miss from a support slot returns the unit here |
 * | Empty state | the caption alone; the panel keeps its height | same |
 *
 * The left panel is **inert, not disabled-looking**: full opacity, simply no pointer handlers. The
 * opponent's units are real information, not a greyed-out affordance.
 *
 * ⚠ `selectStaging` must not allocate per call (H3 / doc 08 §5.1) — subscribe to the raw `string[]`
 * and resolve units in a `useMemo` if in any doubt.
 */
import type { CombatSide } from './combatTypes'

export interface CombatStagingAreaProps {
  /** Which panel this is. `'viewer'` is the only controllable one (README D3, the ask). */
  side: CombatSide
}

export function CombatStagingArea(_props: CombatStagingAreaProps) {
  return null
}
