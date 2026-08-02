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
 * functions, no React, no THREE, no store.
 *
 * > **CORRECTION (wave 2, W2.0).** *"No constants"* is no longer true, and deliberately so: doc 09
 * > §2.4 and §3.3 both place `COMBAT_HOTSEAT` and `COMBAT_STEP6_FIRST_PLACER` **here**, by name, so
 * > part two can grep one file for its whole seam. They are the same "constants are seeded, not
 * > stubbed" deviation doc 08 §2.1 records for `combatLayout.ts`. Two `const`s and nothing else —
 * > no function, no derivation, no store access. §5 below holds them.
 *
 * ## Wave 2 (docs 09 / 10) — what changed here, and the rules that come with it
 *
 * | Change | Rule it imposes on every other milestone |
 * |---|---|
 * | `CombatSkirmish.attackerUnit`/`.defenderUnit` widened to `string \| null` | Add a null guard **in your own file**. Nobody narrows the type back. |
 * | `CombatDragPayload` became a discriminated union | Narrow on `payload.kind` before reading `unitId`/`cardId`. Never dodge it with `any`. |
 * | `CombatState.resolvedRows` added | Prototype-only; doc 09 §4.3 deletes it in part two. |
 * | `CombatState.awaiting`'s stale-value warning | Read *"whose turn"* only through `actingBattleSide()`. |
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
  /**
   * The attacker's front-line unit id (`CBT-BG-040`: exactly one per side per skirmish).
   *
   * > **⚠ WIDENED vs the wire in wave 2** (doc 09 §3.2). The wire has `attackerUnit: UnitId`,
   * > always present, because a wire `Skirmish` only exists once `PairSkirmish` has run — and
   * > `Command.PairSkirmish(order, attackerUnit, defenderUnit)` (`Command.java:600`) names **both**
   * > units at once, atomically. The viewport's gesture is necessarily one unit at a time, and
   * > wave 2's item 1 starts every row **empty**, so `null` = *"this planned row is not yet paired
   * > on this side"* — the prototype's representation of the moment between the two halves of an
   * > atomic `PairSkirmish` (doc 09 §1.4).
   * >
   * > Part two's `projectBattle()` never produces `null` from a real frame; only the client's own
   * > in-progress arrangement does. It is on doc 09 §4.3's part-two delete list (item 5).
   * >
   * > **Every consumer needs one null guard, in its own file.** `CombatUnitSlots` already had the
   * > shape for it (it skips dangling ids). No milestone may narrow this type back.
   */
  attackerUnit: string | null
  /** The defender's front-line unit id. `null` = not yet paired — see `attackerUnit` above. */
  defenderUnit: string | null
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

  /** `BattleFrame.step`. Together with `awaiting` this **IS** the phase — wave 2 deliberately adds
   *  no parallel `phase` concept beside it, because the store is wire-shaped so part two is a
   *  projection swap (README D1, doc 09 §3.1). `state/combatModel.ts`'s `actingBattleSide` /
   *  `actingSide` resolve the pair into *"who acts"*; nothing else may re-derive that. */
  step: CombatBattleStep
  /**
   * `BattleFrame.awaiting` — which side owes the current step's input.
   *
   * > ### ⚠⚠ MEASURED: `awaiting` is **sticky and STALE during two of the four steps this
   * > ### viewport builds.** Never derive *"whose turn is it"* from this field alone.
   * >
   * > `applyBattleStepAdvanced` (`BattleApplier.java:53-59`) advances `step` and **does not clear
   * > `awaiting`**, and no `Event.BattleSideAwaited` is ever emitted on entry to
   * > `ESTABLISH_SKIRMISHES` or `RESOLVE_SKIRMISHES` (the complete emission list is
   * > `BattleDecider.java:110, 398, 711, 796, 805, 1154` — none is on those two paths). So this
   * > field says `DEFENDER` throughout step 4 (left over from step 2) and names whichever side
   * > placed cards second throughout step 7. In both, it names the **wrong** player. The engine
   * > gets away with it because those steps' commands compare against `frame.attacker()` directly
   * > (`BattleDecider.java:611`, `:674`, `:702`, `:1186`).
   * >
   * > Read it **only** through `state/combatModel.ts`'s `actingBattleSide(s)`, which consults it for
   * > `ASSIGN_SUPPORT`/`PLACE_COMBAT_CARDS` and returns `'ATTACKER'` outright for the other two.
   * > `EXAMPLE_BATTLE` deliberately ships the stale `awaiting: 'DEFENDER'` at step 4 as a live
   * > negative control (doc 09 §1.2, §1.3).
   */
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
   *  hand COUNT (doc 05 §4.2, rendered as N `<CardBack>`s). **The RENDER path must never turn
   *  `opponent` below into a rendered face** — see its own DEVIATION note for why the field exists
   *  at all despite that rule holding.
   *
   * > **DEVIATION 5 [wave 2, K.2] — `opponent`, a prototype-only, `COMBAT_HOTSEAT`-only list of the
   * > opponent's actual card ids.**
   * >
   * > **Why it has to exist.** Doc 09 §1.3's six acting turns put turns 4/5 (`PLACE_COMBAT_CARDS`)
   * > on whichever side `actingBattleSide` currently names, and under `COMBAT_HOTSEAT` (doc 09 §2.4)
   * > that is the OPPONENT screen side fully half the time — `EXAMPLE_BATTLE` makes the opponent the
   * > ATTACKER and `COMBAT_STEP6_FIRST_PLACER` is `'ATTACKER'`, so turn 4 *opens* on the opponent.
   * > With only `opponentCount`, there was nothing to drag: turn 4 was undriveable. F.2's own report
   * > flagged this as an open gap; K.2 closes it here.
   * >
   * > **Why it does not break README D1.** A real server never sends this: a genuine `BattleFrame`
   * > tells a client only the opponent's hand SIZE, never which cards — the wire has exactly one
   * > recipient per `PlayerView` and redacts the other side's identities
   * > (`withoutHiddenBattleCards`, doc 05 §3). This field exists ONLY because the hot seat puts ONE
   * > local user behind both seats in turn: during the opponent's turn, the person holding the mouse
   * > *is*, for that turn, playing the opponent, so that seat knowing its own cards is not a leak —
   * > it is that seat's own hand. `COMBAT_HOTSEAT` is the one flag that makes this legitimate; it is
   * > not a general relaxation of the redaction rule.
   * >
   * > ⚠ **This does NOT relax the honesty rule (doc 05 §3).** `CombatHands` still renders exactly
   * > `opponentCount` `<CardBack>`s for the opponent cluster, unconditionally, whichever side is
   * > acting — this array is consumed ONLY by `CombatHands.tsx`'s drag-source construction (K.2),
   * > never by anything that decides what to paint. `CombatHands.test.tsx`'s own "still renders
   * > backs" test is the regression guard.
   * >
   * > **Optional, not required — a deliberate blast-radius choice.** Every pre-wave-2 `CombatState`
   * > literal in the suite (`combatModel.test.ts`, `combatStore.test.ts`, `CombatViewport.test.tsx`,
   * > none of which exercise opponent-side card dragging) stays valid untouched: TypeScript does not
   * > require an optional field to be present, so adding it here does not ripple into files this
   * > milestone does not own.
   * >
   * > **PART-TWO DELETE (doc 09 §4.3).** Once a real second client sits behind the opponent seat,
   * > `COMBAT_HOTSEAT` flips to `false` in the same change and `canAct` never again returns `true`
   * > for a screen side the local client isn't seated at — so `CombatHands`'s opponent-drag branch
   * > becomes unreachable dead code, and this field is deleted outright: there is no wire source for
   * > it and no reason to invent one. */
  hands: { viewer: CardId[]; opponentCount: number; opponent?: CardId[] }
  /** Band 4's active-module strip contents, per side. Hand-authored in the prototype; deliberately
   *  NOT derived from `gameStore` (doc 05 §5). */
  modules: Record<CombatSide, ModuleRef[]>

  /**
   * DEVIATION 4 — **prototype-only**, added in wave 2. Which skirmish rows the attacker has already
   * clicked in `RESOLVE_SKIRMISHES` (doc 09 §3.5). Flagged the same way `CombatUnit.assist` and
   * `CombatCardPlacement.faceUp` are: it is **not a wire field**.
   *
   * The gesture is all that is in scope: a click marks the row spent (its two placements' `faceUp`
   * flip to `true`, the row dims) and **nothing behind it** — no dice, no reveal animation, no
   * comparison, no winner, no destruction, no splash, no retreat, no outcome banner, and no
   * `ResolveSkirmish` command is submitted.
   *
   * Part two deletes this field (doc 09 §4.3, item 4): a real frame carries resolution state via
   * `BattleQuery.isSkirmishResolved` / `frame.resolvingSkirmish()`.
   *
   * ⚠ Row **indices** into `skirmishes`, not ids, and the array is unordered — treat it as a set.
   */
  resolvedRows: number[]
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
 * A **unit** drag — staging tile or placed unit onto a front-line/support slot. Part one's only
 * payload; still the same fields, now one arm of the union below.
 */
