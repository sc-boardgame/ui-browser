/**
 * Project the wire `PlayerView`'s top `BattleFrame` into the combat viewport's `CombatState`,
 * milestone **A.1**, doc `docs/agents/tasks/iteration9/01-projection-and-commands.md` §A.
 *
 * Same input ⇒ same output: unit ids are derived from the wire `UnitId`'s own components (never
 * an array position) and every list is emitted in a deterministic order, so React keys and
 * in-flight drags stay coherent across re-seeds.
 */
import { FACTION_RACE, mapGet, topFrame, unitArea } from 'sc-console/core'
import type {
  CatalogIndex,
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
import { battleEffects } from './battleEffects'
import { engineToUiPlanetId } from './planetIdMap'
import { wireRaceToUiRace } from './projectCatalog'

/**
 * The reverse lookups the command bridge needs, per hookup guide §2.2 (*"if your new element
 * needs a reverse lookup that doesn't exist yet, add a field to this index rather than
 * re-deriving the mapping ad hoc elsewhere"*). Merged into `ProjectionIndex` as one optional
 * field, `battle`.
 */
export interface BattleProjectionIndex {
  /** `CombatUnit.id` (an opaque string) → the wire `UnitId` record every battle command names. */
  unitIdByCombatUnitId: ReadonlyMap<string, UnitId>
}

/** `CombatState` minus `open`, plus the one field iteration 9's X.1 still owns. */
export type ProjectedCombatState = Omit<CombatState, 'open'> & {
  /**
   * `frame.mustPlayCardsFirstFaceUp` — the M11.1 Event-card constraint that reverses step 6's
   * placement order. Replaces the hard-coded `COMBAT_STEP6_FIRST_PLACER` seam.
   */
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
 * The previous frame's `units` map, handed back so a unit that dies **without any skirmish
 * naming it** still becomes a wreck — see this file's header, "⚠⚠ Splash: the frame does not
 * name every unit that dies".
 */
export interface BattleUnitCarryOver {
  /** The {@link BattleProjection.battleKey} the `units` below came from. */
  battleKey: string
  /** The previous projection's `state.units`, verbatim. */
  units: Readonly<Record<string, CombatUnit>>
}

/** The opaque `CombatUnit.id` for a wire `UnitId`. */
export function combatUnitId(id: UnitId): string {
  return `bu-${id.owner}|${id.type}|${id.index}`
}

/** The top frame when it is a `BattleFrame`, else `null`. */
export function battleFrameOf(wire: WirePlayerView): WireBattleFrame | null {
  const top = topFrame(wire)
  if (!top || top['@kind'] !== 'BattleFrame') return null
  return top
}

/**
 * Just the index half of the projection — the wire-`UnitId` reverse lookup, which needs no
 * catalog.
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
 * It is a parameter rather than a store read because this module is pure by contract.
 */
export function projectBattle(
  wire: WirePlayerView,
  catalog: Catalog,
  carryOver?: BattleUnitCarryOver | null,
  /** The engine's own catalog, for what the cards in play do. Without it no effects are listed. */
  wireCatalog?: CatalogIndex,
): BattleProjection | null {
  const frame = battleFrameOf(wire)
  if (!frame) return null

  // The battle's identity: the ORDER first, because planet+area alone repeat across rounds. See
  // `BattleUnitCarryOver`.
  //
  // ⚠ `OrderId` is a RECORD — `{owner, type, special, index}`
  // (`ui-console/src/core/model/ids.ts`) — not a string, so it is spelled out component by
  // component.
  const o = frame.order
  const battleKey = `${o.owner}|${o.type}|${o.special}|${o.index}|${frame.planet}|${frame.areaIndex}`

  const playersById = new Map<string, WirePlayer>(
    wire.state.players.map((e) => [e.value.id, e.value]),
  )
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
  const stolenBy = new Map<string, string>()
  for (const entry of wire.state.units) {
    if (entry.value.heroFrom != null) heroIds.add(combatUnitId(entry.value.id))
    if (entry.value.mindControlledBy != null)
      stolenBy.set(combatUnitId(entry.value.id), entry.value.mindControlledBy)
  }
  for (const id of contestedAreaUnitIds(wire, frame)) {
    const uiId = combatUnitId(id)
    unitIdByCombatUnitId.set(uiId, id)
    units[uiId] = {
      id: uiId,
      // Who commands it: a mind-controlled unit fights for its controller (KEY-BW-260).
      owner: stolenBy.get(uiId) ?? id.owner,
      // The RAW wire def id (`terran_marine`), never the stripped model-registry id: `unitModelFor`
      // strips at lookup time, and `Catalog.units` is keyed by the raw catalog id.
      unitDefId: id.type,
      race: raceOf(id.owner),
      assist: catalog.units[unitDefId(id.type)]?.assist ?? false,
      ...(heroIds.has(uiId) ? { hero: true } : {}),
      ...(stolenBy.has(uiId) ? { stolenFrom: id.owner } : {}),
    }
  }

  // ── tombstones: units the frame still names that the engine has DESTROYED ──
  // `boardUnitIds` is the UNFILTERED board — a unit that merely left the contested area
  // (retreat, cloak withdrawal) is in here and must NOT be tombstoned.
  const boardUnitIds = new Set<string>()
  for (const entry of wire.state.units) boardUnitIds.add(combatUnitId(entry.value.id))
  // Older servers give no reasons.
  const losses = new Map((frame.losses ?? []).map((e) => [combatUnitId(e.key), e.value]))
  const lossOf = (uiId: string) => {
    const loss = losses.get(uiId)
    return loss ? { loss } : {}
  }
  const before = carryOver?.battleKey === battleKey ? carryOver.units : {}
  for (const sk of frame.skirmishes) {
    for (const id of [sk.attackerUnit, sk.defenderUnit, ...sk.supportingUnits]) {
      if (!id) continue
      const uiId = combatUnitId(id)
      if (Object.hasOwn(units, uiId)) continue // alive, and standing in the contested area
      if (boardUnitIds.has(uiId)) continue // alive, somewhere else — left the area, not destroyed
      // An owner who is neither battle participant cannot be laid out at all: `sideOfUnit`
      // throws on exactly that case, and `raceOf` would hand back its `'terran'` default for a
      // player the view never carried.
      // The wire no longer says that it was mind-controlled, but a front-line unit's place does, and
      // the last frame knew the others.
      const stolen = before[uiId]?.stolenFrom !== undefined
      const owner =
        id === sk.attackerUnit
          ? frame.attacker
          : id === sk.defenderUnit
            ? frame.defender
            : (before[uiId]?.owner ?? id.owner)
      if (owner !== frame.attacker && owner !== frame.defender) continue
      units[uiId] = {
        id: uiId,
        // Every field below is the IDENTICAL expression the live branch above uses. Nothing about a
        // tombstone is fabricated — `UnitId` carries `(owner, type, index)`, so the model a wreck
        // renders is the model that unit rendered while it stood.
        owner,
        unitDefId: id.type,
        race: raceOf(id.owner),
        assist: catalog.units[unitDefId(id.type)]?.assist ?? false,
        ...(stolen || owner !== id.owner ? { stolenFrom: id.owner } : {}),
        destroyed: true,
        ...lossOf(uiId),
      }
      // Deliberately NOT added to `unitIdByCombatUnitId`. That index exists so a gesture can
      // turn a `CombatUnit.id` back into the wire `UnitId` a battle command names, and no
      // command may ever name a destroyed unit.
    }
  }

  // ── tombstones, part two: units the frame never named ──
  // The loop above can only ever find a casualty some skirmish row still points at; splash kills
  // from the WHOLE contested area (`BattleQuery.splashCasualtyCandidates`), so a unit that was
  // standing unassigned dies unnamed and, without this, simply vanished instead of falling over.
  if (carryOver && carryOver.battleKey === battleKey) {
    for (const [uiId, prev] of Object.entries(carryOver.units)) {
      if (Object.hasOwn(units, uiId)) continue // alive, and standing in the contested area
      if (boardUnitIds.has(uiId)) continue // alive, somewhere else — left the area, not destroyed
      if (prev.owner !== frame.attacker && prev.owner !== frame.defender) continue
      units[uiId] = prev.destroyed === true ? prev : { ...prev, destroyed: true, ...lossOf(uiId) }
      // Not added to `unitIdByCombatUnitId`, for the identical reason the loop above states.
    }
  }

  // ── the side axis ──
  // Which battle side sits on the RIGHT of the screen. Identical rule to `combatModel.ts`'s
  // `viewerBattleSide(s) ?? 'ATTACKER'` — including its spectator fallback — but derived locally
  // because every one of those helpers takes a fully-built `CombatState`, which is the thing
  // this function is in the middle of building.
  const viewerSide: CombatBattleSide | null =
    wire.player === frame.attacker ? 'ATTACKER' : wire.player === frame.defender ? 'DEFENDER' : null
  const rightBattleSide: CombatBattleSide = viewerSide ?? 'ATTACKER'
  const playerOn = (side: CombatSide): string => {
    const wantsAttacker =
      side === 'viewer' ? rightBattleSide === 'ATTACKER' : rightBattleSide === 'DEFENDER'
    return wantsAttacker ? frame.attacker : frame.defender
  }

  // ── skirmishes: mapped, dangling ids dropped, then padded ────────────────────
  const resolvable = (id: UnitId): boolean => Object.hasOwn(units, combatUnitId(id))
  const skirmishes: CombatSkirmish[] = frame.skirmishes.map((sk) => projectSkirmish(sk, resolvable))
  // ⚠ `!u.destroyed`: `skirmishCount` is a count of units that can still FIGHT (`CBT-BG-050`,
  // via `frontLineEligibleCount`). Counting wrecks would pad the board with phantom rows the
  // engine has no intention of creating — the row count must shrink as units die, which is
  // exactly what `skirmishCount` dropping below `frame.skirmishes.length` already anticipates.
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
  // ⚠ **`!destroyed` was here and is deliberately gone**.
  //
  // That proof was sound for the one tombstone loop that existed then, and the splash loop above
  // breaks its premise outright: a unit killed while standing UNASSIGNED is a tombstone whose id
  // `assigned` never held.
  const stagingFor = (owner: string): string[] =>
    Object.keys(units).filter((id) => units[id]!.owner === owner && !assigned.has(id))

  const viewerPlayerId = playerOn('viewer')
  const opponentPlayerId = playerOn('opponent')

  const state: ProjectedCombatState = {
    step: frame.step,
    // Copied verbatim, INCLUDING when it is stale. `applyBattleStepAdvanced` never clears it and
    // no `BattleSideAwaited` is emitted entering ESTABLISH_SKIRMISHES / RESOLVE_SKIRMISHES / the
    // two out-of-scope resolution steps, so this field names the wrong side in four of the nine
    // steps.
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
      // card identities, only the count.
    },
    modules: {
      viewer: projectModules(playersById.get(viewerPlayerId), raceOf(viewerPlayerId)),
      opponent: projectModules(playersById.get(opponentPlayerId), raceOf(opponentPlayerId)),
    },
    effects: wireCatalog
      ? {
          viewer: battleEffects(wire, frame, wireCatalog, rightBattleSide),
          opponent: battleEffects(
            wire,
            frame,
            wireCatalog,
            rightBattleSide === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER',
          ),
        }
      : { viewer: [], opponent: [] },
    resolvedRows: projectResolvedRows(frame, viewerSide),
    pending: projectPending(frame.pending),
    battleWideDetector: frame.battleWideDetector,
    triggeredSplash: frame.triggeredSplash.map(projectTriggeredSplash),
    pendingAdaptiveDraw: frame.pendingAdaptiveDraw
      ? projectAdaptiveDraw(frame.pendingAdaptiveDraw)
      : null,
    mustPlayCardsFirstFaceUp: frame.mustPlayCardsFirstFaceUp,
  }

  return { state, index: { unitIdByCombatUnitId }, battleKey }
}

/** The tombstone rule applied ONE LAST TIME, at the moment a battle leaves the stack. */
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
 */
function contestedAreaUnitIds(wire: WirePlayerView, frame: WireBattleFrame): UnitId[] {
  const ids: UnitId[] = []
  for (const entry of wire.state.units) {
    const unit = entry.value
    const area = unitArea(unit)
    if (area?.planet !== frame.planet || area.areaIndex !== frame.areaIndex) continue
    const owner = unit.mindControlledBy ?? unit.id.owner
    if (owner !== frame.attacker && owner !== frame.defender) continue
    ids.push(unit.id)
  }
  return ids.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : a.index - b.index))
}

