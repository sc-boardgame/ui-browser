/**
 * Project the wire `PlayerView`'s top `BattleFrame` into the combat viewport's `CombatState` —
 * Iteration 9, milestone **A.1**, doc `docs/agents/tasks/iteration9/01-projection-and-commands.md`
 * §A.
 *
 * Pure and total, exactly like its two siblings (`projectView.ts`, `projectCatalog.ts`):
 * `(wireView, uiCatalog) -> {state, index} | null`. No React, no I/O, no store access. **Every
 * lookup degrades (skip / `null` / fallback) rather than throwing** — that contract is not a style
 * preference here, it is the fix for a live crash class (see "the dangling-unit rule" below).
 * Same input ⇒ same output: unit ids are derived from the wire `UnitId`'s own components (never an
 * array position) and every list is emitted in a deterministic order, so React keys and in-flight
 * drags stay coherent across re-seeds.
 *
 * `null` when there is no open frame at all, or the **top** frame is not a `BattleFrame` — the same
 * shape `setupFrameFlow.ts`'s `setupFrameInfo` already has, which is what lets §E's observer be one
 * `useEffect` with no separate "is there a battle" predicate. `topFrame`, never `findFrame`: a
 * `BattleFrame` can sit *below* the top of the stack while something else is open, and every one of
 * the engine's own battle guards keys on position 0 (`BattleDecider.currentBattleFrame`,
 * `LegalCommandGenerator.openBattleFrame`).
 *
 * ## What is a copy, what is derived, what is dropped
 *
 * | `CombatState` field | Source |
 * |---|---|
 * | `step` / `awaiting` / `areaIndex` / `attacker` / `defender` | verbatim from the frame |
 * | `planetId` | **`engineToUiPlanetId(frame.planet)`** — NOT a straight copy, see below |
 * | `viewer` | `wire.player` (`BattleFrame` does not carry it) |
 * | `skirmishes` | `frame.skirmishes` mapped, **padded** to `skirmishCount(...)`, unaccountable ids dropped |
 * | `units` | `wire.state.units` filtered to the contested area, both battle owners only, **plus a `destroyed: true` tombstone per unit the frame still names that the engine has destroyed** |
 * | `staging` | ported `BattleQuery.unassignedSupportCandidates` — a set difference, not a rule |
 * | `hands` | the viewer's own `Player.hand` + the opponent's `PlayerView.handSizes` COUNT |
 * | `modules` | each side's `Player.moduleCounts`, expanded to one `ModuleRef` per counted module |
 * | `resolvedRows` | derived — a port of `BattleQuery.isSkirmishResolved`, see below |
 * | `pending` | mapped, all four `SkirmishResolution` facets / the `Retreat` fields — see below |
 * | `battleWideDetector` / `triggeredSplash` / `pendingAdaptiveDraw` | mapped verbatim (splash and
 * | adaptive draw's card ids through `cardId`) — see below |
 * | `Skirmish.splashTriggeredBy` | mapped verbatim, per row |
 * | `mustPlayCardsFirstFaceUp` | verbatim (still carried via `ProjectedCombatState`'s intersection — see below) |
 * | `open` | **not projected** — `openCombat` forces `true` itself |
 *
 * Dropped, because nothing renders it: `order` (every battle command carries it, and every matcher
 * reads it off `topFrame(wireView)` — it must NOT ride on `CombatState`, whose types are
 * re-exported into `hud/**`, which may never name a `sc-console/core` type). `battleWideBonus`
 * stays dropped too — the wire types its value `unknown` (doc 01 §C row 12) and nothing here has a
 * narrower shape to give it; adding it later is additive.
 *
 * > **CORRECTION (iteration 10, milestone S.1).** The four fields above — `pending`,
 * > `battleWideDetector`, `triggeredSplash`, `pendingAdaptiveDraw` — plus `Skirmish
 * > .splashTriggeredBy` used to be on this file's "dropped" list, "because nothing renders them."
 * > That was true through Iteration 9, whose scope stopped at arrangement (steps 4–6). Iteration
 * > 10 builds the resolution UI (steps 7–9), which is precisely what reads them — see doc
 * > `docs/agents/tasks/iteration10/01-resolution-and-pending.md` §A. `pendingDecision: boolean`
 * > (this file's own previous collapse of `frame.pending`) is **deleted**, not kept alongside the
 * > real shape — two spellings of one fact is how they drift (doc 02 §4.1's own rule for S.0).
 *
 * ## ⚠ `planetId` is a mapping, not a copy
 *
 * `BattleFrame.planet` is the **engine** id space (`bhekar_ro`); `Catalog.planetsMeta` — which
 * `CombatHeader` looks the battle's title up in — is keyed by the **ui** id space (`bhekarro`).
 * A straight copy compiles, passes every unit test that hand-authors a `CombatState`, and degrades
 * silently in the live app to the bare title `'Combat'` instead of `'Combat — Bhekar Ro Area 2'`.
 * `engineToUiPlanetId` is the one bridge; an unmapped planet falls back to the raw engine id, so an
 * genuinely-unknown planet degrades exactly as it does today.
 *
 * ## ⚠ `skirmishes` is padded, and that is why `skirmishCount` survives the delete list
 *
 * A wire `Skirmish` exists only once `PairSkirmish` has created it, so during `ESTABLISH_SKIRMISHES`
 * `frame.skirmishes` **grows from zero**. Fed through unchanged, turn 1 would have zero drop targets
 * and therefore no gesture at all. The projection pads to `skirmishCount(attacker, defender)` with
 * fully-empty rows — the presentational buckets the attacker drops onto. **A padded row's index is
 * meaningless to the server** (`PairSkirmish` names two units and no row index at all, because the
 * command *creates* the row), so no gesture may send it.
 *
 * Real rows are never truncated: if resolution destroys enough units that `skirmishCount` drops
 * below the number of rows the frame actually carries, every wire row is still emitted.
 *
 * ## ⚠⚠ The dangling-unit rule — a crash class, not a nicety
 *
 * Resolution **destroys** units, and a destroyed unit leaves `wire.state.units`. The wire `Skirmish`
 * goes on naming it: `BattleApplier.applySkirmishResolved` rebuilds the row with its `attackerUnit`,
 * `defenderUnit` and `supportingUnits` untouched and only the two `CardPlacement`s emptied. So a
 * live frame in step 7 routinely names units that no longer exist.
 *
 * `state/combatModel.ts`'s `sideOfUnit` and `supportersBySide` **throw** on an id absent from
 * `state.units`, and `combatLayoutInput` calls `supportersBySide` once per row from
 * `CombatViewport`'s `useMemo` — inside the render. One destroyed supporter therefore blanks the
 * whole viewport, and no existing unit test can see it, because every hand-authored fixture is
 * internally consistent by construction.
 *
 * **This projection never emits a dangling id.** Every unit id it emits resolves in `state.units`.
 * An id it cannot account for at all — an owner who is neither battle participant, say — still
 * becomes `null` (the field is already `string | null`, and every consumer already carries the
 * guard) or is dropped from `supportingUnits`.
 *
 * (`combatModel`'s two throwing functions gaining their own degrade is milestone **X.2**'s half of
 * the belt-and-braces pair; this is the braces, and it holds on its own.)
 *
 * > ### ⚠⚠ CORRECTION (this task — maintainer requirement): a destroyed unit is now a TOMBSTONE,
 * > ### not a `null`.
 * >
 * > A.1 wrote, in this very header: *"Deliberately NOT a synthesized tombstone unit: a tombstone
 * > would need a fabricated `unitDefId` and `race`, and would render a 3D model of a unit that is
 * > no longer on the board — a lie, where a `null` is an honest absence."*
 * >
 * > **The maintainer has now asked for exactly that model, lying down:** *"When a skirmish is
 * > resolved (and a unit should be destroyed), we want to flip the destroyed unit on the side (flip
 * > it downwards towards the camera by 90 degrees so it lays on its side)."* A wreck on the
 * > battlefield is not a lie about the board — it is the requirement. A.1's rejection is
 * > **overturned**, deliberately and on the record, rather than quietly contradicted.
 * >
 * > A.1's stated cost does **not** materialise either, and that is the part worth keeping: **nothing
 * > is fabricated.** `UnitId` is a record of `(owner, type, index)` — `combatUnitId` above encodes
 * > all three — so a destroyed unit's `unitDefId` is `id.type`, read off its own id, the *identical*
 * > expression a live unit's is (`units[uiId].unitDefId = id.type`, below). `race` is
 * > `raceOf(id.owner)`, the same `Player.faction → FACTION_RACE` lookup a live unit's goes through,
 * > and the owner is likewise carried by the id. `assist` is the same catalog read. The tombstone is
 * > byte-for-byte what the live `CombatUnit` was, plus `destroyed: true`.
 * >
 * > **The crash class is closed harder than before, not reopened.** The rule was "never emit an id
 * > `state.units` cannot resolve"; it still is. Previously the id was dropped; now `state.units`
 * > gains an entry for it. `sideOfUnit`/`supportersBySide` resolve the tombstone and return normally
 * > — they never see an unknown id either way.
 *
 * ## ⚠ How destruction is KNOWN — absent from `wire.state.units` ENTIRELY, never merely absent here
 *
 * `Applier.applyUnitDestroyed` (`rulesEngine/src/main/java/engine/reduce/applier/Applier.java:224-226`)
 * is `state.units().minus(event.unit())` — one line, `RuleId.UNIT_BG_070`, in the same
 * `Applier.applyAll` fold that runs `applySkirmishResolved`. `PlayerView` copies `state.units()`
 * **verbatim** for every viewer (`engine/view/PlayerView.java:81, 99, 131, 172, 229` — units are
 * public board state, never redacted, `:36`). So *"the frame names it and `wire.state.units` does
 * not carry it"* is sound and complete: nothing else removes a unit from that map.
 *
 * ⚠⚠ **The distinction that makes it complete: `wire.state.units` — the WHOLE board — not this
 * projection's own contested-area `units`.** A unit can leave the contested area *alive*: Step 9
 * retreat (`Event.UnitMoved`, `BattleDecider.java:2551`) and `KEY-BG-020` cloak withdrawal both move
 * a unit the frame still names to another area. Such a unit is absent from `units` here (the
 * planet/area filter excludes it) yet very much alive on the board. Tombstoning on the local filter
 * would lay a *retreated* unit on its side — a genuine lie about the board, and the exact defect
 * A.1's paragraph was afraid of. `boardUnitIds` below is therefore built from the unfiltered
 * `wire.state.units`, and a unit found there is dropped exactly as it was before rather than
 * tombstoned.
 *
 * **Why not the event stream.** `RedactedEvent.UnitDestroyed(player, unit)`
 * (`engine/view/RedactedEvent.java:196`, unredacted for every viewer — `EventRedactor.java:63`) does
 * state destruction, but reaching it means windowing `consoleStore.eventTail` to the open battle the
 * way the card-reveal derivation in `src/live/` has to, and that tail is **capped**
 * (`consoleStore.ts`'s `EVENT_TAIL_CAP`) — a long battle silently loses its own destructions and the
 * wrecks vanish. (That derivation is also, by its own guard test, forbidden to any projection: this
 * file may not import it, which settles the question independently of the cap.)
 * `SkirmishCardsRevealed` is not an alternative at all: its `SideResult` is
 * `(standard, reinforcement, reinforcementEligible, majorUsed, finalAttack, finalHealth)`
 * (`engine/event/Event.java:1725-1727`) — six components, **not one of which names a unit or states
 * a destruction**. The `PlayerView` derivation needs no window, no cap and no fold; it is a set
 * difference over the snapshot this function already holds. Simpler and sound wins.
 *
 * ## ⚠⚠ Splash: the frame does not name every unit that dies
 *
 * **Reported from real use:** *"in combat ui, when splash damage is resolved, the unit does not flip
 * on its side (destroyed)."* The section above derives destruction from *"the frame names it and
 * `wire.state.units` does not carry it"*, and calls that rule **"sound and complete"**. The first
 * half is sound. **The second half — completeness — was wrong, and it was wrong about which units
 * the frame names, not about how destruction is known.**
 *
 * The only unit ids a `BattleFrame` carries are its skirmish rows' `attackerUnit`, `defenderUnit`
 * and `supportingUnits`. Splash does not draw from those:
 * `BattleQuery.splashCasualtyCandidates` (`engine/query/BattleQuery.java:329-346`) iterates
 * `unitsInContestedArea(state, affectedPlayer(frame, entry), frame.planet(), frame.areaIndex())` —
 * **the whole contested area**, filtered only by the ability's own `SplashRestriction` and
 * `eligibleTargets`. A unit standing unassigned (no skirmish row pairs it, none supports through
 * it) is a legal splash casualty, and when `Command.ChooseSplashCasualty` names it the unit leaves
 * `wire.state.units` while **no skirmish row has ever mentioned it**. The tombstone loop that walks
 * `frame.skirmishes` cannot see it, so it was not laid on its side — it silently disappeared.
 * `TriggeredSplash` is no help either: its two wire variants are `(side, card)` and `(side)`, and
 * the entry is *consumed* once resolved, so a resolved splash leaves no trace in the frame at all.
 *
 * **The fix keeps the rule and widens the candidate set**, because the rule was never the problem:
 * a wreck is *seen in this battle's contested area before* **and** *absent from the whole board
 * now*. The first half is what the frame could not supply, so it comes from the previous
 * projection's own `units` map, handed back by the caller as a {@link BattleUnitCarryOver} — see
 * that type for why it is keyed, and `liveReact.ts`'s `useCombatLifecycle` for who holds it. This
 * function stays **pure**: same arguments in, same projection out, memory owned by the caller.
 *
 * Three properties worth stating, since each is a way this could have been got wrong:
 *
 *  - **It subsumes the skirmish-named loop rather than competing with it.** A unit named by a row
 *    was also standing in the area on some earlier frame, so the carry-over would tombstone it too.
 *    The original loop is kept anyway: it needs no history, so it still works on the very first
 *    frame this client ever sees of a battle already in progress (a spectator joining mid-battle,
 *    a reload) — precisely where a carry-over has nothing to offer.
 *  - **A retreat is still not a death.** The whole-board `boardUnitIds` test is applied unchanged;
 *    a unit that left the area alive is found there and is not tombstoned, exactly as before.
 *  - **A wreck is sticky for the battle.** A carried-over tombstone is re-emitted verbatim on every
 *    later frame, so it does not blink out when the row that named it changes.
 *
 * ## ⚠⚠ The LAST skirmish's casualties — a third place the rule has to be applied
 *
 * Reported after the splash fix landed: *"on the last skirmish that's resolved, no destroyed unit
 * flips on the side."* Every earlier skirmish was right; the last one could not be, and the reason
 * is structural rather than a missed case.
 *
 * **This function only ever runs on a FRAME.** When the final skirmish resolves, the destruction and
 * the battle's conclusion land in the same reduce, so the `BattleFrame` carrying the
 * post-destruction board never exists. `useCombatLifecycle` sees no frame, latches the store at its
 * last reseed — deliberately, so the final position stays on screen — and that reseed was taken
 * while the casualties were still standing.
 *
 * So the rule gets one more application at the moment of conclusion, with no frame in it:
 * {@link withConcludedTombstones}, called from the latch. Both halves survive intact — *seen in this
 * battle before* is the latched `CombatState.units`, *absent from the whole board now* is
 * `wire.state.units` — because the frame was never part of that test. Three entry points now, one
 * rule: the skirmish-named loop (works with no history), the carry-over (splash, unnamed casualties),
 * and the conclusion (the last exchange, no frame at all).
 *
 * ## ⚠ `resolvedRows` is derived, and it is step-gated
 *
 * `BattleQuery.isSkirmishResolved` is fully client-derivable — resolution *removes* the standard
 * cards rather than revealing them — so this field is computed here rather than deleted, which
 * leaves every consumer byte-identical. Two client-side corrections the engine's own copy does not
 * need are folded in; see `projectResolvedRows` below for the step gate, the spectator rule and the
 * `standardFromDeck` hole.
 */
