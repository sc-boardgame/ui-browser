/**
 * CombatUnitSlots — front-line and support unit models at their slot positions (doc 03 §6.2).
 *
 * Milestone **B.5** (part one), extended by **G.1** (Iteration 8 wave 2, doc 10 §2.1/§2.2/§2.11).
 * One of the three children `<CombatSkirmishRows>` composes (doc 03 §7) — never mounted or
 * positioned by anything else.
 *
 * ## Where a unit comes from, and where it goes on the ground
 *
 * The slot TABLE (`combatSceneLayout.ts`'s `combatSlots`) knows nothing about unit identity — it is
 * pure geometry keyed by `(row, side, kind, index)`. This file is the one place that resolves WHICH
 * `CombatUnit` occupies each geometric slot: `state.skirmishes[row].attackerUnit`/`defenderUnit` for
 * the two front lines (through `sideOfUnit`, so the screen side is derived the same way everywhere —
 * README D3), and `supportersBySide(state, row)` for the support columns, in that array's own order
 * (index 0 = first in `supportingUnits` on that side). Matching a resolved unit back to its
 * `CombatSlot` is a plain `(row, side, kind, index)` lookup into the table — never a re-derivation of
 * a position, so a highlight (D.3) and a rendered unit can never disagree (doc 03 §3).
 *
 * `supportersBySide`/`sideOfUnit` ALLOCATE and can THROW on a dangling unit id or an owner that is
 * neither attacker nor defender (`state/combatModel.ts`'s own header). Both are called from inside a
 * `useMemo`, never a zustand selector (H3, doc 08 §5.1), and a thrown `sideOfUnit` for one malformed
 * front-line entry is caught per-unit so one bad id degrades that one slot rather than blanking the
 * whole battlefield (doc 03 §3.4's TOTAL philosophy, applied to store data instead of layout input).
 *
 * ## Wave 2 — unpaired front lines (item 1)
 *
 * `CombatSkirmish.attackerUnit`/`.defenderUnit` are now `string | null` (doc 09 §3.2): a row that is
 * not yet paired on one side simply has nothing rendered there. `placedUnits` skips a `null` id
 * exactly the way it already skipped a dangling one, so one empty row never blanks the board and no
 * placeholder mesh is needed — the acceptance is "renders the other side + all supporters, never
 * throws", which the skip alone satisfies.
 *
 * ## Wave 2 — item 2: units face each other
 *
 * `UnitModel` has no rotation prop and applies `position` to its own outer group, so a Y-rotation
 * needs an outer wrapper that ALSO carries the position (doc 10 §2.2) — every placed unit, draggable
 * or not, is now wrapped in `<group position={slot.position} rotation={[0, rotationY, 0]}>` with
 * `UnitModel` receiving no `position` of its own (or the rotation would orbit the unit around the
 * world origin instead of spinning it in place).
 *
 * > **CORRECTION (wave 2, G.1).** Doc 10 §2.1's G.1 row still carries part one's B.5 phrasing "a
 * > non-draggable unit gets a bare `<UnitModel>` with no wrapping group" — written before item 2
 * > existed in this form. That is no longer literally true: EVERY unit needs the position+rotation
 * > wrapper now, draggable or not. The part of that sentence that still holds, and the part the
 * > acceptance criteria actually test, is narrower: a non-draggable unit's wrapper carries no
 * > `onPointerDown` handler at all, not a disabled one. That is what `StagingTile`'s own "no handler,
 * > not a disabled one" contract is really about, and it is preserved exactly.
 *
 * **The rotation value, measured, not assumed (doc 10 §2.2's `⚠ VERIFY, DO NOT ASSUME` box).**
 * `sideSign(side)` (`combatSceneLayout.ts`, frozen) is `+1` for `viewer`, `-1` for `opponent`.
 * `COMBAT_UNIT_FACING` below is a NEW constant (doc 10: "not in `combatSceneLayout.ts`, which is
 * frozen"), derived from a `.obj` measurement rather than the doc's own worked example — see the
 * constant's own comment for the method, the result, and the one place the 35 models disagree.
 *
 * ## Wave 2 — item 10: hover names (folded into G.1, doc 10 §2.11)
 *
 * `UnitModel`'s existing `name` prop arms its own built-in hover-tooltip affordance — H4 forbids
 * building a second one. `unitDisplayName`/`buildUnitNameMap` (`scene/map/tokens/unitDisplayName.ts`)
 * are the SAME lookup `CombatStagingArea.tsx` already uses for its tile labels, fed by a `useMemo`
 * keyed on `catalog.buildTracks`, exactly as that file does. The tooltip is information, not an
 * affordance — every placed unit gets `name`, opponent and non-draggable units included, never gated
 * on `canDragUnit`/`canAct` (the same reasoning that keeps the opponent's staging panel undimmed).
 *
 * ## Destroyed units lie on their side (this task — maintainer requirement)
 *
 * *"When a skirmish is resolved (and a unit should be destroyed), we want to flip the destroyed unit
 * on the side (flip it downwards towards the camera by 90 degrees so it lays on its side)."*
 *
 * A destroyed unit reaches this file as an ordinary entry in `CombatState.units` carrying
 * `destroyed: true` — a **tombstone**, synthesized by `live/projection/projectBattle.ts`, whose
 * `unitDefId`/`race`/`owner` are all read off the unit's own wire `UnitId` rather than invented (see
 * that file's header CORRECTION, which overturns milestone A.1's explicit rejection of tombstones on
 * the maintainer's instruction, and states how destruction is known at `Applier.java:224-226`).
 *
 * Everything about rendering one is therefore already written above: it is `placedUnits`' ordinary
 * entry, at its ordinary `combatSlots` position, through the ordinary `UnitModel`/`unitModelFor`/
 * faction-colour path at ordinary opacity. **Exactly two things differ**, both local to this file:
 *
 *  1. `COMBAT_UNIT_DESTROYED_TILT` is applied as the outer group's **X** rotation, beside the
 *     existing `COMBAT_UNIT_FACING` Y rotation — see that constant for the axis/sign derivation and
 *     for why the models' known forward-axis disagreement does not affect the fall.
 *  2. **It is inert.** `PlacedUnitGroup` refuses it a drag handler outright, ahead of (and
 *     independent of) `useCombatUnitDraggable` — that hook already returns `false` for every unit in
 *     the resolution steps a wreck can exist in, in BOTH mock and live mode, so this is belt and
 *     braces rather than a new gate. It is the only affordance a wreck could have had: nothing here
 *     is a drop target, and the projection keeps tombstones out of `staging` and out of
 *     `BattleProjectionIndex` entirely, so no command can name one.
 *
 * ## H4 — real 3D, not a placeholder
 *
 * Every unit renders through `scene/map/tokens/UnitModel.tsx` (the SAME component the map paints its
 * own tokens with) via `unitModelFor(unit.unitDefId, unit.race)` — the documented helper for a WIRE
 * unit id. Colour is `state/factions.ts`'s `makeFactionColorOf()`, resolved `owner -> gameStore.players ->
 * colorIndex -> playerColor(colorIndex)` exactly as `CombatStagingArea.tsx` (B.6) already does,
 * degrading to `raceColor(unit.race)` when the owner has no seeded `PlayerSummary`. `CombatUnit` has
 * **no colour field of its own** — do not read a `unit.colorIndex` that does not exist.
 *
 * **Model scale.** `unitModelFor`'s own per-type `scale`, multiplied by the one combat-wide
 * `COMBAT_UNIT_SCALE`, pre-multiplied into a single number handed to `UnitModel`'s own `scale` prop
 * (mathematically identical to two nested `<group scale>`s — see the colocated test's header for why
 * this is the choice that keeps the value directly assertable on the one mocked component a test can
 * see).
 *
 * ## Wave 2 — item 3: phase-gated drag sources (doc 09 §3.3's gate table, via F.1)
 *
 * `canDragUnit(state, unit.id)` (`state/combatModel.ts`, F.1) replaces part one's hardcoded "only a
 * viewer-side support unit is a drag source". `combatDrop.ts`/F.1 own the gate table; this file only
 * ever CONSUMES `canDragUnit`, never re-derives it. In `ESTABLISH_SKIRMISHES` that makes BOTH
 * screen sides' front-line units draggable (the attacker arranges both, doc 09 §1.3 turn 1) in
 * addition to staging (B.6/X.1's file, not this one); in `ASSIGN_SUPPORT` only the acting side's own
 * already-placed supporters. `PLACE_COMBAT_CARDS`/`RESOLVE_SKIRMISHES` offer no unit drag source at
 * all — `canDragUnit` already returns `false` for every unit in those steps, so no extra branching is
 * needed here.
 *
 * > **CORRECTION (iteration 9, B.4) — `canDragUnit` is now the MOCK arm only.** This file consumes
 * > `useCombatUnitDraggable(unit.id)` (`live/liveReact.ts`, A.4), which owns the mock/live branch
 * > itself (mock: `canDragUnit`, byte-identical to the paragraph above; live: `combatAcceptsUnitDrag`,
 * > a presence check over the server's `legal` set, doc 01 §C.3). Every phase-gating claim in this
 * > section is unchanged for MOCK mode; live mode asks the server the identical question instead of
 * > running this file's ported rulebook. See `CombatStagingArea.tsx`'s "Milestone B.4" header section
 * > for the fuller rationale — the same gate, the same invariant (pickable/droppable/highlighted must
 * > agree) — and this file's own `PlacedUnitGroup` below for why the hook moved into a per-unit CHILD
 * > component rather than staying an inline call inside `placedUnits`' `.map()`.
 *
 * > **CORRECTION (wave 2, G.1) — the `CombatUnitDragPayload.from` type gap for a placed front-line
 * > drag.** `combatTypes.ts`'s `CombatUnitDragPayload.from` (frozen this wave — W2.0's one-shot type
 * > commit, not owned by any wave-2 milestone) is `{ kind: 'staging' } | { kind: 'support'; row }`.
 * > There is no third `'frontline'` variant, even though doc 09 §3.3's gate table now requires a
 * > placed front-line unit to be draggable in step 4 (`UnpairSkirmish`). This file cannot widen that
 * > type (not its file to own), so a front-line-origin drag's `from` is set to `{ kind: 'staging' }`
 * > — not literally true, but the SAFER of the two available lies: `combatDrop.ts`'s current
 * > (pre-F.4) `resolveCombatRelease` only special-cases `from.kind === 'support'` on a MISS (calling
 * > `unassignSupport`, which is wrong for a front-line unit); every other `from.kind`, `'staging'`
 * > included, resolves a miss to `{ kind: 'none' }` — a silent no-op, which is exactly the correct
 * > visual behaviour for a missed front-line drag (the unit simply reappears where it was, because
 * > nothing in the store changed). A HIT still runs `combatDrop.ts`'s old, phase-blind `assignSupport`
 * > path regardless of `from` — that is a known, already-scoped limitation of landing G.1 (wave 2)
 * > ahead of F.4 (wave 3, owns `combatDrop.ts` and rewires it to doc 09 §3.3's phase-aware table),
 * > the same "trigger lands ahead of the controller it needs" shape K.2/K.1 use deliberately
 * > (doc 10 §2.10). Do not fix it here — `combatDrop.ts` is F.4's file, not this one's.
 *
 * ⚠ **The unit being dragged disappears from the scene for the duration and reappears on a miss** —
 * `StagingCanvas.ParkedItem`'s `if (draggedId === item.id) return null` pattern (doc 04 §6), read here
 * off `combatDragStore`'s `dragging`/`payload` fields.
 *
 * A support slot list is exactly as long as that side's supporter count in that row — no reserved
 * empty support slots (doc 03 §6.2/§6.3).
 *
 * ## Iteration 8, live-defect pass — provisional units (doc 01 §B.3; `combatPairDraftStore.ts`'s
 * ## own CORRECTION for the full defect writeup)
 *
 * Turn 1's `PairSkirmish` gesture is two drops for one atomic command (`combatPairDraftStore.ts`).
 * The first drop was landing in the draft with nothing rendering it — this pass adds the render.
 * `provisionalUnits` below is `placedUnits`' sibling, same shape, reading `useCombatPairDraftStore`'s
 * `rows` instead of `state.skirmishes`: one entry per drafted half, at the SAME `(row, side,
 * 'frontline', 0)` slot address a confirmed pairing would occupy. Rendered through the identical
 * `PlacedUnitGroup`/`UnitModel` path `placedUnits` already uses (H4 — no placeholder), at
 * `PENDING_OPACITY` instead of opaque — this repo's established provisional band (`PendingUnitTokens`/
 * `SetupCarriedPiece`/`CombatSlotHighlights`, all `0.55`), and `UnitModel`'s own material never sets
 * `alphaTest` (doc 08 §5.3's trap), so this stays merely translucent rather than discarding
 * fragments outright.
 *
 * **The reseed race.** The moment the SERVER confirms a pairing, the same reseed that overwrites
 * `combat.skirmishes` also bumps `useCombatReseedEpoch()`, which is what `CombatDragContext.tsx`
 * clears the draft on — but that clear runs in an EFFECT, after commit, so the render that first
 * shows the confirmed unit (from `placedUnits`) can still see the OLD, not-yet-cleared draft entry
 * for the exact same unit. `provisionalUnits` guards against this directly: a (row, side) whose
 * CONFIRMED half (`state.skirmishes[row].attackerUnit`/`.defenderUnit`) is already non-null is
 * skipped, unconditionally — never rendered provisionally regardless of what the draft still says.
 * The same guard also answers a second question (see `combatPairDraftStore.ts`'s own CORRECTION for
 * the full investigation): what if a drop lands on a row the server has ALREADY fully paired?
 * `combatAcceptsUnitDrop`'s frontline arm is row-independent by construction (`PairSkirmish` creates
 * the row server-side; it carries no `skirmishIndex` to check one against, `liveGestures.ts`'s own
 * doc comment), so this is not provably unreachable. Were it reached, this exact guard fires: the
 * occupied half is already non-null, so the draft entry is silently never rendered there — no
 * overlap with the two real units already occupying that slot, no phantom replacement. It degrades
 * to invisible rather than corrupting the view, which is the same "an incomplete precondition means
 * found nothing, never a throw" discipline the rest of this file already uses for a dangling id.
 */
