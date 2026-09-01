/**
 * CombatChrome — the `pointer-events: none` DOM overlay above the combat canvas (doc 02 §1).
 *
 * Milestone **B.1**. See `CombatViewport.tsx`'s own header for the shell this mounts inside; see
 * `CombatViewport.css` (also B.1) for the band grid these wrapper `<div>`s participate in.
 *
 * ## A COMPOSITION POINT (doc 08 §3) — B.1 fills this in ONCE and never edits the children
 *
 * ```
 * ├── <CombatHeader/>              band 1   pointer-events: auto        (B.2)
 * ├── <CombatStagingArea side="opponent"/>  band 2                      (B.6)
 * ├── <CombatStagingArea side="viewer"/>    band 2
 * │   (band 3 is left EMPTY in the DOM — the canvas shows through)
 * ├── <CombatPanRail limit={panLimit}/>     band 3 gutter               (B.3)
 * ├── <CombatModulesStrip side="opponent"/> band 4                      (C.4)
 * ├── <CombatModulesStrip side="viewer"/>   band 4
 * ├── <CombatHands/>                        band 5                      (C.3)
 * ├── <CombatCommands/>                     floats, no flow space       (J.1, Wave 2)
 * ├── <CombatCardPreview/>                  floats, no flow space       (G.5, Wave 2)
 * └── <CombatStartOfBattleAbilities/>       floats, no flow space       (step-2 card surface)
 * ```
 *
 * **B.1 lands this once and never edits those children; whoever fills a child never edits this.**
 * A milestone that finds itself editing a composition point is doing someone else's job (doc 08 §3).
 * `CombatCommands` and `CombatCardPreview` were added in Wave 2 (**W2.0**, doc 10 §1) — same rule:
 * J.1/G.5 fill their own component in, never this file. Neither participates in the five-band flex
 * column (H7) — both are absolutely positioned by their own CSS, rendered as siblings of the last
 * band so they float over the scene rather than living inside a band container.
 *
 * `CombatPanRail` already self-gates to `null` when `limit === 0` (its own header states this), so
 * this file renders it unconditionally rather than duplicating that decision here — the same
 * "the child owns whether it appears" discipline the other composed children follow.
 *
 * ## Why `pointer-events` matters more here than on the map (doc 02 §2.1)
 *
 * On the map the empty centre of `.hud-overlay` deliberately click-throughs to the canvas so the
 * player can pan. In combat the canvas is only *hit-tested* (a drag release, a slot hover) — there
 * is no free pan gesture except the x-axis rail, which is a DOM rail in band 3's gutter, not a drag
 * on the ground. So band 3's DOM is genuinely empty and the canvas beneath it receives pointer
 * events directly through R3F's own event system, as `StagingCanvas` already does.
 *
 * ## Band container class names (for B.2/B.6/C.3/C.4 — what you render into)
 *
 * `.hud-combat__band--header` / `--staging` / `--battlefield` / `--modules` / `--hands` are the five
 * band containers, sized by `CombatViewport.css` off `combatBandVars()`'s custom properties. Each
 * child component owns everything INSIDE its own band container; none of them may resize the band
 * itself (fixed heights, doc 02 §2.2's "internal scroll, never grow the band" rule).
 *
 * ## CORRECTION (this task) — a second prop, `concluded`, threaded straight through to `<CombatCommands/>`
 *
 * `panLimit` was already this file's precedent for "a composition point may take a prop and hand it
 * to exactly one child" (`<CombatPanRail limit={panLimit}/>`). `concluded` follows the identical
 * shape: `CombatViewport` is `useCombatLifecycle`'s one call site (that hook's own header states
 * this), so its `concluded` return value is passed down here rather than re-derived by calling the
 * hook again inside `CombatCommands` — see `CombatCommands.tsx`'s own header CORRECTION for why a
 * second call site would be a second source of truth for "is this battle over." This file still
 * fills the composition point once and never edits `CombatCommands`'s own render logic — it only
 * forwards a value one more layer down, the same as `panLimit` always has.
 */