import { FACTION_RACE, mapGet, topFrame, unitArea } from 'sc-console/core'
import type {
  AdaptiveStrategyDraw as WireAdaptiveStrategyDraw,
  BattleFrame as WireBattleFrame,
  CardPlacement as WireCardPlacement,
  PendingBattleDecision as WirePendingBattleDecision,
  Player as WirePlayer,
  PlayerView as WirePlayerView,
  Skirmish as WireSkirmish,
  TriggeredSplash as WireTriggeredSplash,
  UnitId,
} from 'sc-console/core'
// `planetId` (the branded-id constructor) is deliberately NOT imported: `CombatState.planetId` is a
// bare `string` by design, so `hud/**` never has to name an `engine/types` brand for it. The ui/
// engine spelling bridge is `engineToUiPlanetId` below, and it is the whole of the mapping.
import { cardId, unitDefId } from '../../engine/types'
import type { CardId, Catalog, Race } from '../../engine/types'
import type {
  CombatAdaptiveDraw,
  CombatBattleSide,
  CombatCardPlacement,
  CombatPendingDecision,
  CombatSide,
  CombatSkirmish,
  CombatState,
  CombatTriggeredSplash,
  CombatUnit,
  ModuleRef,
} from '../../state/combatTypes'
import { skirmishCount } from '../../state/combatModel'
import { engineToUiPlanetId } from './planetIdMap'
import { wireRaceToUiRace } from './projectCatalog'

