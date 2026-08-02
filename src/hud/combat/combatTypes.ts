/**
 * combatTypes — THE contract every combat-viewport milestone codes against (Iteration 8 part one,
 * docs .../iteration8/08-execution-guide.md §2, the Wave-0 skeleton).
 *
 * ## Why one type module, landed first and alone
 *
 * Iteration 6's merge pain was measured as *"nearly every conflict was two streams appending to the
 * same file… not a disagreement."* The Wave-0 skeleton eliminates that class outright by giving
 * every file exactly one owning milestone (doc 08 §3) — which only works if the **types** all land
 * up front, in one file nobody else owns. That is this file. It holds declarations only: no
 * constants, no functions, no React, no THREE, no store.
 *
 * Amendment rule (doc 08 §2): the skeleton encodes the plan's type decisions before any of them has
 * been exercised, so one or two will be wrong. The milestone that finds it **changes the type here**
 * and says so in its commit message; the orchestrator re-runs the green bar. That is cheaper than
 * the collisions it prevents.
 *
 * ## Wire-SHAPED, not wire-TYPED (README D1, doc 06 §1)
 *
 * `CombatState`/`CombatSkirmish`/`CombatCardPlacement` mirror `ui-console/src/core/model/view.ts`'s
 * `BattleFrame`/`Skirmish`/`CardPlacement` field-for-field, so iteration 8 part two is a
 * **projection swap** (write `live/projection/projectBattle.ts`, seed the same store from a real
 * `BattleFrame`) and not a rewrite of the render tree.
 *
 * They are nonetheless **hand-declared here, never imported from `sc-console/core`** — files under
 * `src/hud/**` must not import that package directly (`src/live/importBoundary.test.ts`'s
 * phase-wide rule). Each mirrored field carries the wire field it mirrors in its comment; each
 * deliberate deviation says so.
 *
 * ## The two side vocabularies (README D3)
 *
 * The engine's axis is `CombatBattleSide` = ATTACKER | DEFENDER, which has nothing to do with left
 * and right. The viewport's axis is `CombatSide` = 'viewer' | 'opponent', and **all layout maths
 * speaks only `CombatSide`**. `state/combatModel.ts` is the ONLY place the two meet.
 */
import type { CardId, Race } from '../../engine/types'
import type { ModuleType } from '../build/moduleMarkerIcons'

// ---------------------------------------------------------------------------------------------
// Sides and steps
// ---------------------------------------------------------------------------------------------

/** The viewport's own axis. **Right is always the viewer; left is always the opponent** — fixed
 *  forever (README D3), so the screen never changes handedness whether the viewer is the attacker
 *  or the defender. `+X` is 'viewer', `-X` is 'opponent' (doc 03 §1). */
export type CombatSide = 'viewer' | 'opponent'

/** Mirrors the wire's `BattleSide` (`ui-console/src/core/model/enums.ts:8`). The engine's axis;
 *  meets `CombatSide` in exactly one place, `state/combatModel.ts`'s `viewerBattleSide`. */
export type CombatBattleSide = 'ATTACKER' | 'DEFENDER'

/** Mirrors the wire's `BattleStep` (`ui-console/src/core/model/enums.ts:49`) — the nine-value
 *  sequence of `BTL-BG-010`, in enum order (doc 01 §1). The prototype's fixture sits at
 *  `ASSIGN_SUPPORT`/`PLACE_COMBAT_CARDS`, the only step at which every visual element the ask
 *  names is simultaneously present.
 *
 *  Declared here rather than imported for the same import-boundary reason as everything else in
 *  this file. Not in doc 08 §2's list of Wave-0 types only because that list names what the
 *  viewport *renders*; `CombatState.step` needs a type and this is it. */
export type CombatBattleStep =
  | 'PLACE_ORDER_TOKEN'
  | 'START_OF_BATTLE_ABILITIES'
  | 'DRAW_COMBAT_CARDS'
  | 'ESTABLISH_SKIRMISHES'
  | 'ASSIGN_SUPPORT'
  | 'PLACE_COMBAT_CARDS'
  | 'RESOLVE_SKIRMISHES'
  | 'RESOLVE_SPLASH_DAMAGE'
  | 'RESOLVE_RETREATS'