import { useMemo } from 'react'
import type { ReactNode } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { buildUnitNameMap, unitDisplayName } from '../../scene/map/tokens/unitDisplayName'
// [maintainer: "the units are always blue and red and not in the colors of the factions"]
// FACTION colour, not seat colour — see `makeFactionColorOf`'s own note for why
// `ownerColor`/`colorIndex` was always red-and-blue in a two-player game.
import { makeFactionColorOf, makeHeroTokenArtOf } from '../../state/factions'
import { useCombatStore } from '../../state/combatStore'
import { sideOfUnit, supportersBySide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { useCombatDrag } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { useCombatUnitDraggable } from '../../live/liveReact'
import { useCombatPairDraftStore } from './combatPairDraftStore'
import type { CombatPairDraftRow } from './combatPairDraftStore'
import { COMBAT_UNIT_SCALE, sideSign } from './combatSceneLayout'
import type {
  CombatDragPayload,
  CombatSlot,
  CombatSlotKind,
  CombatSlotTable,
  CombatSide,
  CombatState,
  CombatUnit,
  CombatUnitDragPayload,
} from './combatTypes'

export interface CombatUnitSlotsProps {
  table: CombatSlotTable
}

/**
 * The units' shared facing offset (doc 10 §2.2), combined with `sideSign(side)` at render time as
 * `sideSign(side) * COMBAT_UNIT_FACING` so the two screen sides differ by exactly π. NOT in
 * `combatSceneLayout.ts` — that module is frozen this wave (H7).
 *
 * ## Measured, not assumed
 *
 * Doc 10 §2.2 warns explicitly that no code anywhere normalises the 35 `.obj` models' forward axis
 * (`useUnitModel.ts` centres on X/Z and scales to height; it applies no rotation) and worked an
 * EXAMPLE assuming the authored forward is `-Z` (giving `+Math.PI / 2`). That assumption was checked
 * against the actual geometry rather than trusted:
 *
 * **Method.** For each `.obj`, every `v x y z` line was parsed directly (they are plain text — no
 * renderer needed). The shared circular base-disc rim (a near-perfect circle of `sqrt(x²+z²) ≈ 0.5`,
 * present on every ground unit as the token's stand) and the thin flight-stand pole
 * (`sqrt(x²+z²) < 0.025`, present on flyers) were stripped, isolating the actual unit body. Two
 * checks were then run on the stripped body: (1) X-axis symmetry (`|maxX + minX|` — near 0 confirms
 * X is the model's LEFT/RIGHT axis, never the facing one) and (2) which end of Z the body's mass
 * skews toward (`sign(maxZ + minZ)`), cross-checked visually with an ASCII density raster
 * (top-down and profile) for the models with the clearest directional feature (a held weapon, a
 * fighter's nose/engine silhouette).
 *
 * **Result, checked against the fixture's races: `marine`, `firebat`, `siegetank`, `wraith`,
 * `goliath`, `ghost`, `vulture`, `medic`, `sciencevessel`, `valkyrie`, `zealot`, `dragoon`.**
 * X-axis symmetry holds tightly for every one of them (`|maxX + minX|` under 0.02 for all but
 * `medic`/`zealot`, which are still an order of magnitude smaller than their Z skew) — X is
 * consistently the left/right axis, confirming a single Y-rotation is the right KIND of fix.
 * On Z, most humanoid/ground units skew **`+Z`** (a held weapon reaching forward): `marine`
 * (ASCII-confirmed: a thin rifle-shaped tail trails toward `+Z` off an otherwise Z-centred torso
 * blob), `goliath`, `vulture`, `medic`, `valkyrie`, `dragoon` (weakly). **They do NOT all agree**:
 * `wraith` skews **`-Z`**, and its top-down ASCII raster shows why — a symmetric pointed nose near
 * `Z ≈ -0.83` and a wide twin-engine cluster near `Z ≈ +0.3..0.4`, i.e. the Wraith's nose (front)
 * points `-Z`, opposite the ground units' `+Z`-forward gun convention. `sciencevessel` skews `-Z`
 * too (same sign as `wraith`, both are the "vessel-shaped" hulls rather than a held-weapon
 * silhouette). `firebat` and `ghost` measure close to zero skew on this method (their forward
 * feature is a shorter/centred weapon) — inconclusive rather than confirming either direction.
 * `zealot`'s X asymmetry (`0.155`) is comparable to its Z asymmetry, meaning it is NOT simply
 * Z-elongated in a symmetric idle pose (likely a lunging/diagonal stance) — its single-axis
 * asymmetry reading is not trustworthy either way.
 *
 * **Conclusion.** The 35 models do **not** universally agree on a forward axis or direction — doc
 * 10's own risk section (§2.2's warning box) is confirmed, concretely, for at least `wraith` and
 * `sciencevessel` against the majority. Per doc 10's explicit instruction for this exact outcome
 * ("if they disagree: ship the uniform rotation anyway, and report precisely which models disagree
 * and what it costs"), ONE uniform per-side rotation ships, tuned to the MAJORITY reading (`+Z`
 * forward — the more common, more populated race roster: most Terran ground units plus `valkyrie`).
 * The cost, stated honestly: `wraith` and `sciencevessel` (and, less certainly, any other vessel
 * -shaped hull sharing their silhouette rather than a held-weapon one) will face AWAY from the
 * opponent rather than toward them once placed; `firebat`/`ghost`/`zealot`'s facing is simply
 * unverified by this method. A per-model facing-offset table is out of this milestone's budget
 * (doc 10 §2.2: it would live in `scene/map/tokens/unitModelFor.ts`, outside README D2's
 * "nothing in `src/scene/**` changes" budget) and is recorded here as its own follow-up, not
 * smuggled into this file.
 *
 * **The value.** Y-rotation by θ maps `(0,0,1)` (this measurement's `+Z`-forward result) to
 * `(sinθ, 0, cosθ)` under THREE's standard rotation-Y convention. The viewer sits at `+X` and must
 * face `-X`: `sinθ = -1, cosθ = 0 ⇒ θ = -π/2`. `sideSign('viewer') = +1` gives the viewer
 * `-π/2` directly; `sideSign('opponent') = -1` gives the opponent `+π/2`, facing `+X` — both sides
 * turned toward the centreline, for free. **This is the OPPOSITE sign from doc 10 §2.2's own worked
 * example** (`+Math.PI / 2`, which assumed an authored forward of `-Z`); that example is superseded
 * by this measurement, which is what the doc's own `⚠ VERIFY, DO NOT ASSUME` box asked for.
 */
export const COMBAT_UNIT_FACING = -Math.PI / 2

/**
 * **A destroyed unit lies on its side** — the maintainer's ask, verbatim: *"When a skirmish is
 * resolved (and a unit should be destroyed), we want to flip the destroyed unit on the side (flip it
 * downwards towards the camera by 90 degrees so it lays on its side)."*
 *
 * Applied as the **X** component of the same outer `<group>` that already carries position and the
 * `COMBAT_UNIT_FACING` Y rotation: `rotation={[COMBAT_UNIT_DESTROYED_TILT, rotationY, 0]}`.
 *
 * ## ⚠ Derived, not guessed — the axis
 *
 * THREE's default Euler order is `'XYZ'`, which composes as `R = RX · RY · RZ`; a vector is
 * therefore turned by RY **first** and RX **second**. RY leaves the model's own up vector `(0,1,0)`
 * exactly where it is (the Y axis is RY's fixed axis), so **RX acts on an upright unit no matter
 * which way it is facing** — the tilt is a world-space fall, not a model-space one, and the two
 * rotations do not interact. That is what makes ONE constant correct for both screen sides.
 *
 * X is also the only axis that can produce a fall toward the camera at all: the camera's azimuth is
 * FIXED at 0 (`combatSceneLayout.ts` §1: *"the camera looks straight down −Z … with azimuth 0 the
 * camera's right vector is exactly `+X`"*), so the camera lies in the YZ plane and "toward the
 * camera" is a purely ±Z direction. A rotation that moves `+Y` into ±Z is a rotation about X.
 * A Z rotation would topple the unit sideways off the screen; a Y rotation would just spin it.
 *
 * ## ⚠ Derived, not guessed — the sign
 *
 * `combatCameraPosition(panX, distance)` returns
 * `[panX, COMBAT_CAMERA_TARGET_Y + d·sin(34°), COMBAT_AIM_Z + d·cos(34°)]` and
 * `combatCameraTarget(panX)` returns `[panX, COMBAT_CAMERA_TARGET_Y, COMBAT_AIM_Z]`. Subtracting:
 * the camera sits at `+d·cos(34°)` in Z from the point it aims at — i.e. **the camera is on the
 * `+Z` side of the battlefield**, and `panX` cancels out of the difference entirely (it moves camera
 * and target by the same amount — a pure lateral dolly), so this holds at every pan position. "Down
 * toward the camera" is therefore `+Z`.
 *
 * Rotating by θ about X maps `(0, 1, 0)` to `(0, cos θ, sin θ)`. Wanted: `(0, 0, +1)`, so
 * `cos θ = 0`, `sin θ = +1` ⇒ **θ = +π/2**. Negating it would lay every wreck away from the camera,
 * face-down behind its own slot. The magnitude is π/2 because the ask says ninety degrees.
 *
 * The `.obj` models are authored **base at `y = 0`, centred on X/Z** (`useUnitModel.ts`'s own
 * header), so this rotation about the group origin swings the standing body down flat onto the
 * ground plane extending toward the camera, rather than burying half of it under `y = 0`.
 *
 * ## ⚠ The models' forward-axis disagreement does NOT affect the fall
 *
 * `COMBAT_UNIT_FACING` above records that the 35 `.obj` models do not agree on a forward axis —
 * `wraith` and `sciencevessel` skew `−Z` where the majority skews `+Z`, so those two render facing
 * backwards. That is a known, documented follow-up and is **not fixed here**. It has no bearing on
 * this constant: every model's UP axis is `+Y` regardless of which way it faces, and (per the axis
 * argument above) RY does not move `+Y`. So every unit — backwards-facing ones included — tips its
 * top toward the camera through exactly the same 90°, and lands flat on the ground either way. The
 * only thing the disagreement changes is *which face ends up skyward*: a majority-axis unit comes to
 * rest on its back, `wraith`/`sciencevessel` on their front. Cosmetic, and it will fix itself the
 * day the per-model facing table lands. The anchor test asserts the independence directly by running
 * the composed rotation at both sides' `rotationY` and at deliberately off-axis values.
 */
export const COMBAT_UNIT_DESTROYED_TILT = Math.PI / 2

/** One resolved (unit, geometric-slot-address) pairing. `kind` is narrowed to the two kinds this
 *  file ever places — `combatSlots` also emits `standardCard`/`reinforcementCard`, C.2's business. */
interface PlacedUnit {
  unit: CombatUnit
  row: number
  side: CombatSide
  kind: Extract<CombatSlotKind, 'frontline' | 'support'>
  index: number
}

const SIDES: readonly CombatSide[] = ['viewer', 'opponent']

function slotKey(row: number, side: CombatSide, kind: CombatSlotKind, index: number): string {
  return `${row}|${side}|${kind}|${index}`
}

/**
 * Every front-line and support unit currently on the board, across the RENDERED rows only
 * (`table.rowCount`, which already reflects `MAX_RENDERED_ROWS` — doc 03 §3.4). Allocates (builds an
 * array and calls the allocating `supportersBySide`); call from a `useMemo`, never a selector (H3).
 *
 * A `null` `attackerUnit`/`defenderUnit` (doc 09 §3.2 — a row not yet paired on that side) is skipped
 * exactly like a dangling id below: one empty front-line slot never blanks the rest of the row or the
 * board.
 */
function placedUnits(state: CombatState, rowCount: number): PlacedUnit[] {
  const entries: PlacedUnit[] = []
  for (let row = 0; row < rowCount; row++) {
    const skirmish = state.skirmishes[row]
    if (!skirmish) continue
    for (const unitId of [skirmish.attackerUnit, skirmish.defenderUnit]) {
      if (unitId === null) continue // not yet paired on this side (doc 09 §3.2) — render nothing here
      const unit = state.units[unitId]
      if (!unit) continue // dangling id in store data — skip this one slot, never crash the scene
      try {
        entries.push({ unit, row, side: sideOfUnit(state, unitId), kind: 'frontline', index: 0 })
      } catch {
        // owner is neither attacker nor defender — malformed store data; skip, don't blank the board
      }
    }
    const bySide = supportersBySide(state, row)
    for (const side of SIDES) {
      bySide[side].forEach((unit, index) => {
        entries.push({ unit, row, side, kind: 'support', index })
      })
    }
  }
  return entries
}

/** This repo's established "provisional, not yet real" translucency — same number as
 *  `PendingUnitTokens.tsx`'s `PENDING_OPACITY`, `SetupCarriedPiece.tsx`'s `CARRIED_PLANET_OPACITY`,
 *  `CombatSlotHighlights.tsx`'s `CANDIDATE_OUTLINE_OPACITY` and `CombatCardSlots.tsx`'s
 *  `EMPTY_CARD_OUTLINE_OPACITY` — each file declares its own local constant rather than importing a
 *  shared one (the established idiom here), so this one is local too. Fed straight to `UnitModel`'s
 *  own `opacity` prop, which never sets `alphaTest` (doc 08 §5.3's trap; `UnitModel.tsx`'s own props
 *  confirm), so this stays merely translucent. */
const PENDING_OPACITY = 0.55

/**
 * A drafted-but-not-yet-confirmed front-line half, for every row/side `useCombatPairDraftStore`
 * currently holds — this file's header CORRECTION explains the defect this closes. Same shape as
 * `PlacedUnit` (`kind` is always `'frontline'`, `index` always `0`, matching the one geometric slot
 * a front-line half ever occupies), so it renders through the identical path `placedUnits`' entries
 * do.
 *
 * Skips a (row, field) whose CONFIRMED half is already non-null — the reseed-race guard this file's
 * header explains (and, defensively, the "drop lands on an already-paired row" question
 * `combatPairDraftStore.ts`'s own CORRECTION investigates). `CombatSkirmish.attackerUnit`/
 * `.defenderUnit` are only ever BOTH null or BOTH non-null on a real frame (`PairSkirmish` creates a
 * row atomically — doc 09 §3.2's widening note), so checking just the drafted half's own field is
 * enough; there is no partially-confirmed row to miss.
 *
 * Bounded by `Math.min(draftRows.length, rowCount)`, the same "rendered rows only" discipline
 * `placedUnits` applies via its own `rowCount` parameter (doc 03 §3.4) — a draft row beyond the
 * table's rendered rows (should not happen; `combatDrop.ts`'s candidates never offer one) is simply
 * never visited rather than indexing past the slot table.
 */
function provisionalUnits(
  state: CombatState,
  draftRows: CombatPairDraftRow[],
  rowCount: number,
): PlacedUnit[] {
  const entries: PlacedUnit[] = []
  const n = Math.min(draftRows.length, rowCount)
  for (let row = 0; row < n; row++) {
    const draftRow = draftRows[row]!
    const skirmish = state.skirmishes[row]
    const halves: readonly [string | null, 'attackerUnit' | 'defenderUnit'][] = [
      [draftRow.attackerUnit, 'attackerUnit'],
      [draftRow.defenderUnit, 'defenderUnit'],
    ]
    for (const [unitId, field] of halves) {
      if (unitId === null) continue
      if (skirmish && skirmish[field] !== null) continue // already confirmed — see header
      const unit = state.units[unitId]
      if (!unit) continue // dangling id — degrade, never throw (doc 01 §A.6)
      try {
        entries.push({ unit, row, side: sideOfUnit(state, unitId), kind: 'frontline', index: 0 })
      } catch {
        // owner is neither attacker nor defender — malformed store data; skip, don't blank the board
      }
    }
  }
  return entries
}

/**
 * One placed unit's model + drag-source wrapper — a real CHILD component (keyed on `unit.id`), not
 * an inline closure inside `CombatUnitSlots`'s own `.map()` (B.4). `useCombatUnitDraggable` is a
 * REACT HOOK, and the number of placed units varies across renders (a skirmish gets paired, a
 * supporter is reassigned), so calling it a variable number of times inside ONE component instance's
 * `.map()` would violate the Rules of Hooks. This is the same per-item-component shape
 * `scene/map/AreaMarkers.tsx`'s `AreaDropTarget` already uses for `useUnitDropHighlight` — each
 * `PlacedUnitGroup` instance calls the hook exactly once, every render of ITSELF, so the parent
 * array's length never affects hook ordering. See `CombatStagingArea.tsx`'s "Milestone B.4" header
 * section for the fuller invariant this hook exists to preserve (pickable/droppable/highlighted must
 * agree).
 */
function PlacedUnitGroup({
  unit,
  row,
  kind,
  slot,
  color,
  model,
  rotation,
  startDrag,
}: {
  unit: CombatUnit
  row: number
  kind: Extract<CombatSlotKind, 'frontline' | 'support'>
  slot: CombatSlot
  color: string
  model: ReactNode
  /** `[tiltX, facingY, 0]` — see `COMBAT_UNIT_FACING`/`COMBAT_UNIT_DESTROYED_TILT`. */
  rotation: [number, number, number]
  startDrag: (payload: CombatDragPayload, x: number, y: number) => void
}) {
  // Phase-gated: `useCombatUnitDraggable` (B.4, `live/liveReact.ts`) is the ONE gate this file
  // consumes — never re-derived here. A unit it says no to gets a wrapper with no `onPointerDown`
  // at all, not a disabled one (the "no handler, not a disabled one" contract, preserved).
  //
  // ⚠ The hook is called UNCONDITIONALLY, before the `destroyed` refusal is folded in — a wreck must
  // not change how many hooks this component runs (Rules of Hooks), and a unit can become destroyed
  // between two renders of the same component instance.
  const draggable = useCombatUnitDraggable(unit.id) && unit.destroyed !== true
  if (!draggable) {
    return (
      <group position={slot.position} rotation={rotation}>
        {model}
      </group>
    )
  }

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    // `from`'s two available shapes (frozen `combatTypes.ts`, W2.0) — see this file's header
    // CORRECTION for why a front-line origin uses `{ kind: 'staging' }` rather than a third,
    // nonexistent `'frontline'` variant.
    const from: CombatUnitDragPayload['from'] =
      kind === 'support' ? { kind: 'support', row } : { kind: 'staging' }
    const payload: CombatDragPayload = {
      kind: 'combatUnit',
      unitId: unit.id,
      from,
      unitDefId: unit.unitDefId,
      color,
    }
    startDrag(payload, e.nativeEvent.clientX, e.nativeEvent.clientY)
  }
  return (
    <group position={slot.position} rotation={rotation} onPointerDown={handlePointerDown}>
      {model}
    </group>
  )
}