/**
 * The reverse lookups the command bridge needs, per hookup guide §2.2 (*"if your new element needs
 * a reverse lookup that doesn't exist yet, add a field to this index rather than re-deriving the
 * mapping ad hoc elsewhere"*). Merged into `ProjectionIndex` as one optional field, `battle`.
 */
export interface BattleProjectionIndex {
  /** `CombatUnit.id` (an opaque string) → the wire `UnitId` record every battle command names. */
  unitIdByCombatUnitId: ReadonlyMap<string, UnitId>
}

/**
 * `CombatState` minus `open`, plus the one field iteration 9's X.1 still owns.
 *
 * > **CORRECTION (A.1) to doc 01 §A.2, superseded in part by iteration 10 S.1.** The original A.1
 * > correction carried BOTH `pendingDecision` (a boolean collapse of `frame.pending`) and
 * > `mustPlayCardsFirstFaceUp` in this intersection, because neither was on `CombatState` yet.
 * > **S.1 (this task) moved `pending` itself — the real four-facet shape, not the boolean — onto
 * > `CombatState`** (`src/state/combatTypes.ts`'s own header CORRECTION explains why S.1 rather than
 * > a separate S.0 did this). `pendingDecision` is gone; nothing replaces it in this type, because
 * > the replacement — `CombatPendingDecision | null` — now lives on `CombatState.pending` and reads
 * > through the `Omit<CombatState, 'open'>` arm below like every other mirrored field.
 * >
 * > `mustPlayCardsFirstFaceUp` is a DIFFERENT field (the M11.1 Event-card reconnaissance
 * > constraint, unrelated to `pending`) and stays in the intersection: it is still iteration 9's
 * > X.1 to land on `CombatState`, and S.1's owned-files list is "pending-related types only," which
 * > this is not. **When X.1 adds it to `CombatState`, delete the intersection arm and this type
 * > entirely**; every call site already reads `ProjectedCombatState` structurally as `CombatState`
 * > minus `open`, so the collapse is a pure type-level no-op.
 */
export type ProjectedCombatState = Omit<CombatState, 'open'> & {
  /** `frame.mustPlayCardsFirstFaceUp` — the M11.1 Event-card constraint that reverses step 6's
   *  placement order. Replaces the hard-coded `COMBAT_STEP6_FIRST_PLACER` seam. */
  mustPlayCardsFirstFaceUp: CombatBattleSide | null
}

