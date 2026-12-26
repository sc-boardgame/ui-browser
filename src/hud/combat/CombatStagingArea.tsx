/**
 * CombatStagingArea — band 2, rendered TWICE: `side="opponent"` left, `side="viewer"` right
 * (doc 02 §2.2).
 *
 * The ask: *"Above the skirmishes, we have staging areas for both players on both sides. When
 * combat is started, these contain the units that are currently in the area. Only the right staging
 * area is actually controllable, the other just updates accordingly to how the other player places
 * units."*
 *
 * ## The tiles are REAL 3D assets — reused, not reimplemented (H4)
 *
 * Each unit renders through `hud/common/staging/StagingTile.tsx` (the shared per-tile idiom already
 * used by `hud/build/ModelTile.tsx` and `hud/setup/SetupStaging.tsx`), which frames its `model` in
 * its own mini `<Canvas>` alongside `PieceLights` — StagingTile owns the canvas/camera/light rig, we
 * only ever hand it a `model`. The model itself is `scene/map/tokens/UnitModel.tsx`, the SAME
 * component the map paints its own unit tokens with, wrapped in `<Suspense fallback={null}>` exactly
 * as `hud/build/buildModels.tsx`'s `ModelView` and `hud/setup/setupStagingModels.tsx`'s
 * `SetupPieceModel` both do for a suspending `.obj` load (`useUnitModel` calls R3F's `useLoader`,
 * which suspends). Iteration 7's live report was *"it looks like the agents completely recreated a
 * staging area instead of reusing it"* — this file is the fix that produced, and now reuses,
 * `StagingTile`.
 *
 * `unitModelFor(unit.unitDefId, unit.race)` resolves the model url/scale — the documented helper for
 * a WIRE-shaped unit id (`scene/map/tokens/unitModelFor.ts`'s own header names this exact case).
 * `unitDisplayName` (`scene/map/tokens/unitDisplayName.ts`, the same lookup the map's own hover
 * tooltip uses — never a raw id, never a race-generic fallback) supplies the tile's printed label.
 *
 * ## Colour — the owner's FACTION, with an honest degrade
 *
 * `CombatUnit` carries `owner` (a bare `PlayerId`), not a `colorIndex` — `state/gameStore.ts`'s
 * `players: PlayerSummary[]` is where that lives (the same bridge `CombatHands.tsx`'s
 * `playerIdForSide`/`gameStore.players.find` already crosses). When the owner resolves,
 * `playerColor(colorIndex)` is exactly the doc's own words. `EXAMPLE_BATTLE`'s opponent
 * ('tassadar') is deliberately NOT in the mock `players` fixture (doc 06 §3.1 only ever seeds the
 * local player), so a real prototype run must degrade rather than blow up: an unresolvable owner
 * falls back to `raceColor(unit.race)` — still `state/palette.ts`, still a real per-race
 * `playerColor()` index, never a hard-coded/guessed hex (the same two-step "resolve, then degrade,
 * never throw" shape `CombatHands.tsx`'s `cardBackArtFromHeroArt` fallback and
 * `unitDisplayName`'s own chain both already use). `state/factions.ts`'s `makeFactionColorOf()` is this exact
 * two-step lookup, consolidated (post-playtest) from what used to be a verbatim-copied local
 * `unitColor` here and in `CombatUnitSlots.tsx`.
 *
 * ## Left vs. right (README D3, **amended wave 2 — X.1**: the hot seat moves control, handedness
 * ## never does)
 *
 * > **CORRECTION (wave 2, X.1).** This table used to hardcode "the right (`viewer`) panel is the
 * > only controllable one" — the ask's original words, and part one's literal implementation
 * > (`draggable = side === 'viewer'`). README D3 was amended in doc 09/doc 10 to replace that
 * > corollary with **"only the *acting* side is controllable"**, because the engine's real flow has
 * > the attacker arranging **both** sides' front lines in `ESTABLISH_SKIRMISHES` (doc 09 §1.3), and
 * > `EXAMPLE_BATTLE`'s viewer is deliberately the DEFENDER — so under the old, viewer-only rule turn
 * > one would offer no legal gesture at all. Per-unit gating is now fully delegated to F.1's
 * > `canDragUnit(state, unitId)` (`state/combatModel.ts`), which already folds in `actingSide`/
 * > `canAct`/`COMBAT_HOTSEAT` internally — this file calls it once per staged unit and never
 * > re-derives the table. Every unit in one side's `staging` array shares that side's owner, so
 * > `canDragUnit`'s answer is uniform across a whole panel at any given phase; "which panel is
 * > controllable" is simply that per-tile answer read in bulk.
 *
 * > **CORRECTION (iteration 9, B.4).** `canDragUnit` is now the MOCK arm only — see this file's
 * > "Milestone B.4" section above. `useCombatUnitDraggable(unit.id)` is the one gate consumed today;
 * > it still calls `canDragUnit` under the hood in mock mode, so the table below and the phase
 * > reasoning are unchanged for that regime, and reads `combatAcceptsUnitDrag` (the server's `legal`
 * > set) in live mode instead.
 *
 * | | `side="opponent"` (left) | `side="viewer"` (right) |
 * |---|---|---|
 * | Contents | `selectStaging(state, 'opponent')` | `selectStaging(state, 'viewer')` |
 * | Drag source | `useCombatUnitDraggable(unit.id)` per tile — **both** panels in `ESTABLISH_SKIRMISHES` (the attacker arranges both front lines), only the acting side's in `ASSIGN_SUPPORT`, neither in `PLACE_COMBAT_CARDS`/`RESOLVE_SKIRMISHES` (mock semantics; live asks the server the same question). A tile it says no to gets NO `onPress` at all (`StagingTile`'s own contract: "no handler is attached at all in that case, rather than a disabled one") | same rule, same hook |
 * | Visual | full opacity, no `--disabled`/dimmed modifier class — real information, not a greyed-out affordance (contrast `StagingCanvas`'s `INERT_OPACITY`, a different statement: "you may drag this but it is currently illegal"), **regardless of which side is currently acting** | same |
 * | Empty state | the caption alone; the panel keeps its height (fixed by `CombatViewport.css`'s `--combat-staging-h` on the containing band; this file adds no height of its own) | same |
 *
 * `selectStaging(s, side)` — never `s.staging[side].map(...)` inline — per `combatStore.ts`'s H3
 * contract: it is memoized on the id array's own identity, so two calls against an unchanged store
 * return the exact same `CombatUnit[]` reference (doc 08 §5.1's blank-page defect is exactly what a
 * fresh-array-per-call selector produces). `canDragUnit` needs the whole `CombatState`, not just the
 * staging array, so this component now takes a whole-store subscription (`useCombatStore()`, no
 * selector) exactly as `CombatUnitSlots.tsx` (G.1) already does, and derives `units` from it via
 * `selectStaging(combat, side)` — still the memoized function, just called directly rather than
 * through a second, narrower hook.
 *
 * ## Wave 2 — X.1: the dragged unit disappears from its own tile (test-audit.md §4.1, MISSING)
 *
 * The audit's own finding: this file never read `combatDragStore` at all, so a unit mid-drag stayed
 * visible in its staging tile at the same time its ghost (`CombatDragGhost.tsx`) followed the
 * pointer — doc 04 §6's *"the dragged unit disappears from the staging panel for the duration"* was
 * simply unimplemented here, even though `CombatUnitSlots.tsx` (G.1) already implements the same
 * contract correctly for placed units. Fixed by copying that file's pattern exactly: a primitive
 * selector off `combatDragStore` (safe straight off the selector, H3 — no allocation), and a
 * render-time skip, never a state mutation (`CombatDragContext.tsx`'s own comment: "a plain miss has
 * nothing in the store to undo").
 *
 * > **CORRECTION (wave 2, X.1) — doc 10 §3.1's own selector shape doesn't compile.** The milestone
 * > doc's prose gives `useCombatDragStore((s) => (s.dragging ? (s.payload?.unitId ?? null) : null))`
 * > as "the pattern to copy". `CombatDragPayload` is a discriminated union (`combatTypes.ts:24`:
 * > "Narrow on `payload.kind` before reading `unitId`/`cardId`. Never dodge it with `any`."), so
 * > `s.payload?.unitId` does not type-check when `payload` could be a `CombatCardDragPayload` (no
 * > `unitId` field). The code `CombatUnitSlots.tsx` actually ships — and this file now copies
 * > verbatim — narrows on `payload?.kind === 'combatUnit'` first:
 * > `s.dragging && s.payload?.kind === 'combatUnit' ? s.payload.unitId : null`. Still a primitive
 * > read, still safe straight off the selector; the doc's shorthand just predates the union type.
 *
 * ## Iteration 8, live-defect pass — a drafted unit disappears from its origin panel too
 *
 * Same shape as the X.1 fix directly above, one level up: turn 1's `PairSkirmish` gesture is two
 * drops (`combatPairDraftStore.ts`), and the first drop used to leave the unit visible BOTH here
 * (nothing had ever filtered it) AND, once `CombatUnitSlots.tsx`'s own live-defect pass started
 * rendering the draft, at its target front-line row — the same unit in two places at once. This file
 * did not own that rendering gap (doc 02 §4.1's file-ownership table assigns B.4's "render the
 * draft's held units" bullet to THIS file, but nothing here ever implemented it — see
 * `combatPairDraftStore.ts`'s own CORRECTION for the full investigation); it owns this half, the
 * panel-side suppression, which closes doc 01 §B.3's *"leaves the staging panel"* clause the same way
 * X.1 closed the mid-drag case: a primitive `Set<string>` read (`draftedUnitIds`, derived from the
 * SAME `rows` a `CombatUnitSlots.tsx` selector also reads), checked per tile alongside the existing
 * `draggedUnitId` skip.
 *
 * ## The drag — D.1's controller, not a new one
 *
 * `useCombatDrag()` returns a no-op-safe API until D.1 lands its provider (its own header: "a
 * `useCombatDrag` that threw would break `<CombatStagingArea>` at RENDER time, four waves before D.1
 * exists"). This file only ever calls `startDrag`; it builds no drag store, no pointer listeners, no
 * ghost. Both are correct now: a side's tiles are real drag sources, phase-gated by
 * `useCombatUnitDraggable` (B.4, mock arm still `canDragUnit`), inert until D.1 wires a live provider
 * underneath them.
 *
 * Both panels' internal overflow is horizontal-scroll (`overflow-x: auto`, `CombatStagingArea.css`)
 * — a side holding many leftover units never grows band 2 (doc 02 §2.2's "nothing in band 2 may
 * change [the band heights]").
 *
 * ## Milestone B.4 (iteration 9, doc 02 §4.1) — the drag source asks the server, not `canDragUnit`
 *
 * `useCombatUnitDraggable(unitId)` (`live/liveReact.ts`, A.4) is the ONE gate this file consumes now
 * — it owns the mock/live branch itself (mock: `canDragUnit`, byte-identical; live:
 * `combatAcceptsUnitDrag`, a presence check over the server's `legal` set), so this file names
 * neither `canDragUnit` nor `useIsLiveMode` directly. This is the SAME shape B.3 established for the
 * drop gate (`CombatSlotHighlights.tsx`'s "the highlight invariant") applied to the third member of
 * that family — pickable, droppable, highlighted must all agree, or a player can pick up a unit that
 * nothing will accept. Here that agreement is structural rather than a shared function reference:
 * `useCombatUnitDraggable` and `combatAcceptsUnitDrop`/the highlight's `candidates` `useMemo` all
 * read the identical `useLiveStore.getState().legal` (doc 01 §C.3) — a unit is a drag SOURCE here iff
 * `legal` names a command moving it, and a unit is a drop CANDIDATE (B.3) or an accepted RELEASE
 * (B.2) iff `legal` names a command landing it, so "can I pick this up" and "will something take it"
 * are two questions asked of the same list, never of two different rulebooks.
 *
 * `useCombatUnitDraggable` is a REACT HOOK, so it cannot be called once per unit inside this
 * component's own `.map()` — the array's length changes across renders (a unit gets placed, a side's
 * staging empties), and calling a hook a variable number of times within ONE component instance is
 * exactly what the Rules of Hooks forbid. `CombatStagingUnitTile` below is a real per-unit CHILD
 * component (keyed on `unit.id`) for exactly this reason — the same shape
 * `scene/map/AreaMarkers.tsx`'s `AreaDropTarget` already uses to call `useUnitDropHighlight` once per
 * mapped area rather than once per parent render: each child instance calls the hook a fixed number
 * of times (one) every render of ITSELF, so the array's own length is irrelevant to hook ordering.
 *
 * ## Visual-alignment pass (maintainer ask: "get the design of the staging area more inline with our
 * 'build menu' staging area")
 *
 * Two additive changes here, both driven by `CombatStagingArea.css`'s own header comment:
 *  - Each tile carries a `hud-combat-staging__tile--draggable` modifier when (and only when)
 *    `useCombatUnitDraggable` says this tile is a live drag source — the CSS hover/cursor affordance
 *    that modifier unlocks is an opt-IN, so a non-actionable tile never invites a drag it can't honour.
 *    This is layered on top of the existing gate, never a second one: `onPress` is still `undefined`
 *    for the same tiles it always was, so nothing about WHICH tiles are draggable changed, only
 *    whether a draggable one visually says so.
 *  - `units.length === 0` (the side's raw staged count, before the mid-drag single-tile filter below)
 *    now renders a caption-adjacent hint, matching Build's/Setup's own empty-state text — this panel
 *    used to render nothing but an empty row when a side had nothing staged.
 *
 * ## ⭐⭐ CORRECTION (this task, maintainer ask: *"the staging areas should disappear when all units
 * ## are placed (skirmishes are built and confirmed)"*) — supersedes BOTH empty-state bullets above
 *
 * The panel now **renders `null`** when its side has nothing staged, instead of rendering a caption
 * over an empty row (iteration 8's "keeps its height" rule) or the hint the visual-alignment pass
 * added on top of it. Both of those are superseded: an empty panel is 21vh of opaque chrome
 * announcing a surface that can no longer do anything.
 *
 * **Why "the panel is empty" is exactly the maintainer's condition, and not merely close to it.**
 * The ask names two things — *"all units are placed"* and *"skirmishes are built and confirmed"* —
 * and the engine already treats them as one and the same fact:
 * `state/combatModel.ts`'s `supportAssignmentComplete` is a verbatim port of
 * `BattleQuery.supportAssignmentComplete:206-208`
 * (`return unassignedSupportCandidates(state, frame, controller).isEmpty();`), whose whole body
 * reduces here to **`s.staging[screenSide].length === 0`**. So the completeness check that gates a
 * side's ASSIGN_SUPPORT confirm IS "this side's staging panel is empty" — the panel disappears at
 * precisely the moment the engine itself calls that side's placement complete. No step/phase test is
 * needed, and deliberately none is used: a step gate would have to name `PLACE_COMBAT_CARDS` and
 * everything after it, which is a second, weaker rulebook for a question the panel's own contents
 * already answer.
 *
 * **This is per-side, not per-band.** One side can finish placing while the other is still dragging
 * (`ASSIGN_SUPPORT` runs attacker-then-defender, doc 09 §1.3), and the finished side's panel goes
 * immediately — the same "vanish entirely when nothing is legal" convention `CombatPanRail` follows
 * for the pan rail and `live/hud/CommandsArea.tsx` for the command row.
 *
 * ⚠ **A splash wreck keeps its panel alive, deliberately — this does NOT regress the splash fix.**
 * The `[Splash fix]` note below records that an unassigned unit killed by splash is drawn *only*
 * here, because it never entered a slot. A wreck is still a member of `state.staging[side]`
 * (`projectBattle.ts`'s `stagingFor` stopped filtering wrecks out for exactly that reason), so
 * `units.length` is non-zero for as long as one is standing and the panel stays mounted through
 * `RESOLVE_SPLASH_DAMAGE` to show it. The two requirements do not collide: "hide the panel when the
 * side has placed everything" and "show the wreck of something that was never placed" are answered
 * by the same count.
 *
 * ⚠ **Mid-drag it counts the RAW staged array, before the two skip filters below.** `units.length`
 * is read before the `draggedUnitId`/`drafted` render-time skips, so dragging a side's LAST unit out
 * does not make its own panel vanish underneath the gesture (the panel would otherwise disappear the
 * instant the drag started, taking the drag's origin with it, and reappear on a miss). The panel goes
 * only once the drop has actually removed the unit from `state.staging[side]`.
 *
 * ⚠ **The band keeps its height; only the panels leave.** `.hud-combat__band--staging`'s
 * `flex-basis: var(--combat-staging-h)` is untouched, because `combatSceneLayout.ts`'s camera fit is
 * frozen (H7) against the band column's geometry — collapsing band 2 would move band 3's own extent
 * out from under a `distance` that is computed once at battle open and held constant. What changes is
 * that the band's 21vh is now genuinely transparent when both panels are gone, so the full-bleed
 * canvas behind it shows through *and* is reachable: `CombatViewport.css` gives
 * `.hud-combat__band--staging` the same `pointer-events: none` bands 1/4/5 already carry, with
 * `.hud-combat-staging` itself re-enabling `auto` (`CombatStagingArea.css`) — item 7's exact
 * click-through pattern, applied to the one band that never got it. Without that, an empty band 2
 * would go on swallowing every click aimed at the farthest skirmish row beneath it.
 */
