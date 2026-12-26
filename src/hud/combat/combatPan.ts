/**
 * combatPan — the x-axis pan's module-level ref, plus the pure arithmetic that turns a gesture
 * into a next pan value.
 *
 * The ask: *"The camera is fixed and can only be moved on the x-axis in the RARE event that
 * there are too many support units in a skirmish and the row gets too long."*
 */

/**
 * World units nudged per arrow-key press. Deliberately small: the rail is a rare-case
 * affordance, not a primary navigation control, so a held-down key should sweep the range
 * smoothly rather than jump across it in one or two presses.
 */
export const PAN_KEY_STEP = 0.5

/** A finite fallback for any externally-supplied number — the same discipline
 *  `combatSceneLayout.ts`'s `finite()` uses, and for the same reason: a live pointer/keyboard event
 *  can hand this module anything. */
function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

/**
 * `limit <= 0` (including non-finite) collapses to 0 — "the whole battlefield already fits" is
 * the only meaning a non-positive limit can have.
 */
function safeLimit(limit: number): number {
  const v = finite(limit, 0)
  return v > 0 ? v : 0
}

function clamp(value: number, limit: number): number {
  const lim = safeLimit(limit)
  // `+ 0` normalizes a `-0` result (e.g. `clamp(-5, 0)`) to `+0` — `Object.is`-sensitive callers
  // (this file's own tests, and any future `===`/`toBe` comparison) should never have to special-case
  // signed zero for a value that means "centred", not "centred, but leaning negative".
  return Math.min(lim, Math.max(-lim, finite(value, 0))) + 0
}

// ---------------------------------------------------------------------------------------------
// The module-level refs
// ---------------------------------------------------------------------------------------------

let panLimit = 0
let panX = 0

/**
 * Set the current pan bound (`combatPanLimit(...)`, world units) and re-clamp the existing
 * `panX` against it — so a limit that SHRINKS (e.g. a supporter unassigned from the widest row)
 * cannot leave the camera stranded past the new edge.
 */
export function setCombatPanLimit(limit: number): void {
  panLimit = safeLimit(limit)
  panX = clamp(panX, panLimit)
}

/** The pan bound most recently set by `setCombatPanLimit`. Read by `CombatPanRail` to size its
 *  drag-to-world conversion without threading the limit through a second prop path. */
export function getCombatPanLimit(): number {
  return panLimit
}

/** Set the pan, **clamped to ±the current `combatPanLimit`**. The clamp lives here so no caller can
 *  push the camera past the battlefield; the limit itself comes from the slot table's
 *  `halfExtentX` by way of `setCombatPanLimit`, so the pan bound and the thing being panned over
 *  are derived from one source. */
export function setCombatPanX(x: number): void {
  panX = clamp(x, panLimit)
}

/** The current pan. Read every frame by `CombatCameraRig` and by the drag's inverse projection
 *  (`combatGroundPoint`'s `panX` argument). */
export function getCombatPanX(): number {
  return panX
}

// Pure gesture arithmetic — colocated so `combatPan.test.ts` can assert clamping, key steps and
// drag deltas without a DOM. `CombatPanRail` calls these and feeds the result straight to
// `setCombatPanX`; it holds no pan arithmetic of its own.

/**
 * The pan value after one arrow-key nudge. `direction` is `+1` for `→` and `-1` for `←`:
 * increasing `panX` moves the camera toward `+X`, which — the standard "pan right reveals more
 * content to the right" convention — brings more of the viewer's (right) side of an over-wide
 * row into frame.
 */
export function panXAfterKey(current: number, direction: -1 | 1, limit: number): number {
  return clamp(finite(current, 0) + direction * PAN_KEY_STEP, limit)
}

/**
 * The pan value after dragging the rail by `deltaClientX` px, starting from `startPanX`
 * (captured once at pointerdown, so successive `pointermove`s don't compound).
 */
export function panXAfterDrag(
  startPanX: number,
  deltaClientX: number,
  trackWidthPx: number,
  limit: number,
): number {
  const start = finite(startPanX, 0)
  if (!Number.isFinite(trackWidthPx) || trackWidthPx <= 0) return clamp(start, limit)
  const lim = safeLimit(limit)
  const worldPerPx = (2 * lim) / trackWidthPx
  return clamp(start + finite(deltaClientX, 0) * worldPerPx, limit)
}