export interface BattleProjection {
  /** The `CombatState` minus `open` — `openCombat` forces `open: true` itself. */
  state: ProjectedCombatState
  /** Reverse lookups the command bridge needs. Merged into `ProjectionIndex` as `battle`. */
  index: BattleProjectionIndex
  /** Identity of the battle this projection is OF — see {@link BattleUnitCarryOver}. Opaque; the
   *  only thing anyone may do with it is hand it back on the next call. */
  battleKey: string
}

/**
 * The previous frame's `units` map, handed back so a unit that dies **without any skirmish naming
 * it** still becomes a wreck — see this file's header, "⚠⚠ Splash: the frame does not name every
 * unit that dies".
 *
 * `battleKey` is what makes it safe. Two battles can occupy the same planet and area in different
 * rounds, and `combatStore` LATCHES its last state rather than clearing it when a battle concludes
 * (`liveReact.ts`'s `useCombatLifecycle`: *"`close()` is never called from here any more"*), so
 * "the units I saw last time" is not on its own a statement about THIS battle. A carry-over whose
 * key does not match is ignored outright, which is the same answer as having none.
 */
export interface BattleUnitCarryOver {
  /** The {@link BattleProjection.battleKey} the `units` below came from. */
  battleKey: string
  /** The previous projection's `state.units`, verbatim. */
  units: Readonly<Record<string, CombatUnit>>
}

/**
 * The opaque `CombatUnit.id` for a wire `UnitId`.
 *
 * Format `bu-${owner}|${type}|${index}` — `bu` for "battle unit". Two rules, both from the hookup
 * guide §2.3's own warning that ids aren't delimiter-safe: **the separator inside is `|`, never
 * `-`**, because a `PlayerId` may contain a dash; and **the string is never parsed back** —
 * resolution is always through `BattleProjectionIndex.unitIdByCombatUnitId`. Derived from the
 * `UnitId`'s own components rather than an array position so it is stable across reseeds, which an
 * in-flight drag over combat's ~1-RTT gestures depends on.
 */
export function combatUnitId(id: UnitId): string {
  return `bu-${id.owner}|${id.type}|${id.index}`
}

/** The top frame when it is a `BattleFrame`, else `null`. See this file's header for why `topFrame`
 *  rather than `findFrame`. */
export function battleFrameOf(wire: WirePlayerView): WireBattleFrame | null {
  const top = topFrame(wire)
  if (!top || top['@kind'] !== 'BattleFrame') return null
  return top
}

/**
 * Just the index half of the projection — the wire-`UnitId` reverse lookup, which needs no catalog.
 *
 * Exists as its own export because `projectView` populates `ProjectionIndex.battle` (the command
 * bridge reads the index off `useLiveStore`, which `projectView` seeds) while `projectBattle`
 * populates the store the viewport renders, and the two run from different call sites with
 * different arguments — `projectView` holds the *wire* `CatalogIndex`, not the projected ui
 * `Catalog`. Sharing this one derivation is what stops the two id spaces ever drifting apart.
 */
export function projectBattleIndex(wire: WirePlayerView): BattleProjectionIndex | null {
  const frame = battleFrameOf(wire)
  if (!frame) return null
  const unitIdByCombatUnitId = new Map<string, UnitId>()
  for (const id of contestedAreaUnitIds(wire, frame)) {
    unitIdByCombatUnitId.set(combatUnitId(id), id)
  }
  return { unitIdByCombatUnitId }
}

/**
 * The whole projection. `null` when the top frame is not a `BattleFrame`.
 *
 * `catalog` is the **ui-shaped** `Catalog` (`projectCatalog`'s output), needed for exactly two
 * reads: `units[defId].assist` (which `frontLineEligibleCount`, and therefore the padded row count,
 * depends on) and nothing else. It is a parameter rather than a store read because this module is
 * pure by contract.
 */