import { Suspense, useMemo } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { StagingTile } from '../common/staging/StagingTile'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { buildUnitNameMap, unitDisplayName } from '../../scene/map/tokens/unitDisplayName'
// [maintainer: "the units are always blue and red and not in the colors of the factions"]
// FACTION colour, not seat colour — see `makeFactionColorOf`'s own note for why
// `ownerColor`/`colorIndex` was always red-and-blue in a two-player game.
import { makeFactionColorOf, makeHeroTokenArtOf } from '../../state/factions'
import { selectStaging, useCombatStore } from '../../state/combatStore'
import { viewerBattleSide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { useCombatDrag } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { useCombatUnitDraggable } from '../../live/liveReact'
import { draftedUnitIds, useCombatPairDraftStore } from './combatPairDraftStore'
import { COMBAT_UNIT_DESTROYED_TILT } from './CombatUnitSlots'
import type { CombatDragPayload, CombatSide, CombatUnit } from './combatTypes'
import './CombatStagingArea.css'

export interface CombatStagingAreaProps {
  /** Which panel this is. Which one is controllable is phase-dependent, not fixed to `'viewer'`
   *  (README D3, amended — see this file's header). */
  side: CombatSide
}

/** The real 3D content for one staged unit — `unitModelFor` resolves the model exactly as the map
 *  does, wrapped in `<Suspense>` because `useUnitModel` suspends on the `.obj` load (matches
 *  `ModelView`'s and `SetupPieceModel`'s own per-branch `<Suspense fallback={null}>`). */
function CombatStagingUnitModel({
  unit,
  color,
  heroTokenArt,
}: {
  unit: CombatUnit
  color: string
  heroTokenArt?: string
}) {
  const { url, scale } = unitModelFor(unit.unitDefId, unit.race)
  const model = <UnitModel modelUrl={url} color={color} scale={scale} heroTokenArt={heroTokenArt} />
  return (
    <Suspense fallback={null}>
      {/* [Splash fix] A wreck lies on its side HERE TOO, not only in a skirmish slot. A unit killed
          by splash while standing unassigned never entered a slot — the staging panel is the only
          place it is ever drawn (`projectBattle.ts`'s header, "⚠⚠ Splash: the frame does not name
          every unit that dies"), so without this the flip the maintainer asked for would simply not
          happen for the case that prompted it.

          `COMBAT_UNIT_DESTROYED_TILT` is imported from `CombatUnitSlots.tsx` rather than restated:
          it is a MEASURED constant with a derivation (axis and sign both) written down beside it,
          and two copies of a measurement drift. The Y facing is deliberately NOT copied across —
          a slot's `sideSign(side) * COMBAT_UNIT_FACING` orients a unit against its OPPONENT across
          a battlefield, and a tile has neither an opponent nor a battlefield. */}
      {unit.destroyed === true ? (
        <group rotation={[COMBAT_UNIT_DESTROYED_TILT, 0, 0]}>{model}</group>
      ) : (
        model
      )}
    </Suspense>
  )
}

/**
 * One staged unit's tile — a real CHILD component, not an inline closure inside the parent's
 * `.map()` (B.4, see this file's header "Milestone B.4" section for why). `useCombatUnitDraggable`
 * is called exactly once here, every render of THIS instance, regardless of how many tiles the
 * panel currently holds.
 */
function CombatStagingUnitTile({
  unit,
  color,
  heroTokenArt,
  label,
  startDrag,
  dragged,
}: {
  unit: CombatUnit
  color: string
  /** The owner's hero-token art, set only for a hero (ui-browser#101). */
  heroTokenArt?: string
  label: string
  startDrag: (payload: CombatDragPayload, x: number, y: number) => void
  dragged: boolean
}) {
  // Phase-gated: `useCombatUnitDraggable` (B.4, `live/liveReact.ts`) is the ONE gate this file
  // consumes — never re-derived here (see this file's header table). A unit it says no to gets no
  // `onPress` at all — `StagingTile`'s own contract attaches NO pointer handler in that case, which
  // is what makes it genuinely inert rather than merely "disabled".
  // ⚠ The hook is called UNCONDITIONALLY, before the `destroyed` refusal is folded in — the same
  // Rules-of-Hooks discipline (and the same `&& unit.destroyed !== true` conjunct) `CombatUnitSlots`
  // carries, and for the same reason: a unit can become a wreck between two frames without this
  // component's hook count being allowed to change. In live mode this is belt-and-braces —
  // `combatAcceptsUnitDrag` is a presence check over the server's `legal` set and no command may
  // name a destroyed unit — but it is what the projection's `stagingFor` filter used to guarantee
  // by dropping wrecks outright, and that filter had to go for the wreck to render at all.
  const draggable = useCombatUnitDraggable(unit.id) && unit.destroyed !== true
  const picked = useCombatDragStore((s) => s.picked?.kind === 'combatUnit' && s.picked.unitId === unit.id)
  const pick = useCombatDragStore((s) => s.pick)
  const payload: CombatDragPayload = {
    kind: 'combatUnit',
    unitId: unit.id,
    from: { kind: 'staging' },
    unitDefId: unit.unitDefId,
    color,
  }
  const onPress = draggable
    ? (p: CombatDragPayload, e: ReactPointerEvent<HTMLDivElement>) => {
        e.preventDefault()
        startDrag(p, e.clientX, e.clientY)
      }
    : undefined
  return (
    <StagingTile
      className={`hud-combat-staging__tile${draggable ? ' hud-combat-staging__tile--draggable' : ''}${picked ? ' hud-combat-staging__tile--picked' : ''}${dragged ? ' hud-combat-staging__tile--dragged' : ''}`}
      canvasClassName="hud-combat-staging__tile-canvas"
      labelClassName="hud-combat-staging__tile-label"
      label={label}
      ariaLabel={draggable ? `Place ${label} in a skirmish` : label}
      payload={payload}
      onPress={onPress}
      onActivate={draggable ? pick : undefined}
      model={<CombatStagingUnitModel unit={unit} color={color} heroTokenArt={heroTokenArt} />}
    />
  )
}

export function CombatStagingArea({ side }: CombatStagingAreaProps) {
  // Whole-store subscription, exactly like `CombatUnitSlots.tsx` (G.1): `selectStaging` below needs
  // the full `CombatState`, not just this side's staging array, and there is no narrower snapshot to
  // select that wouldn't just be this same read one level up (H3 is about a SELECTOR allocating per
  // `getSnapshot`, not about reading the whole store). `selectStaging` is still the memoized
  // function — called directly here rather than through a second, narrower hook — so `units` stays
  // referentially stable across renders where `staging[side]`'s own array identity is unchanged.
  const combat = useCombatStore()
  const units = selectStaging(combat, side)
  const players = useGameStore((s) => s.players)
  const buildTracks = useGameStore((s) => s.catalog.buildTracks)
  const catalogUnits = useGameStore((s) => s.catalog.units)
  const { startDrag } = useCombatDrag()
  // A primitive read (a string id or null), not an object/array — safe straight off the selector
  // (H3). Narrows on `payload.kind` first because `CombatDragPayload` is a discriminated union
  // (`combatTypes.ts:24`) — see this file's header CORRECTION for why the milestone doc's own
  // shorthand selector doesn't type-check. Copied verbatim from `CombatUnitSlots.tsx` (G.1).
  const draggedUnitId = useCombatDragStore((s) =>
    s.dragging && s.payload?.kind === 'combatUnit' ? s.payload.unitId : null,
  )
  // The pair draft (iteration 8 live-defect pass — `combatPairDraftStore.ts`'s own CORRECTION):
  // closes doc 01 §B.3's "leaves the staging panel" half of "a drafted unit renders as *held*". A
  // unit whose front-line half is drafted (either side, any row) is no longer offered by ITS OWN
  // origin panel — `CombatUnitSlots.tsx` is now what renders it, translucent, at its target row.
  const draftRows = useCombatPairDraftStore((s) => s.rows)
  const drafted = useMemo(() => draftedUnitIds(draftRows), [draftRows])

  const colorOf = useMemo(() => makeFactionColorOf(players), [players])
  const heroTokenArtOf = useMemo(() => makeHeroTokenArtOf(players), [players])
  const unitNameMap = useMemo(() => buildUnitNameMap(buildTracks), [buildTracks])

  // [This task] ⭐⭐ The panel disappears once this side has nothing staged — see this file's header
  // CORRECTION for why an empty `staging[side]` IS the maintainer's "all units are placed
  // (skirmishes are built and confirmed)", cited to `supportAssignmentComplete`'s own engine port.
  //
  // ⚠ AFTER every hook above, never before: the two `useMemo`s, `useCombatDrag` and all four store
  // subscriptions must run on every render of this instance regardless of the answer, or a side
  // emptying its panel would change this component's hook count (rules of hooks). This is the same
  // discipline `CombatStagingUnitTile` above states for `useCombatUnitDraggable` vs. the `destroyed`
  // refusal, one level up.
  //
  // ⚠ `units.length`, not the post-filter tile count: a unit currently being dragged out, or held in
  // the pair draft, is still IN `state.staging[side]` and still counts — see the header's "mid-drag"
  // note for why the panel must not vanish underneath its own gesture.
  // Pieces already drafted into a pair are drawn on the field, so an emptied tray goes away.
  if (units.every((u) => drafted.has(u.id))) return null

  return (
    <div className={`hud-combat-staging hud-combat-staging--${side}`}>
      <span className="hud-combat-staging__caption">
        {side === 'viewer' && viewerBattleSide(combat) !== null ? 'Your units' : 'Their units'}
      </span>
      <div className="hud-combat-staging__tiles">
        {units.map((unit) => {
          // Mid-drag: the real model IS the ghost (`CombatDragGhost`, D.3) — this tile disappears for
          // the duration, `StagingCanvas.ParkedItem`'s pattern (doc 04 §6), and reappears on a miss
          // (state unchanged) or is simply gone on a hit (state changed, `unit` no longer in `units`).
          // Provisionally paired (this file's header, live-defect pass): the unit is still in
          // `state.staging[side]` (no command has been sent — README E2, no optimism), but it now
          // renders at its target front-line row instead, translucent (`CombatUnitSlots.tsx`). One
          // unit, one place on screen.
          if (drafted.has(unit.id)) return null

          const color = colorOf(unit.owner, unit.race)
          const label = unitDisplayName(unit.unitDefId, unitNameMap, catalogUnits)
          return (
            <CombatStagingUnitTile
              key={unit.id}
              unit={unit}
              color={color}
              heroTokenArt={unit.hero ? heroTokenArtOf(unit.owner) : undefined}
              label={label}
              startDrag={startDrag}
              dragged={unit.id === draggedUnitId}
            />
          )
        })}
      </div>
    </div>
  )
}