/**
 * One wire `Skirmish` → one viewport row. `resolvable` is the dangling-id filter, asked of the
 * `units` map **after** tombstones have been added to it — so a DESTROYED unit resolves and its
 * id survives into the row (that is what puts a wreck on the battlefield).
 */
function projectSkirmish(sk: WireSkirmish, resolvable: (id: UnitId) => boolean): CombatSkirmish {
  return {
    attackerUnit:
      sk.attackerUnit && resolvable(sk.attackerUnit) ? combatUnitId(sk.attackerUnit) : null,
    defenderUnit:
      sk.defenderUnit && resolvable(sk.defenderUnit) ? combatUnitId(sk.defenderUnit) : null,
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
 * One wire `CardPlacement` → one viewport placement. A field-for-field copy now that `faceUp` is
 * on the sibling's type (it was always on the wire — the engine record has four components and
 * the server's reflective encoder emits all of them; only `ui-console`'s TypeScript mirror had
 * three).
 *
 * ⚠ `faceUp` does **not** mean "the opponent can see this".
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

/**
 * A padded row: a presentational bucket with nothing in it. Freshly allocated per row rather
 * than shared, so no two rows can ever alias one placement object.
 */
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

// Pending, splash and adaptive draw

/**
 * `frame.pending` → `CombatPendingDecision | null`. A structural field-for-field copy — no facet
 * is dropped, narrowed, or treated as an alternative to another.
 */
function projectPending(pending: WirePendingBattleDecision | null): CombatPendingDecision | null {
  if (pending === null) return null
  switch (pending['@kind']) {
    case 'Retreat':
      return { '@kind': 'Retreat', side: pending.side, requiredCount: pending.requiredCount }
    case 'ExcessUnitLoss':
      return { '@kind': 'ExcessUnitLoss', side: pending.side, requiredCount: pending.requiredCount }
    case 'StartOfBattleForcedDestroy':
      return { '@kind': 'StartOfBattleForcedDestroy', abilityOwner: pending.abilityOwner }
    case 'InstallationSwapOffer':
      return { '@kind': 'InstallationSwapOffer', holder: pending.holder }
    case 'SkirmishResolution':
      return projectSkirmishResolution(pending)
    default:
      // A decision a newer server knows and this client does not must not take the page down.
      return null
  }
}

function projectSkirmishResolution(
  pending: Extract<WirePendingBattleDecision, { '@kind': 'SkirmishResolution' }>,
): CombatPendingDecision {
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
    // `AbilityPause` slot tagged by keyword. The raw pause is carried alongside so the other
    // three kinds are not silently dropped on the floor.
    awaitingEndOfDestroyChoice:
      pending.awaitingAbilityChoice?.kind === 'FORCED_DESTROY'
        ? pending.awaitingAbilityChoice.side
        : null,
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
 * `moduleMarkerFile` keys on, never a resolved file path.
 *
 * So this projects "modules this player owns", and the strip must be labelled honestly as such
 * rather than "active in this battle".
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
const RESOLUTION_STEPS: readonly string[] = [
  'RESOLVE_SKIRMISHES',
  'RESOLVE_SPLASH_DAMAGE',
  'RESOLVE_RETREATS',
]

/**
 * A port of `BattleQuery.isSkirmishResolved` (`BattleQuery.java`), with the three corrections a
 * *redacted client* copy needs that the engine's own — which reads unredacted state — does not.
 */
function projectResolvedRows(
  frame: WireBattleFrame,
  viewerSide: CombatBattleSide | null,
): number[] {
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