export function projectBattle(
  wire: WirePlayerView,
  catalog: Catalog,
  carryOver?: BattleUnitCarryOver | null,
): BattleProjection | null {
  const frame = battleFrameOf(wire)
  if (!frame) return null

  // The battle's identity: the ORDER first, because planet+area alone repeat across rounds. See
  // `BattleUnitCarryOver`.
  //
  // ⚠ `OrderId` is a RECORD — `{owner, type, special, index}` (`ui-console/src/core/model/ids.ts`)
  // — not a string, so it is spelled out component by component. Interpolating it directly yields
  // `[object Object]` for every order ever issued, which is not a broken key so much as no key at
  // all: it collapses to planet+area and silently reinstates exactly the cross-battle leak this
  // field exists to prevent. Written the first time, caught by its own test the first time it ran,
  // and stated here so it is not "simplified" back.
  const o = frame.order
  const battleKey = `${o.owner}|${o.type}|${o.special}|${o.index}|${frame.planet}|${frame.areaIndex}`

  const playersById = new Map<string, WirePlayer>(wire.state.players.map((e) => [e.value.id, e.value]))
  const raceOf = (owner: string): Race => {
    const faction = playersById.get(owner)?.faction
    // Same defensive default `projectView` uses for a player the view didn't carry.
    return faction ? wireRaceToUiRace(FACTION_RACE[faction]) : 'terran'
  }

  // ── units: BattleQuery.unitsInContestedArea, both battle owners, in its own (type, index) order ──
  const units: Record<string, CombatUnit> = {}
  const unitIdByCombatUnitId = new Map<string, UnitId>()
  // Brood War heroes (`heroFrom` set) stand on their hero token in battle too (ui-browser#101).
  const heroIds = new Set<string>()
  for (const entry of wire.state.units) {
    if (entry.value.heroFrom != null) heroIds.add(combatUnitId(entry.value.id))
  }
  for (const id of contestedAreaUnitIds(wire, frame)) {
    const uiId = combatUnitId(id)
    unitIdByCombatUnitId.set(uiId, id)
    units[uiId] = {
      id: uiId,
      owner: id.owner,
      // The RAW wire def id (`terran_marine`), never the stripped model-registry id: `unitModelFor`
      // strips at lookup time, and `Catalog.units` is keyed by the raw catalog id.
      unitDefId: id.type,
      race: raceOf(id.owner),
      assist: catalog.units[unitDefId(id.type)]?.assist ?? false,
      ...(heroIds.has(uiId) ? { hero: true } : {}),
    }
  }

  // ── tombstones: units the frame still names that the engine has DESTROYED ────
  // See this file's header CORRECTION for the whole argument. `boardUnitIds` is the UNFILTERED
  // board — a unit that merely left the contested area (retreat, cloak withdrawal) is in here and
  // must NOT be tombstoned.
  const boardUnitIds = new Set<string>()
  for (const entry of wire.state.units) boardUnitIds.add(combatUnitId(entry.value.id))
  for (const sk of frame.skirmishes) {
    for (const id of [sk.attackerUnit, sk.defenderUnit, ...sk.supportingUnits]) {
      if (!id) continue
      const uiId = combatUnitId(id)
      if (Object.hasOwn(units, uiId)) continue // alive, and standing in the contested area
      if (boardUnitIds.has(uiId)) continue // alive, somewhere else — left the area, not destroyed
      // An owner who is neither battle participant cannot be laid out at all: `sideOfUnit` throws
      // on exactly that case, and `raceOf` would hand back its `'terran'` default for a player the
      // view never carried. Degrade to the old behaviour (dropped / `null`) rather than invent one.
      if (id.owner !== frame.attacker && id.owner !== frame.defender) continue
      units[uiId] = {
        id: uiId,
        // Every field below is the IDENTICAL expression the live branch above uses. Nothing about a
        // tombstone is fabricated — `UnitId` carries `(owner, type, index)`, so the model a wreck
        // renders is the model that unit rendered while it stood.
        owner: id.owner,
        unitDefId: id.type,
        race: raceOf(id.owner),
        assist: catalog.units[unitDefId(id.type)]?.assist ?? false,
        destroyed: true,
      }
      // Deliberately NOT added to `unitIdByCombatUnitId`. That index exists so a gesture can turn a
      // `CombatUnit.id` back into the wire `UnitId` a battle command names, and no command may ever
      // name a destroyed unit. Keeping it out also keeps this function's index byte-identical to
      // `projectBattleIndex`'s, which walks the contested area alone — the two must never drift.
    }
  }

  // ── tombstones, part two: units the frame never named ────────────────────────
  // See this file's header, "⚠⚠ Splash: the frame does not name every unit that dies". The loop
  // above can only ever find a casualty some skirmish row still points at; splash kills from the
  // WHOLE contested area (`BattleQuery.splashCasualtyCandidates`), so a unit that was standing
  // unassigned dies unnamed and, without this, simply vanished instead of falling over.
  //
  // The test is the same one the loop above applies, with a wider set of candidates: seen in this
  // battle's contested area before, gone from the WHOLE board now (`boardUnitIds`, not this
  // function's area-filtered `units` — a retreat or a cloak withdrawal moves a unit somewhere else
  // alive, and laying that unit on its side would be a lie). The carried-over entry is reused
  // verbatim rather than rebuilt: it already IS what this function produced for that unit while it
  // stood, so a wreck cannot drift from the unit it was.
  if (carryOver && carryOver.battleKey === battleKey) {
    for (const [uiId, prev] of Object.entries(carryOver.units)) {
      if (Object.hasOwn(units, uiId)) continue // alive, and standing in the contested area
      if (boardUnitIds.has(uiId)) continue // alive, somewhere else — left the area, not destroyed
      if (prev.owner !== frame.attacker && prev.owner !== frame.defender) continue
      units[uiId] = prev.destroyed === true ? prev : { ...prev, destroyed: true }
      // Not added to `unitIdByCombatUnitId`, for the identical reason the loop above states.
    }
  }

  // ── the side axis (README D3) ────────────────────────────────────────────────
  // Which battle side sits on the RIGHT of the screen. Identical rule to
  // `combatModel.ts`'s `viewerBattleSide(s) ?? 'ATTACKER'` — including its spectator fallback (doc
  // 06 §2: a viewer who is neither attacker nor defender sees the ATTACKER on the right) — but
  // derived locally because every one of those helpers takes a fully-built `CombatState`, which is
  // the thing this function is in the middle of building. `projectBattle.test.ts` pins the
  // agreement directly by re-asking `viewerBattleSide`/`playerIdForSide` about the projected state,
  // for viewer-as-attacker, viewer-as-defender AND spectator.
  const viewerSide: CombatBattleSide | null =
    wire.player === frame.attacker ? 'ATTACKER' : wire.player === frame.defender ? 'DEFENDER' : null
  const rightBattleSide: CombatBattleSide = viewerSide ?? 'ATTACKER'
  const playerOn = (side: CombatSide): string => {
    const wantsAttacker = side === 'viewer' ? rightBattleSide === 'ATTACKER' : rightBattleSide === 'DEFENDER'
    return wantsAttacker ? frame.attacker : frame.defender
  }

  // ── skirmishes: mapped, dangling ids dropped, then padded ────────────────────
  const resolvable = (id: UnitId): boolean => Object.hasOwn(units, combatUnitId(id))
  const skirmishes: CombatSkirmish[] = frame.skirmishes.map((sk) => projectSkirmish(sk, resolvable))
  // ⚠ `!u.destroyed`: `skirmishCount` is a count of units that can still FIGHT (`CBT-BG-050`, via
  // `frontLineEligibleCount`). Counting wrecks would pad the board with phantom rows the engine has
  // no intention of creating — the row count must shrink as units die, which is exactly what
  // `skirmishCount` dropping below `frame.skirmishes.length` (handled above: real rows are never
  // truncated) already anticipates.
  const unitsOf = (owner: string): CombatUnit[] =>
    Object.values(units).filter((u) => u.owner === owner && !u.destroyed)
  const targetRows = skirmishCount(unitsOf(frame.attacker), unitsOf(frame.defender))
  while (skirmishes.length < targetRows) skirmishes.push(emptySkirmish())

  // ── staging: BattleQuery.unassignedSupportCandidates, per SCREEN side ────────
  const assigned = new Set<string>()
  for (const sk of frame.skirmishes) {
    if (sk.attackerUnit) assigned.add(combatUnitId(sk.attackerUnit))
    if (sk.defenderUnit) assigned.add(combatUnitId(sk.defenderUnit))
    for (const id of sk.supportingUnits) assigned.add(combatUnitId(id))
  }
  // ⚠ **`!destroyed` was here and is deliberately gone** (splash fix — see this file's header).
  //
  // It used to be justified as *"provably redundant — every tombstone is created from an id
  // `assigned` already holds, since both loops read the same `frame.skirmishes`"*. That proof was
  // sound for the one tombstone loop that existed then, and the splash loop above breaks its
  // premise outright: a unit killed while standing UNASSIGNED is a tombstone whose id `assigned`
  // never held. Keeping the filter would have made the whole fix invisible — the wreck would exist
  // in `units` and be rendered by nobody, because staging is the only panel that ever shows it.
  //
  // The filter's stated PURPOSE — *"a wreck in a staging panel would be a drag source"* — is
  // preserved where it belongs, at the affordance rather than at the data: `CombatStagingArea`
  // refuses the press for a destroyed unit, the same `&& unit.destroyed !== true` conjunct
  // `CombatUnitSlots` has always carried. In live mode it is doubly refused, since
  // `combatAcceptsUnitDrag` is a presence check over the server's `legal` set and no command may
  // ever name a destroyed unit.
  const stagingFor = (owner: string): string[] =>
    Object.keys(units).filter((id) => units[id]!.owner === owner && !assigned.has(id))

  const viewerPlayerId = playerOn('viewer')
  const opponentPlayerId = playerOn('opponent')

  const state: ProjectedCombatState = {
    step: frame.step,
    // Copied verbatim, INCLUDING when it is stale. `applyBattleStepAdvanced` never clears it and no
    // `BattleSideAwaited` is emitted entering ESTABLISH_SKIRMISHES / RESOLVE_SKIRMISHES / the two
    // out-of-scope resolution steps, so this field names the wrong side in four of the nine steps.
    // `combatModel.actingBattleSide` is the ONLY legitimate reader; it hard-codes the right answer
    // for exactly those steps. Do not "fix" it here — a projection that second-guessed the wire
    // would hide the staleness from the one function that already handles it.
    awaiting: frame.awaiting,
    planetId: engineToUiPlanetId(frame.planet) ?? frame.planet,
    // 0-based on both sides; `CombatHeader` adds 1 at the render site, where the printed-board
    // convention is written down.
    areaIndex: frame.areaIndex,
    attacker: frame.attacker,
    defender: frame.defender,
    skirmishes,
    viewer: wire.player,
    units,
    staging: { viewer: stagingFor(viewerPlayerId), opponent: stagingFor(opponentPlayerId) },
    hands: {
      viewer: (playersById.get(wire.player)?.hand ?? []).map((c) => cardId(c)),
      // `handSizes` OMITS the viewer's own entry, which is harmless here (we only ever want the
      // opponent's) but must not be reused for the viewer. A spectator gets the defender's count,
      // matching `playerOn('opponent')`.
      opponentCount: mapGet(wire.handSizes, opponentPlayerId) ?? 0,
      // `hands.opponent` is deliberately NOT projected: a real server never sends the opponent's
      // card identities, only the count. The prototype's hot-seat-only field dies with X.1.
    },
    modules: {
      viewer: projectModules(playersById.get(viewerPlayerId), raceOf(viewerPlayerId)),
      opponent: projectModules(playersById.get(opponentPlayerId), raceOf(opponentPlayerId)),
    },
    resolvedRows: projectResolvedRows(frame, viewerSide),
    pending: projectPending(frame.pending),
    battleWideDetector: frame.battleWideDetector,
    triggeredSplash: frame.triggeredSplash.map(projectTriggeredSplash),
    pendingAdaptiveDraw: frame.pendingAdaptiveDraw ? projectAdaptiveDraw(frame.pendingAdaptiveDraw) : null,
    mustPlayCardsFirstFaceUp: frame.mustPlayCardsFirstFaceUp,
  }

  return { state, index: { unitIdByCombatUnitId }, battleKey }
}

