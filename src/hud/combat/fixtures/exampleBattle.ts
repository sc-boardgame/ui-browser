/**
 * exampleBattle — the hand-authored `CombatState` the debug menu opens (doc 06 §3).
 *
 * ⚠ **Wave-0 SKELETON.** Both fixtures below are currently the EMPTY battle, so the skeleton
 * compiles and the debug menu opens a (blank) viewport rather than throwing. Milestone **E.1** owns
 * this file and `exampleBattle.test.ts` beside it, and authors the real values.
 *
 * ⚠ **E.1 is on the critical path for Wave 3, not an afterthought** (doc 08 §4): B.5 (unit slots)
 * and C.2 (card slots) have nothing to render without it. Schedule it in Wave 2 even though it is
 * trivially small.
 *
 * ## Why it lives here and not in `src/engine/fixtures/`
 *
 * `engine/fixtures/` is the shape `MockEngineClient` serves and `gameStore.seed()` consumes; adding
 * a battle to it would change mock-mode behaviour for **every existing surface**. This fixture is
 * read by exactly one thing: the debug trigger.
 *
 * ## What `EXAMPLE_BATTLE` must contain (doc 06 §3.1) — sized to exercise the layout, not to look tidy
 *
 * | | Viewer (right) | Opponent (left) |
 * |---|---|---|
 * | Faction | Arcturus Mengsk / terran (matches the mock local player) | Tassadar / protoss |
 * | Units in the area | **5** (marine ×2, firebat, siege tank, wraith) | **3** (zealot ×2, dragoon) |
 * | ⇒ skirmishes | `min(5, 3)` = **3** — computed by `skirmishCount()`, **never hard-coded** | |
 * | Front line | 3 (one per row) | 3 (one per row) |
 * | Leftover supporters | **2**, both starting in the staging area | **0** |
 * | Pre-assigned supporters | row 1 has one opponent-side supporter *pre-placed* | |
 * | Cards placed | rows 0 and 1: standard + reinforcement both sides. Row 2: **standard only** on the viewer's side, **nothing** on the opponent's | |
 * | Hand | 5 real `CardId`s from the mock catalog's 0–6 combat range | count 4 (backs only) |
 * | Modules | 1 (`SUPPLY`) | 2 (`AIR_SUPPORT`, `RESEARCH_AND_DEVELOPMENT`) |
 *
 * Why each choice:
 *  - **5 v 3** is the canonical asymmetric shape (`CBT-BG-050`: the larger side always has the
 *    leftovers) — it is what the drag gesture is *for*, and it makes the derived skirmish count
 *    non-obvious enough that a hard-coded `3` would be visibly wrong.
 *  - **The pre-placed opponent supporter** proves `supportersBySide` really splits the flat list AND
 *    that the opponent's side renders supporters even though it is not controllable.
 *  - **Row 2's asymmetric card state** is the only way to see all three card states (doc 05 §3) on
 *    one screen: a face-up viewer card, an empty viewer slot, and an honestly-ambiguous opponent back.
 *  - **Different races per side** exercises `unitModelFor`'s race-keyed resolution and
 *    `playerColor()` — and would catch the class of bug that made a dragged unit render its race's
 *    *default* model (a real post-Iteration-4 defect).
 *  - **The viewer is the DEFENDER**, deliberately. The obvious fixture makes the viewer the
 *    attacker; making them the defender is what actually tests README D3's claim that the screen
 *    never changes handedness. `exampleBattle.test.ts` asserts the viewer's units land at **positive
 *    x**.
 *  - `step` sits at `ASSIGN_SUPPORT`/`PLACE_COMBAT_CARDS` — the only point at which every visual
 *    element the ask names is simultaneously present (doc 01 §1).
 *
 * `exampleBattle.test.ts` asserts the invariants the RULES impose, which is cheap and catches a
 * fixture that would produce an *almost* right layout: `skirmishes.length === skirmishCount(...)`;
 * every unit appears **exactly once** across staging + front line + supporters (`CBT-BG-070`); every
 * `CardId` resolves in the mock catalog; viewer units land at positive x.
 */
import { EMPTY_COMBAT_STATE } from '../../../state/combatStore'
import type { CombatState } from '../combatTypes'

/** The default debug battle. `combatPanLimit === 0` for it — the whole battlefield fits, so no pan
 *  rail is shown. */
export const EXAMPLE_BATTLE: CombatState = { ...EMPTY_COMBAT_STATE }

/**
 * A second fixture with **four** supporters stacked in one viewer row. Its only purpose is to make
 * the x-axis pan (doc 03 §5) reachable without hand-editing a fixture mid-review:
 * `combatPanLimit > 0` for it and `=== 0` for `EXAMPLE_BATTLE`. The debug menu offers both.
 *
 * This is the "rare event" the ask names, and **an affordance that can't be demonstrated will be
 * shipped broken.**
 */
export const EXAMPLE_BATTLE_WIDE: CombatState = { ...EMPTY_COMBAT_STATE }