import type { CSSProperties } from 'react'
import type { CombatSide } from './combatTypes'
import { CombatHeader } from './CombatHeader'
import { CombatStagingArea } from './CombatStagingArea'
import { CombatPanRail } from './CombatPanRail'
import { CombatModulesStrip } from './CombatModulesStrip'
import { CombatHands } from './CombatHands'
import { CombatCommands } from './CombatCommands'
import { CombatCardPreview } from './CombatCardPreview'
// [start-of-battle abilities task] The step-2 card surface — a third floating child, added under
// this file's own composition-point rule: it is listed in the table above and mounted below, and
// this file does not reach into its render logic. It self-gates to `null` whenever the server is
// offering this seat no start-of-battle ability, so mock mode and every step but 2 add nothing to
// the DOM — the same "the child owns whether it appears" discipline `<CombatPanRail/>` follows.
import { CombatStartOfBattleAbilities } from './CombatStartOfBattleAbilities'
import { COMBAT_BATTLEFIELD_MIN_H_PX } from './combatLayout'

/** Mirrors `combatLayout.ts`'s `COMBAT_BATTLEFIELD_MIN_H_PX` onto the band 3 container as an
 *  inline style, IN ADDITION to `CombatViewport.css`'s own hand-written `min-height: 120px` rule
 *  (that file's header explains why the CSS copy is hand-written rather than derived). Both read
 *  the same constant, so there is exactly one number to keep in sync, not two. */
const BATTLEFIELD_BAND_STYLE: CSSProperties = { minHeight: `${COMBAT_BATTLEFIELD_MIN_H_PX}px` }

/** Left (opponent) then right (viewer) — README D3's fixed screen handedness, the same order doc
 *  02 §2.2's table lists the two staging panels in. */
const CHROME_SIDES: readonly CombatSide[] = ['opponent', 'viewer']

export interface CombatChromeProps {
  /**
   * The x-axis pan limit in world units, from `combatPanLimit()` (doc 03 §5.1). **`0` means the
   * whole battlefield already fits, and the rail is then not rendered at all** — the affordance
   * appears only when it does something, the same rule `live/hud/CommandsArea.tsx` follows.
   */
  panLimit: number
  /**
   * [this task] `useCombatLifecycle`'s terminal-latch flag, forwarded verbatim from
   * `CombatViewport` straight to `<CombatCommands/>`. See this file's own header CORRECTION and
   * `CombatCommands.tsx`'s for why it is threaded rather than re-derived here.
   */
  concluded: boolean
}

export function CombatChrome({ panLimit, concluded }: CombatChromeProps) {
  return (
    <div className="hud-combat__chrome">
      <div className="hud-combat__band hud-combat__band--header">
        <CombatHeader />
      </div>

      <div className="hud-combat__band hud-combat__band--staging">
        {CHROME_SIDES.map((side) => (
          <CombatStagingArea key={side} side={side} />
        ))}
      </div>

      {/* Band 3 — the battlefield. Genuinely empty in the DOM (doc 02 §2.1): the canvas beneath
          shows through and is hit-tested directly by R3F. Only the pan rail's gutter is DOM here. */}
      <div
        className="hud-combat__band hud-combat__band--battlefield"
        style={BATTLEFIELD_BAND_STYLE}
      >
        <div className="hud-combat__pan-gutter">
          <CombatPanRail limit={panLimit} />
        </div>
      </div>

      <div className="hud-combat__band hud-combat__band--modules">
        {CHROME_SIDES.map((side) => (
          <CombatModulesStrip key={side} side={side} />
        ))}
      </div>

      <div className="hud-combat__band hud-combat__band--hands">
        <CombatHands />
      </div>

      {/* Not a sixth band (H7) — both float, absolutely positioned by their own CSS, taking no
          flex flow space. Rendered here (siblings of the band column, inside `.hud-combat__chrome`)
          rather than inside any one band container so they can float over the scene freely. */}
      <CombatCommands concluded={concluded} />
      <CombatCardPreview />
      <CombatStartOfBattleAbilities />
    </div>
  )
}