/**
 * The tombstone rule applied ONE LAST TIME, at the moment a battle leaves the stack.
 *
 * ## The defect this closes
 *
 * Maintainer, from live play: *"on the last skirmish that's resolved, no destroyed unit flips on the
 * side."* Every earlier skirmish's casualties become wrecks correctly, and the reason the last one
 * cannot is structural rather than a missed case:
 *
 * `projectBattle` only ever runs on a frame, and a wreck is only ever produced by comparing that
 * frame's board against what was there before. When the final skirmish resolves, the destruction and
 * the battle's CONCLUSION land in the same reduce — so the `BattleFrame` carrying the
 * post-destruction board never exists. `useCombatLifecycle` sees no frame, latches the store at its
 * last reseed (deliberately, so the final position stays on screen), and that last reseed is the one
 * taken BEFORE the units died. The viewport ends showing them standing.
 *
 * ## Why this is the same rule, not a new one
 *
 * *Seen in this battle's contested area before* **and** *absent from the whole board now*. Both
 * halves are still here: the first is `units` — the latched `CombatState.units`, i.e. exactly who
 * this battle was showing — and the second is `wire.state.units`, the whole board at the moment the
 * battle ended. What is missing at that moment is only the FRAME, and the frame contributes nothing
 * to this test. So the conclusion is one more application of the rule rather than a special case
 * with its own semantics.
 *
 * A retreat is still not a death, for the same reason as everywhere else: a unit that left the area
 * alive is in `wire.state.units` and is not tombstoned.
 *
 * Returns the SAME object when nothing changed, so the caller can skip a store write and avoid a
 * pointless re-render of the whole viewport at the exact moment it is meant to be settling.
 */
export function withConcludedTombstones(
  units: Readonly<Record<string, CombatUnit>>,
  wire: WirePlayerView,
): Record<string, CombatUnit> {
  const boardUnitIds = new Set<string>()
  for (const entry of wire.state?.units ?? []) boardUnitIds.add(combatUnitId(entry.value.id))

  let changed = false
  const next: Record<string, CombatUnit> = {}
  for (const [uiId, unit] of Object.entries(units)) {
    if (unit.destroyed === true || boardUnitIds.has(uiId)) {
      next[uiId] = unit
      continue
    }
    next[uiId] = { ...unit, destroyed: true }
    changed = true
  }
  return changed ? next : (units as Record<string, CombatUnit>)
}

// =================================================================================================
// Internals
// =================================================================================================

/**
 * `BattleQuery.unitsInContestedArea` for BOTH battle owners at once, in the engine's own
 * deterministic `(type, index)` order — a structural filter over data the view already carries
 * (owner is attacker-or-defender, planet and area are the frame's), not a rule.
 *
 * A unit belonging to a third player standing in the same area is not in the battle and is
 * excluded, exactly as the engine's per-controller call would.
 *
 * ⚠ **Owner is read straight off `unit.id.owner`, NOT through `projectView.ts`'s transitional
 * `unitOwner` helper** — deliberately, and measured rather than assumed. That helper exists to
 * tolerate the pre-`aaee8ec` wire shape (`Unit.controller`, a `UnitId` with no owner) and its own
 * header names the two conditions under which it should be deleted: the `ui-console` mirror
 * carrying `UnitId.owner` (it does — `model/ids.ts:13-17`) and the server re-pinning past
 * `aaee8ec` (it has — `server/.engine-ref` is `7794f23`, a descendant). Both hold. It is also
 * structurally unavoidable here: `combatUnitId` encodes the owner as part of the id, and every
 * battle command names a `UnitId` record that must carry one, so an ownerless `UnitId` would break
 * the index and the command bridge long before it broke this filter. Importing the helper is not an
 * option either — `projectView.ts` imports THIS module for `projectBattleIndex`, so the edge would
 * be a cycle.
 */
