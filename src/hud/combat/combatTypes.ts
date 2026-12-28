/**
 * combatTypes — re-exports the combat viewport's wire-shaped types from `state/combatTypes.ts`,
 * plus the genuinely PRESENTATIONAL types that only this viewport has.
 */
import type { CardId } from '../../engine/types'
import type {
  CombatBattleSide,
  CombatBattleStep,
  CombatCardPlacement,
  CombatEffect,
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
  CombatEffect,
  CombatSide,
  CombatSkirmish,
  CombatState,
  CombatUnit,
  ModuleRef,
}
export { COMBAT_HOTSEAT, COMBAT_STEP6_FIRST_PLACER } from '../../state/combatTypes'

// The 3D slot table

/** The four kinds of thing that occupy a deterministic world position in a skirmish row. */
export type CombatSlotKind = 'frontline' | 'support' | 'standardCard' | 'reinforcementCard'

/**
 * One addressable position on the battlefield. **Every** unit, card, highlight and drop
 * candidate is positioned by one of these, so the renderer, the drag hit test and the tests all
 * read the same table and a highlight can never appear where a drop wouldn't land.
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
  /**
   * Half-width of the whole battlefield in world X, **cards included** — the pan bound's input
   * and the ground plane's sizing input.
   */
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

// The drag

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
 * A **card** drag — a hand card onto one of the acting side's card slots, or a placed card back
 * to the hand.
 *
 * ⚠ It carries **no `unitId`**. That is the whole point of the discriminated union: every
 * `payload.unitId` read must narrow on `payload.kind === 'combatUnit'` first, and TypeScript
 * enforces it.
 */
export interface CombatCardDragPayload {
  kind: 'combatCard'
  /** `null` = a card played from the deck, which nobody has seen: it can only be taken back. */
  cardId: CardId | null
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

/** What a combat drag carries. */
export type CombatDragPayload = CombatUnitDragPayload | CombatCardDragPayload

/**
 * Two independent preview slots, **one per screen side**. Hover shows; click locks; a locked
 * side is released only by clicking the same card again, or another card **of the same side**.
 */
export interface CombatCardPreviewState {
  /** The card the pointer is currently over, per side. `null` = nothing hovered on that side. */
  hovered: Record<CombatSide, CardId | null>
  /** The card clicked-and-held open, per side. Wins over `hovered` (see `selectPreview`). */
  locked: Record<CombatSide, CardId | null>
  setHovered(side: CombatSide, id: CardId | null): void
  /**
   * Click semantics, verbatim from the ask: clicking the LOCKED card of this side clears it;
   * clicking any other card of this side replaces it.
   */
  toggleLocked(side: CombatSide, id: CardId): void
  /**
   * Close this side's prominent display outright — BOTH slots, so `selectPreview` cannot fall
   * back to a hover and re-open what was just dismissed. Clearing only `locked` would be a
   * no-visible-change on a touch screen, where the tap that opened the display leaves `hovered`
   * set behind it (a finger emits `pointerover` before `click` and no `pointerout` after).
   */
  dismiss(side: CombatSide): void
}