export function CombatUnitSlots({ table }: CombatUnitSlotsProps) {
  // Whole-store subscription, exactly like `CombatViewport.tsx`'s own: this component must react to
  // ANY battle change (a drag reassigning a supporter, a phase confirm) and there is no narrower
  // snapshot to select that wouldn't just be this same allocation one level up (H3 is about a
  // SELECTOR allocating per `getSnapshot`, not about reading the whole store).
  const combat = useCombatStore()
  const players = useGameStore((s) => s.players)
  const buildTracks = useGameStore((s) => s.catalog.buildTracks)
  const catalogUnits = useGameStore((s) => s.catalog.units)
  const { startDrag } = useCombatDrag()
  // A primitive read (a string id or null), not an object/array — safe straight off the selector.
  const draggedUnitId = useCombatDragStore((s) =>
    s.dragging && s.payload?.kind === 'combatUnit' ? s.payload.unitId : null,
  )

  const colorOf = useMemo(() => makeFactionColorOf(players), [players])
  const heroTokenArtOf = useMemo(() => makeHeroTokenArtOf(players), [players])
  const unitNameMap = useMemo(() => buildUnitNameMap(buildTracks), [buildTracks])

  const slotsByKey = useMemo(() => {
    const map = new Map<string, CombatSlot>()
    for (const slot of table.slots) map.set(slotKey(slot.row, slot.side, slot.kind, slot.index), slot)
    return map
  }, [table])

  const placed = useMemo(() => placedUnits(combat, table.rowCount), [combat, table.rowCount])
  // The pair draft (iteration 8 live-defect pass, this file's header) — a discrete-frequency
  // subscription, same shape `draggedUnitId` above already has: `rows` only changes on `place`/
  // `remove`/`clear`, never per pointermove.
  const draftRows = useCombatPairDraftStore((s) => s.rows)
  const provisional = useMemo(
    () => provisionalUnits(combat, draftRows, table.rowCount),
    [combat, draftRows, table.rowCount],
  )

  // Shared by both `placed` and `provisional` below — the only difference between a confirmed and a
  // provisional render is `opacity` (and the key prefix, so the two lists can never collide even in
  // the reseed-race window this file's header describes, where the SAME unit briefly has an entry in
  // both — see `provisionalUnits`' own guard for why that window is closed, this prefix is just
  // defense in depth).
  const renderEntry = (
    { unit, row, side, kind, index }: PlacedUnit,
    opacity: number,
    keyPrefix: string,
  ) => {
    // Mid-drag: the real model in the scene IS the ghost (`CombatDragGhost`, D.3) — this one
    // disappears for the duration, `StagingCanvas.ParkedItem`'s pattern (doc 04 §6). Applies equally
    // to a provisional unit being dragged back out (doc 01 §B.3's drag-out gesture).
    if (unit.id === draggedUnitId) return null

    const slot = slotsByKey.get(slotKey(row, side, kind, index))
    if (!slot) return null // table/store disagreement — never render at a guessed position

    const color = colorOf(unit.owner, unit.race)
    const { url, scale } = unitModelFor(unit.unitDefId, unit.race)
    const name = unitDisplayName(unit.unitDefId, unitNameMap, catalogUnits)
    const rotationY = sideSign(side) * COMBAT_UNIT_FACING
    // A destroyed unit stays at the slot it died in, at full opacity, rendered through the very
    // same `UnitModel`/`unitModelFor`/faction-colour path a live one is (H4 — a wreck is the unit's
    // own model, never a placeholder). The ONLY difference is this X tilt, and that it is inert.
    const rotation: [number, number, number] = [
      unit.destroyed === true ? COMBAT_UNIT_DESTROYED_TILT : 0,
      rotationY,
      0,
    ]

    // The wrapper carries position AND rotation; `UnitModel` receives neither, or the rotation
    // would orbit the unit around the world origin instead of spinning it in place (doc 10 §2.2).
    const model = (
      <UnitModel
        modelUrl={url}
        color={color}
        scale={scale * COMBAT_UNIT_SCALE}
        name={name}
        opacity={opacity}
        heroTokenArt={unit.hero ? heroTokenArtOf(unit.owner) : undefined}
      />
    )

    return (
      <PlacedUnitGroup
        key={`${keyPrefix}${unit.id}`}
        unit={unit}
        row={row}
        kind={kind}
        slot={slot}
        color={color}
        model={model}
        rotation={rotation}
        startDrag={startDrag}
      />
    )
  }

  return (
    <>
      {placed.map((entry) => renderEntry(entry, 1, ''))}
      {provisional.map((entry) => renderEntry(entry, PENDING_OPACITY, 'draft-'))}
    </>
  )
}