function contestedAreaUnitIds(wire: WirePlayerView, frame: WireBattleFrame): UnitId[] {
  const ids: UnitId[] = []
  for (const entry of wire.state.units) {
    const unit = entry.value
    // Brood War (Decision D11): a unit held off-board on a Leadership card has no area at all,
    // so `unitArea` returns undefined and it is correctly not in the contested area.
    const area = unitArea(unit)
    if (area?.planet !== frame.planet || area.areaIndex !== frame.areaIndex) continue
    const owner = unit.id.owner
    if (owner !== frame.attacker && owner !== frame.defender) continue
    ids.push(unit.id)
  }
  return ids.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : a.index - b.index))
}

/**
 * One wire `Skirmish` → one viewport row. `resolvable` is the dangling-id filter, asked of the
 * `units` map **after** tombstones have been added to it — so a DESTROYED unit resolves and its id
 * survives into the row (that is what puts a wreck on the battlefield). What still does not survive
 * is an id nothing can account for: a unit that left the area alive, or an owner who is neither
 * battle participant. See this file's header CORRECTION for the whole rule.
 */
function projectSkirmish(sk: WireSkirmish, resolvable: (id: UnitId) => boolean): CombatSkirmish {
  return {
    attackerUnit: sk.attackerUnit && resolvable(sk.attackerUnit) ? combatUnitId(sk.attackerUnit) : null,
    defenderUnit: sk.defenderUnit && resolvable(sk.defenderUnit) ? combatUnitId(sk.defenderUnit) : null,
    // Kept as ONE FLAT LIST holding both sides' supporters, exactly as the engine has it —
    // `combatModel.supportersBySide` splits it at read time by comparing owners. Splitting it here
    // would break the "part two is a projection swap" property the whole store shape rests on.
    supportingUnits: sk.supportingUnits.filter(resolvable).map(combatUnitId),
    attackerCards: projectCardPlacement(sk.attackerCards),
    defenderCards: projectCardPlacement(sk.defenderCards),
    // Verbatim — a list of sides, never a unit id, so there is nothing here for the dangling-id
    // rule to guard against.
    splashTriggeredBy: sk.splashTriggeredBy,
  }
}

/**
 * One wire `CardPlacement` → one viewport placement. A field-for-field copy now that `faceUp` is on
 * the sibling's type (it was always on the wire — the engine record has four components and the
 * server's reflective encoder emits all of them; only `ui-console`'s TypeScript mirror had three).
 *
 * ⚠ `faceUp` does **not** mean "the opponent can see this". It records that this side's placement
 * was *forced face-up at placement time* by Advanced Reconnaissance or Parasite, and is carried
 * through redaction untouched. Resolution reveals cards by a different mechanism entirely
 * (`PlayerView.withoutHiddenBattleCards` simply stops redacting the resolving skirmish) and never
 * sets this flag. `combatCardFace.ts` owns that distinction.
 */
function projectCardPlacement(placement: WireCardPlacement): CombatCardPlacement {
  return {
    standard: toUiCardId(placement.standard),
    reinforcement: toUiCardId(placement.reinforcement),
    standardFromDeck: placement.standardFromDeck,
    faceUp: placement.faceUp,
  }
}

function toUiCardId(id: number | null): CardId | null {
  return id === null ? null : cardId(id)
}

/** A padded row (doc 01 §A.4): a presentational bucket with nothing in it. Freshly allocated per
 *  row rather than shared, so no two rows can ever alias one placement object. */
function emptySkirmish(): CombatSkirmish {
  return {
    attackerUnit: null,
    defenderUnit: null,
    supportingUnits: [],
    attackerCards: emptyPlacement(),
    defenderCards: emptyPlacement(),
    splashTriggeredBy: [],
  }
}