export interface CombatUnitDragPayload {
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

/**
 * A **card** drag — a hand card onto one of the acting side's card slots, or a placed card back to
 * the hand (wave 2, item 1's step 6; doc 09 §3.3's row for `PLACE_COMBAT_CARDS`).
 *
 * ⚠ It carries **no `unitId`**. That is the whole point of the discriminated union: every
 * `payload.unitId` read must narrow on `payload.kind === 'combatUnit'` first, and TypeScript
 * enforces it. **Do not widen a consumer with `any`/a cast to dodge that** — the cast is the only
 * way this can go wrong.
 */
export interface CombatCardDragPayload {
  kind: 'combatCard'
  cardId: CardId
  /** Where the drag started. `'hand'` = the acting side's hand; `'slot'` = a card already placed in
   *  that row, being returned or moved (the same bidirectionality the unit payload has). */
  from: { kind: 'hand' } | { kind: 'slot'; row: number; slot: 'standard' | 'reinforcement' }
  /** Presentational only — the resolved card art URL, captured at drag start so the ghost never
   *  re-resolves it per frame. `null` = no verified art; the ghost falls back to `color`, exactly
   *  as `CardMarker`'s own `fallbackColor` already does. */
  art: string | null
  /** Presentational only — the owner's `playerColor()`, the `CardMarker` fallback tint. */
  color: string
}

/**
 * What a combat drag carries. The combat viewport runs its OWN controller and registers with
 * neither `live/cameraRegistry.ts` nor `uiStore.dropTargets` (README D2) — see doc 04 §1 for why
 * joining either would silently redirect the map's own drops.
 *
 * **A discriminated union on `kind`, and it stays one controller.** Doc 04 §1 named `'combatCard'`
 * as *the* extension point — *"it goes through THIS controller as another `kind`, exactly as
 * `BuildDragContext` runs two gestures off `payload.target`. **Do not add a third controller.**"*
 * Wave 2 takes that extension point (doc 10 §2.10, K.1).
 */
export type CombatDragPayload = CombatUnitDragPayload | CombatCardDragPayload

// ---------------------------------------------------------------------------------------------
// The prominent card display (doc 10 §2.4, item 4) — G.5's store shape
// ---------------------------------------------------------------------------------------------

/**
 * Two independent preview slots, **one per screen side**. Hover shows; click locks; a locked side is
 * released only by clicking the same card again, or another card **of the same side**. That
 * per-side independence is the ask's one genuinely novel requirement, so it is in the type: both
 * fields are `Record<CombatSide, …>`, never a single slot.
 *
 * The state lives in a small zustand store in `hud/combat/` (`combatCardPreviewStore.ts`, G.5) —
 * the deliberate contrast `state/combatStore.ts`'s own header draws: *transient interaction state
 * with exactly one consumer subtree stays in `hud/combat/`*, and `combatDragStore.ts` is the
 * precedent. It is **not** on `combatStore` (that is wire-shaped; a hover is not a battle fact) and
 * **not** React context, because the trigger is inside the `<Canvas>` and the overlay is in the DOM.
 *
 * ⚠ **Both setters must no-op on an unchanged value** — return the same state object so zustand's
 * `Object.is` skips the notification, exactly as `combatDragStore.setHoveredSlotId` already does and
 * has a `toBe` test for. R3F's `onPointerOver`/`onPointerOut` are discrete events, not per-frame, so
 * a `set` in those handlers is correct — but nothing in this feature may read the pointer in
 * `useFrame` (B.3's standing acceptance line).
 */
export interface CombatCardPreviewState {
  /** The card the pointer is currently over, per side. `null` = nothing hovered on that side. */
  hovered: Record<CombatSide, CardId | null>
  /** The card clicked-and-held open, per side. Wins over `hovered` (see `selectPreview`). */
  locked: Record<CombatSide, CardId | null>
  setHovered(side: CombatSide, id: CardId | null): void
  /** Click semantics, verbatim from the ask: clicking the LOCKED card of this side clears it;
   *  clicking any other card of this side replaces it. **The other side is never touched.** */
  toggleLocked(side: CombatSide, id: CardId): void
}

// ---------------------------------------------------------------------------------------------
// 5. The two part-two seams (doc 09 §2.4, §3.3) — the ONLY constants in this file
// ---------------------------------------------------------------------------------------------

/**
 * **The hot seat.** There is no server this iteration (README D6), yet the engine's real flow has
 * the ATTACKER acting in four of six turns while `EXAMPLE_BATTLE` deliberately makes the viewer the
 * DEFENDER (doc 06 §3 — D3's handedness invariant is only genuinely tested when the viewer is not
 * the attacker). So one local user drives both sides: **control follows the phase; handedness never
 * moves.** `CombatState.viewer` is immutable for the life of a battle (README D3 as amended).
 *
 * This flag is the whole seam, and `state/combatModel.ts`'s `canAct` is its only reader:
 *
 * ```ts
 * export function canAct(s: CombatState, side: CombatSide): boolean {
 *   if (actingSide(s) !== side) return false
 *   return COMBAT_HOTSEAT || side === 'viewer'
 * }
 * ```
 *
 * > **PART-TWO DELETE (doc 09 §4.3, item 1).** Flip to `false` and delete the `|| side === 'viewer'`
 * > branch; gate on the local seat instead. **One constant, one place** — named now precisely so it
 * > is greppable from part two's first hour.
 */
export const COMBAT_HOTSEAT: boolean = true

/**
 * Which side places combat cards first in `PLACE_COMBAT_CARDS`. Hard-coded to the ATTACKER, which
 * matches both the ask and the engine's default (`BattleDecider.java:802-805`).
 *
 * It is a **named constant rather than an inline `'ATTACKER'`** because the engine can reverse the
 * order: `frame.mustPlayCardsFirstFaceUp().orElse(ATTACKER)` (`BattleDecider.java:1148`) hands step 6
 * to the *reconnaissance-user's opponent* when M11.1 Advanced Reconnaissance is active. `CombatState`
 * does not mirror `mustPlayCardsFirstFaceUp` (doc 01 §2's "not mirrored" list), which is correct for
 * the prototype — but the phase machine must read the first placer from exactly one place.
 *
 * > **PART-TWO DELETE (doc 09 §4.3, item 3).** Mirror `BattleFrame.mustPlayCardsFirstFaceUp` and
 * > read it here instead. One line.
 */
export const COMBAT_STEP6_FIRST_PLACER: CombatBattleSide = 'ATTACKER'