// ---------------------------------------------------------------------------------------------
// The battle's contents
// ---------------------------------------------------------------------------------------------

/**
 * One unit in the battle. The wire's `UnitId` is a record carrying its own `owner`
 * (`ui-console/src/core/model/ids.ts:13`); the prototype flattens it to a string id plus an
 * explicit `owner`, because `Skirmish.supportingUnits` is a FLAT list of both sides' supporters
 * (doc 01 §2) and `supportersBySide` splits it by comparing owners.
 */
export interface CombatUnit {
  /** Opaque unit id — the key into `CombatState.units`, and what every slot/drag refers to. */
  id: string
  /** PlayerId of the unit's controller. Mirrors `UnitId.owner`. */
  owner: string
  /** Wire unit type / def id, e.g. `'MARINE'`. Fed to `unitModelFor(unitDefId, race)` to resolve
   *  the real `.obj` (doc 03 §6.2) — do NOT pre-resolve a model path into this field. */
  unitDefId: string
  /** The owner's race, the second half of `unitModelFor`'s key. */
  race: Race
  /**
   * Whether this unit prints the Assist keyword — read by `frontLineEligibleCount` alone
   * (`KEY-BG-080`/`KEY-BG-100`, doc 01 §4).
   *
   * A **fixture field** in the prototype, set `false` everywhere: `UnitDef.assist` exists on the
   * wire (`ui-console/src/core/model/catalog.ts:114`) but is NOT mapped into this repo's projected
   * catalog. Part two needs one additive line in `live/projection/projectCatalog.ts` — the only
   * projection gap this feature has (doc 01 §4's box).
   */
  assist: boolean
}

/**
 * Mirrors the wire's `CardPlacement` (`ui-console/src/core/model/view.ts:135`) — the two card slots
 * one side owns in one skirmish. `standard` is the inner slot (`CBT-BG-120`), `reinforcement` the
 * outer one (`CBT-BG-130`), which may never be played alone.
 *
 * > **CORRECTION (W0, verified against `../ui-console` on `main`).** Docs 01 §2 and 05 §3 both list
 * > a `faceUp: boolean` on the wire's `CardPlacement` and describe it as "never redacted". It is
 * > **not on the wire today** — `CardPlacement` has exactly `standard`, `reinforcement`,
 * > `standardFromDeck`. The face-up concept does exist on `BattleFrame` as
 * > `mustPlayCardsFirstFaceUp: BattleSide | null` (an M11.1 Event-card constraint), which is a
 * > different thing. `faceUp` is kept HERE as a **fixture field** (like `assist` above) because
 * > doc 05 §3's three-state card face is the right design and the prototype needs to render all
 * > three states; part two must derive it or get it added upstream.
 */
export interface CombatCardPlacement {
  /** Inner slot. `null` on the opponent's side is AMBIGUOUS between *not placed* and *placed but
   *  redacted* — which is why an opponent card slot always renders a BACK, never an empty outline
   *  (doc 05 §3's honesty rule). */
  standard: CardId | null
  /** Outer slot. Same ambiguity on the opponent's side. */
  reinforcement: CardId | null
  /** `BTL-BG-080` — the standard card was played from the top of the deck rather than the hand. */
  standardFromDeck: boolean
  /** See the CORRECTION above: a prototype fixture field, NOT a wire field. */
  faceUp: boolean
}

/**
 * Mirrors the wire's `Skirmish` (`ui-console/src/core/model/view.ts:146`) — **one row of the
 * viewport**, in `skirmishes[]` array order (row 0 is farthest from the camera, doc 03 §1).
 *
 * `supportingUnits` is deliberately kept as ONE FLAT LIST holding both sides' supporters, exactly
 * as the engine has it. Splitting it into two fields here would break doc 06 §1's "part two is a
 * projection swap" claim; `state/combatModel.ts`'s `supportersBySide` does the split at read time
 * by comparing owners (doc 01 §2's shape trap).
 *
 * `splashTriggeredBy` is NOT mirrored — steps 7–9 are out of scope and a carried-but-never-read
 * field rots (doc 06 §1). Adding it later is additive.
 */
