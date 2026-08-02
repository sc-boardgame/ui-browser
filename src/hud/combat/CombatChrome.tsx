/**
 * CombatChrome — the `pointer-events: none` DOM overlay above the combat canvas (doc 02 §1).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **B.1** owns this file.
 *
 * ## A COMPOSITION POINT (doc 08 §3)
 *
 * It renders its children and owns **no content itself**:
 *
 * ```
 * ├── <CombatHeader/>              band 1   pointer-events: auto        (B.2)
 * ├── <CombatStagingArea side="opponent"/>  band 2                      (B.6)
 * ├── <CombatStagingArea side="viewer"/>    band 2
 * │   (band 3 is left EMPTY in the DOM — the canvas shows through)
 * ├── <CombatPanRail limit={panLimit}/>     band 3 gutter, only when > 0 (B.3)
 * ├── <CombatModulesStrip side="opponent"/> band 4                      (C.4)
 * ├── <CombatModulesStrip side="viewer"/>   band 4
 * └── <CombatHands/>                        band 5                      (C.3)
 * ```
 *
 * **B.1 lands this once and never edits those children; whoever fills a child never edits this.**
 * A milestone that finds itself editing a composition point is doing someone else's job.
 *
 * ## Why `pointer-events` matters more here than on the map (doc 02 §2.1)
 *
 * On the map the empty centre of `.hud-overlay` deliberately click-throughs to the canvas so the
 * player can pan. In combat the canvas is only *hit-tested* (a drag release, a slot hover) — there
 * is no free pan gesture except the x-axis rail, which is a DOM rail in band 3's gutter, not a drag
 * on the ground. So band 3's DOM is genuinely empty and the canvas beneath it receives pointer
 * events directly through R3F's own event system, as `StagingCanvas` already does.
 */

export interface CombatChromeProps {
  /**
   * The x-axis pan limit in world units, from `combatPanLimit()` (doc 03 §5.1). **`0` means the
   * whole battlefield already fits, and the rail is then not rendered at all** — the affordance
   * appears only when it does something, the same rule `live/hud/CommandsArea.tsx` follows.
   */
  panLimit: number
}

export function CombatChrome(_props: CombatChromeProps) {
  return null
}
