/**
 * combatTypes — re-exports the combat viewport's wire-shaped types from `state/combatTypes.ts`,
 * plus the genuinely PRESENTATIONAL types that only this viewport has (Iteration 8 part one, doc
 * .../iteration8/08-execution-guide.md §2, the Wave-0 skeleton; split by Iteration 9's **P.2**,
 * `docs/agents/tasks/iteration9/README.md` §E1).
 *
 * ## Why one type module, landed first and alone (iteration 8, doc 08 §2)
 *
 * Iteration 6's merge pain was measured as *"nearly every conflict was two streams appending to the
 * same file… not a disagreement."* The Wave-0 skeleton eliminated that class outright by giving
 * every file exactly one owning milestone (doc 08 §3) — which only works if the **types** all land
 * up front, in one file nobody else owns. That was this file, for the whole of iteration 8: it held
 * declarations only, no functions, no React, no THREE, no store.
 *
 * ## Iteration 9, P.2 — why it is now two files
 *
 * `src/live/importBoundary.test.ts` forbids any `src/live/**` source from importing `src/hud/**`,
 * and `live/projection/projectBattle.ts` — iteration 9's whole point — must *return* a `CombatState`.
 * It could not even name that type while `CombatState` lived here — `combatStore.ts`'s own header
 * carried a hookup sketch for exactly this that had never type-checked.
 *
 * **P.2 moved the eight wire-shaped declarations verbatim** to the new `src/state/combatTypes.ts` —
 * `CombatState`, `CombatSkirmish`, `CombatCardPlacement`, `CombatUnit`, `CombatSide`,
 * `CombatBattleSide`, `CombatBattleStep`, `ModuleRef` (plus the two part-two seam constants,
 * `COMBAT_HOTSEAT`/`COMBAT_STEP6_FIRST_PLACER`, which travel with them for milestone **X.1** to
 * later amend — see that file's header for the full argument and the "two owners" note) — and this
 * file now **re-exports them**, unchanged, from the old path.
 *
 * That re-export is the whole trick: it is what makes the move a **zero-consumer-edit** change.
 * Every file under `src/hud/combat/**` that imports from `'./combatTypes'` keeps working,
 * unmodified. Under `verbatimModuleSyntax`, the type re-exports below are erased entirely at
 * compile time (no runtime edge for them); the two constants are real values, so their re-export is
 * a genuine — and already-common — `hud/** -> state/**` runtime import.
 *
 * **What stayed here, and why:** `CombatSlotKind`/`CombatSlot`/`CombatSlotTable`/`CombatLayoutInput`
 * (the 3D slot table, doc 03 §3), `CombatUnitDragPayload`/`CombatCardDragPayload`/`CombatDragPayload`
 * (the drag union, doc 04 §3), and `CombatCardPreviewState` (doc 10 §2.4, item 4). None of these
 * mirrors anything on the wire — they are this viewport's own geometry, gesture and hover/lock
 * bookkeeping — and nothing under `src/live/**` has any reason to name them. Moving them to
 * `state/` would only have blurred that file's purpose in the other direction.
 *
 * ## Wave 2 (docs 09 / 10) — the one rule that lives here
 *
 * | Change | Rule it imposes on every other milestone |
 * |---|---|
 * | `CombatDragPayload` became a discriminated union | Narrow on `payload.kind` before reading `unitId`/`cardId`. Never dodge it with `any`. |
 *
 * Amendment rule (doc 08 §2), unchanged: the skeleton encoded the plan's type decisions before any
 * of them had been exercised, so one or two were wrong. The milestone that finds one changes the
 * type where it now lives and says so in its commit message; the orchestrator re-runs the green bar.
 */
import type { CardId } from '../../engine/types'
import type {
  CombatBattleSide,
  CombatBattleStep,
  CombatCardPlacement,
  CombatSide,
  CombatSkirmish,
  CombatState,
  CombatUnit,
  ModuleRef,
} from '../../state/combatTypes'

export type {
  CombatBattleSide,
  CombatBattleStep,
  CombatCardPlacement,
  CombatSide,
  CombatSkirmish,
  CombatState,
  CombatUnit,
  ModuleRef,
}
export { COMBAT_HOTSEAT, COMBAT_STEP6_FIRST_PLACER } from '../../state/combatTypes'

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
  /** World Z between adjacent rows. */
  rowPitch: number
  /** `|x|` of each side's standard cards, the same in every row. */
  cardColumn: Record<CombatSide, number>
  /** How far away the camera has to stand to show all of it. */
  distance: number
  /** Set while one skirmish has the field to itself. `rowCount` still counts all of them. */
  focus?: CombatFocusView
}

export interface CombatFocusView {
  row: number
  /** World Z the camera looks at. */
  aimZ: number
  /** How far the field's centre sits from the window's, in CSS pixels. */
  shift: readonly [number, number]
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
 * ⚠ **Every action must no-op when nothing would change** — return the same state object so zustand's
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
  /** Close this side's prominent display outright — BOTH slots, so `selectPreview` cannot fall
   *  back to a hover and re-open what was just dismissed. Clearing only `locked` would be a
   *  no-visible-change on a touch screen, where the tap that opened the display leaves `hovered`
   *  set behind it (a finger emits `pointerover` before `click` and no `pointerout` after). **The
   *  other side is never touched**, exactly as with the two setters above. */
  dismiss(side: CombatSide): void
}