export interface CombatSkirmish {
  /** The attacker's front-line unit id (`CBT-BG-040`: exactly one per side per skirmish). */
  attackerUnit: string
  /** The defender's front-line unit id. */
  defenderUnit: string
  /** BOTH sides' supporting units, flat. `CBT-BG-100`'s Assist exception needs this unsplit shape. */
  supportingUnits: string[]
  attackerCards: CombatCardPlacement
  defenderCards: CombatCardPlacement
}

/** One active module shown in band 4's 2D strip (doc 05 §5). Kept as the `(race, type)` pair
 *  `moduleMarkerFile()` already keys on — never a resolved file path, because the on-disk names do
 *  not match the wire's `ModuleType` members one-to-one (R&D's file is `goldmodule.*`). */
export interface ModuleRef {
  race: Race
  type: ModuleType
}

// ---------------------------------------------------------------------------------------------
// The store's state (doc 06 §1)
// ---------------------------------------------------------------------------------------------

/**
 * The whole client-local combat state — wire-shaped (README D1), with exactly three deliberate
 * deviations from `BattleFrame` and no others, each marked below.
 *
 * Not mirrored, because nothing in the prototype reads them: `order`, `pending`,
 * `battleWideDetector`, `triggeredSplash`, `battleWideBonus`, `mustPlayCardsFirstFaceUp`,
 * `pendingAdaptiveDraw`. Doc 01 §2 records where part two finds them; adding one is additive.
 */
export interface CombatState {
  /** DEVIATION 1 — client-local: is the viewport showing? `<CombatViewport/>` is mounted
   *  unconditionally and renders `null` on `false` (doc 02 §5). */
  open: boolean

  // --- mirrors BattleFrame, field for field ---

  /** `BattleFrame.step`. */
  step: CombatBattleStep
  /** `BattleFrame.awaiting` — which side owes the current step's input. */
  awaiting: CombatBattleSide | null
  /** `BattleFrame.planet` (renamed for readability; same value — a `PlanetId` as a bare string). */
  planetId: string
  /** `BattleFrame.areaIndex` — **0-based, as the wire has it**. The printed board numbers areas
   *  from 1, so the header displays `areaIndex + 1` (doc 02 §4). Store the wire value; convert at
   *  the render site, where the convention is written down. */
  areaIndex: number
  /** `BattleFrame.attacker` — PlayerId. */
  attacker: string
  /** `BattleFrame.defender` — PlayerId. */
  defender: string
  /** `BattleFrame.skirmishes` — one row each, in array order. */
  skirmishes: CombatSkirmish[]

  /** DEVIATION 2 — the viewer, which `BattleFrame` does not carry (`PlayerView.player` does).
   *  `viewerBattleSide()` derives 'viewer'|'opponent' from it; a viewer who is neither attacker nor
   *  defender is a spectator and sees the ATTACKER on the right (doc 06 §2). */
  viewer: string

  // --- DEVIATION 3 — prototype fixtures, not yet on any frame ---

  /** Every unit in the battle, by id. */
  units: Record<string, CombatUnit>
  /**
   * Unit ids not yet assigned anywhere, per screen side.
   *
   * ⚠ In part two this stops being stored and becomes derived
   * (`BattleQuery.unassignedSupportCandidates`), which is why every consumer must go through
   * `selectStaging()` rather than reading this field.
   *
   * ⚠ **The array identity is load-bearing.** The store must replace it only on a real change, so
   * a component may subscribe to the raw `string[]` and resolve units in a `useMemo`. A selector
   * that maps this to `CombatUnit[]` on every `getSnapshot` is the exact shape of Iteration 7's
   * blank-page defect (doc 08 §5.1 / H3).
   */
  staging: Record<CombatSide, string[]>
  /** The viewer's real hand (doc 05 §4.1, rendered through `<Card>`) and the opponent's public
   *  hand COUNT (doc 05 §4.2, rendered as N `<CardBack>`s). The viewport must never try to render
   *  opposing card identities — it cannot see them. */
  hands: { viewer: CardId[]; opponentCount: number }
  /** Band 4's active-module strip contents, per side. Hand-authored in the prototype; deliberately
   *  NOT derived from `gameStore` (doc 05 §5). */
  modules: Record<CombatSide, ModuleRef[]>
}

