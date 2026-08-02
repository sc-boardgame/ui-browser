/**
 * CombatModulesStrip — band 4's "Active Modules" 2D strip, rendered once per side (doc 05 §5).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **C.4** owns this file and
 * `CombatModulesStrip.css`.
 *
 * The ask: *"Above the player hands but below the skirmishes we may show 2d representations of
 * active modules and similar."* — a **may**, and the Figma shows one small module icon per side
 * under a tiny "Active Modules" label. A left-aligned label plus a horizontal row of small `<img>`s.
 *
 * ## Icons come from `hud/build/moduleMarkerIcons.ts` — three details it already settled
 *
 *  - The wire's `ModuleType` members are `SUPPLY`, `AIR_SUPPORT`, `RESEARCH_AND_DEVELOPMENT`. The
 *    on-disk filenames do **not** match them one-to-one (R&D's file is `goldmodule.*`). **Always go
 *    through `moduleMarkerFile(race, type)`; never build a path from a type name.**
 *  - `moduleMarkerFile` returns `''` for `(zerg, SUPPLY)` — `MOD-BG-020`: Zerg print no Supply
 *    module, so no marker was ever made. Fall back to a text label rather than a broken `<img>`.
 *  - Use the `*-front.png` crops (the raw `.jpg`s are two-sided scans), as the build overlay does.
 *
 * ## Which modules?
 *
 * Whatever the fixture lists — deliberately **not** derived from `gameStore`. The real answer is
 * "the modules on the transports and bases participating in this battle", which needs
 * `MOD-BG-040`/`050` scoping the engine hasn't been asked for from a client's point of view, and
 * guessing it here would be a client-side rulebook (hookup guide §3.1, README D4).
 *
 * **Honest absence:** a side with no modules renders the label and *nothing else* — not a
 * placeholder tile, not "None". Band 4 keeps its height either way so bands 3 and 5 don't shift.
 */
import type { CombatSide } from './combatTypes'

export interface CombatModulesStripProps {
  side: CombatSide
}

export function CombatModulesStrip(_props: CombatModulesStripProps) {
  return null
}