function emptyPlacement(): CombatCardPlacement {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

// -------------------------------------------------------------------------------------------------
// Pending, splash and adaptive draw (iteration 10, milestone S.1)
// -------------------------------------------------------------------------------------------------

/**
 * `frame.pending` → `CombatPendingDecision | null`. A structural field-for-field copy — no facet is
 * dropped, narrowed, or treated as an alternative to another (see `CombatPendingDecision`'s own
 * header: `SkirmishResolution` is four CONCURRENT facets, verified against
 * `PendingBattleDecision.java:14-22`/`:49-54`).
 *
 * `awaitingCloakWithdrawal` is the one facet that needs a real conversion: the wire carries it as
 * `MapEntry<BattleSide, UnitId>[]`, which this collapses to a `Partial<Record<CombatBattleSide,
 * string>>` (`BattleSide` has exactly two members) with the `UnitId` turned into this projection's
 * own `CombatUnit['id']` via `combatUnitId` — the same id every other unit reference in this file
 * uses, so a chooser can look the named unit up in `CombatState.units` the normal way. `combatUnitId`
 * is pure string formatting (no lookup), so — unlike `attackerUnit`/`supportingUnits` — there is no
 * dangling-id case to guard here: the format never throws, whether or not the unit is still alive.
 *
 * `awaitingEndOfDestroyChoice` is DERIVED from the wire's `awaitingAbilityChoice` slot (engine
 * `315ff9c`) rather than copied from a field of its own, but its side is still copied verbatim —
 * see the type's own header for why this projection does NOT flip it to the actor's side.
 */
function projectPending(pending: WirePendingBattleDecision | null): CombatPendingDecision | null {
  if (pending === null) return null
  if (pending['@kind'] === 'Retreat') {
    return { '@kind': 'Retreat', side: pending.side, requiredCount: pending.requiredCount }
  }
  const awaitingCloakWithdrawal: Partial<Record<CombatBattleSide, string>> = {}
  for (const { key, value } of pending.awaitingCloakWithdrawal) {
    awaitingCloakWithdrawal[key] = combatUnitId(value)
  }
  return {
    '@kind': 'SkirmishResolution',
    skirmishIndex: pending.skirmishIndex,
    awaitingCancelReplacement: pending.awaitingCancelReplacement,
    awaitingTargetChoice: pending.awaitingTargetChoice,
    awaitingCloakWithdrawal,
    // Engine `315ff9c` replaced the single `awaitingEndOfDestroyChoice` field with one
    // `AbilityPause` slot tagged by keyword. `FORCED_DESTROY` is exactly what the old field meant
    // (the end-of-Destroy-Units forced casualty), so the derived field keeps its precise old
    // meaning — including its side being the ability OWNER's — and every existing reader is
    // unaffected. The raw pause is carried alongside so the other three kinds are not silently
    // dropped on the floor.
    awaitingEndOfDestroyChoice:
      pending.awaitingAbilityChoice?.kind === 'FORCED_DESTROY' ? pending.awaitingAbilityChoice.side : null,
    awaitingAbilityChoice: pending.awaitingAbilityChoice,
    awaitingRechargeChoice: pending.awaitingRechargeChoice,
  }
}

/** One `frame.triggeredSplash` entry → one `CombatTriggeredSplash`. `card` goes through `cardId`
 *  the same way every other wire card number does in this file. */
function projectTriggeredSplash(entry: WireTriggeredSplash): CombatTriggeredSplash {
  if (entry['@kind'] === 'CardTriggered') {
    return { '@kind': 'CardTriggered', side: entry.side, card: cardId(entry.card) }
  }
  return { '@kind': 'ExtraCasualty', side: entry.side }
}

/** `frame.pendingAdaptiveDraw` (non-null half) → `CombatAdaptiveDraw`. Verbatim, including the
 *  candidate ids — see the type's own header for why they are not redacted upstream and this
 *  projection does not invent redaction that does not exist on the wire. */
function projectAdaptiveDraw(draw: WireAdaptiveStrategyDraw): CombatAdaptiveDraw {
  return {
    side: draw.side,
    skirmishIndex: draw.skirmishIndex,
    candidateA: cardId(draw.candidateA),
    candidateB: cardId(draw.candidateB),
  }
}

/** The module tracks in a fixed display order, so the strip's contents are stable across
 *  reseeds regardless of the wire's own `moduleCounts` entry order. Mirrors `projectView.ts`'s
 *  `MODULE_TYPES`. */
const MODULE_TYPES = [
  'SUPPLY',
  'RESEARCH_AND_DEVELOPMENT',
  'AIR_SUPPORT',
  'DEFENSIVE',
  'ASSIST',
  'OFFENSIVE',
] as const

/**
 * `Player.moduleCounts` expanded to one `ModuleRef` per counted module — the `(race, type)` pair
 * `moduleMarkerFile()` keys on, never a resolved file path.
 *
 * > **Hypothesis, flagged rather than hidden (doc 01 §A.8).** `moduleCounts` is a *player-global*
 * > count; there is no per-battle module concept anywhere in `BattleFrame` (`Module` does not
 * > appear in `BattleDecider` at all — module effects live in Mobilize). So this projects "modules
 * > this player owns", and the strip must be labelled honestly as such rather than "active in this
 * > battle". If the maintainer wants battle-relevance that is an upstream question, not a client
 * > derivation.
 */
function projectModules(player: WirePlayer | undefined, race: Race): ModuleRef[] {
  const refs: ModuleRef[] = []
  for (const type of MODULE_TYPES) {
    const count = mapGet(player?.moduleCounts, type) ?? 0
    for (let i = 0; i < count; i++) refs.push({ race, type })
  }
  return refs
}

/** The steps in which an empty `standard` slot means *resolved* — see `projectResolvedRows`. */
const RESOLUTION_STEPS: readonly string[] = ['RESOLVE_SKIRMISHES', 'RESOLVE_SPLASH_DAMAGE', 'RESOLVE_RETREATS']

/**
 * A port of `BattleQuery.isSkirmishResolved` (`BattleQuery.java`), with the three corrections a
 * *redacted client* copy needs that the engine's own — which reads unredacted state — does not.
 *
 * ```java
 * public static boolean isSkirmishResolved(Frame.BattleFrame frame, int skirmishIndex) {
 *     if (frame.resolvingSkirmish().isPresent()
 *             && frame.resolvingSkirmish().get().skirmishIndex() == skirmishIndex) {
 *         return false;
 *     }
 *     Skirmish skirmish = frame.skirmishes().get(skirmishIndex);
 *     return skirmish.attackerCards().standard().isEmpty() && skirmish.defenderCards().standard().isEmpty();
 * }
 * ```
 *
 * `frame.resolvingSkirmish()` is `pending` narrowed to its `SkirmishResolution` variant
 * (`Frame.java:461-464`), which the wire carries as `pending['@kind'] === 'SkirmishResolution'`.
 *
 * > ### ⚠ CORRECTION (A.1) to doc 01 §A.5 — the derivation MUST be step-gated.
 * >
 * > §A.5 gives the predicate as "both sides' `standard` cards are empty" with no step condition.
 * > Applied to a real frame that is **catastrophically wrong before step 7**: cards are placed in
 * > `PLACE_COMBAT_CARDS`, so at `ESTABLISH_SKIRMISHES` and `ASSIGN_SUPPORT` *every* row has two
 * > empty standard slots and an ungated port would report every row resolved — dimming the whole
 * > board and (once B.6 lands) removing every card slot, at the exact step the player is meant to
 * > be arranging it.
 * >
 * > The engine gets away with the ungated form because its only callers are step-7 code, and
 * > `BattleQuery`'s own Javadoc says so in as many words: *"Every skirmish still open in Step 7 is
 * > guaranteed to hold a standard card on both sides when it first opens (`BattleStep
 * > .PLACE_COMBAT_CARDS` never closes into Step 7 otherwise, `CBT-BG-120`), so an empty standard
 * > slot unambiguously means 'already resolved'."* That guarantee **is** the step gate; a client
 * > porting the body without it ports half the function. `RESOLVE_SPLASH_DAMAGE` and
 * > `RESOLVE_RETREATS` are included because every skirmish is genuinely resolved by then.
 *
 * The two corrections doc 01 §A.5 *did* anticipate:
 *
 *  - **A spectator gets `[]`.** Derivability depends on the viewer being a participant: the
 *    viewer's own `standard` is never redacted, so "my own standard is empty in step 7" is
 *    unambiguous — but a spectator sees *both* sides redacted and genuinely cannot tell. Stated,
 *    not silently wrong. A spectator's click targets are inert anyway (no `legal`).
 *  - **`standardFromDeck` excludes a row.** Own-side `standardFromDeck === true` with
 *    `standard === null` is *"I played a card off my deck and have not been shown it"*, not
 *    resolved. `applySkirmishResolved` installs `CardPlacement.empty()`, which clears the flag, so
 *    this never excludes a genuinely resolved row; and excluding leaves the row clickable, which is
 *    the conservative direction (a rejected `ResolveSkirmish` produces an honest toast).
 */
function projectResolvedRows(frame: WireBattleFrame, viewerSide: CombatBattleSide | null): number[] {
  if (viewerSide === null) return [] // spectator — both sides redacted, cannot tell
  if (!RESOLUTION_STEPS.includes(frame.step)) return []
  const pending = frame.pending
  const resolvingIndex =
    pending !== null && pending['@kind'] === 'SkirmishResolution' ? pending.skirmishIndex : null

  const rows: number[] = []
  frame.skirmishes.forEach((sk, i) => {
    if (i === resolvingIndex) return // the genuine stored cursor wins over the derived proxy
    const own = viewerSide === 'ATTACKER' ? sk.attackerCards : sk.defenderCards
    if (own.standard !== null || own.standardFromDeck) return
    if (sk.attackerCards.standard !== null || sk.defenderCards.standard !== null) return
    rows.push(i)
  })
  return rows
}