// ---------------------------------------------------------------------------------------------
// The 3D slot table (doc 03 §3)
// ---------------------------------------------------------------------------------------------

/** The four kinds of thing that occupy a deterministic world position in a skirmish row. */
export type CombatSlotKind = 'frontline' | 'support' | 'standardCard' | 'reinforcementCard'

/**
 * One addressable position on the battlefield. **Every** unit, card, highlight and drop candidate
 * is positioned by one of these, so the renderer, the drag hit test and the tests all read the same
 * table and a highlight can never appear where a drop wouldn't land (doc 04 §5).
 */
export interface CombatSlot {
  /** `sk<row>-<side>-<kind>[-<index>]`, e.g. `"sk1-viewer-support-0"`. Stable across renders for
   *  the same `CombatLayoutInput`, so it is safe as a React key and as `hoveredSlotId`. */
  id: string
  /** Skirmish index — the row, 0 = farthest from the camera. */
  row: number
  side: CombatSide
  kind: CombatSlotKind
  /** Support ordinal (0, 1, 2, …). Always `0` for the three singleton kinds. */
  index: number
  /** World position, on the ground plane `y = 0`. */
  position: [number, number, number]
  /** Footprint half-extents on the ground, `[x, z]` — used by the drop hit test and the highlight. */
  half: [number, number]
}

/** The whole battlefield's geometry for one `CombatLayoutInput`. */
export interface CombatSlotTable {
  slots: CombatSlot[]
  rowCount: number
  /** Half-width of the whole battlefield in world X, **cards included** — the pan bound's input
   *  (doc 03 §5.1) and the ground plane's sizing input (doc 03 §6.1). */
  halfExtentX: number
}

/**
 * Everything the slot table depends on — and nothing else. No store access, no React, no THREE,
 * which is what keeps `combatSlots()` testable in milliseconds.
 *
 * `supportCounts[side][row]` is how many supporters that side has in that row. Both arrays are
 * `rowCount` long.
 */
export interface CombatLayoutInput {
  rowCount: number
  supportCounts: Record<CombatSide, number[]>
}

// ---------------------------------------------------------------------------------------------
// The drag (doc 04 §3)
// ---------------------------------------------------------------------------------------------

/**
 * What a combat drag carries. The combat viewport runs its OWN controller and registers with
 * neither `live/cameraRegistry.ts` nor `uiStore.dropTargets` (README D2) — see doc 04 §1 for why
 * joining either would silently redirect the map's own drops.
 */
export interface CombatDragPayload {
  /** Only one kind in the prototype. A second (`'combatCard'`, a hand card onto a card slot) is
   *  the named extension point — it goes through THIS controller as another `kind`, exactly as
   *  `BuildDragContext` runs two gestures off `payload.target`. Do not add a third controller. */
  kind: 'combatUnit'
  unitId: string
  /** Where the drag started, so a miss can restore it and a re-drop can vacate it. This is the one
   *  field `BuildDragPayload` has no analogue for, and it is what makes the gesture bidirectional:
   *  a supporter already in row 1 can move to row 2 or back to staging (`CBT-BG-090`, and the
   *  engine's `UnassignSupport`). */
  from: { kind: 'staging' } | { kind: 'support'; row: number }
  /** Presentational only — captured at drag start so the release never has to re-resolve the
   *  ghost's model (the same reason `BuildDragPayload` carries `label`/`color`). */
  unitDefId: string
  /** Presentational only — the owner's `playerColor()`. */
  color: string
}
