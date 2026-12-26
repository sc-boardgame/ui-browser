/**
 * Pure grouping/stacking layout helper for the resource-card panel. `groupResources` partitions
 * the local player's resource cards into one row per planet, each row holding a crystal column
 * (left, under `catalog.resourceHeaders.crystal`) and a gas column (right, under `...gas`) per
 * §2.1-2.2. `stackOffset` computes the vertical offset for same-planet same-type multiples,
 * which overlap so only the top resource-field strip of a covered card shows.
 */
import type {
  PlanetId,
  ResourceCardState,
  ResourceDepletionState,
  ResourceType,
} from '../../engine/types'

export interface ResourceColumn {
  type: ResourceType
  cards: ResourceCardState[] // stack order: index 0 = bottom, last = top
}

export interface ResourcePlanetRow {
  planetId: PlanetId
  columns: ResourceColumn[] // always [crystal, gas] (a column may be empty)
}

const COLUMN_TYPES: ResourceType[] = ['crystal', 'gas']

/** Groups cards into one row per planet (first-appearance order), each row holding a
 *  crystal column and a gas column (cards keep their relative input order = stack
 *  order, later-in-input = later/on-top of the stack). */
export function groupResources(cards: ResourceCardState[]): ResourcePlanetRow[] {
  const rowByPlanet = new Map<PlanetId, ResourcePlanetRow>()
  const planetOrder: PlanetId[] = []

  for (const card of cards) {
    let row = rowByPlanet.get(card.planetId)
    if (!row) {
      row = {
        planetId: card.planetId,
        columns: COLUMN_TYPES.map((type) => ({ type, cards: [] })),
      }
      rowByPlanet.set(card.planetId, row)
      planetOrder.push(card.planetId)
    }
    const column = row.columns.find((c) => c.type === card.type)
    // COLUMN_TYPES enumerates every ResourceType, so this is always found.
    column?.cards.push(card)
  }

  return planetOrder.map((id) => {
    const row = rowByPlanet.get(id)
    if (!row) throw new Error(`groupResources: missing row for planet "${id}" (unreachable)`)
    return row
  })
}

/** Vertical offset (px) of the i-th card within a same-type stack: later cards (higher
 *  index) sit further down and on top (higher z-index) — a stack of k cards shows k-1
 *  thin resource-field strips then one full card at the bottom of the visual stack
 *  (docs §2.2). Monotonic in `index`; `stackOffset(0, _) === 0`. */
export function stackOffset(index: number, stripHeightPx: number): number {
  return index * stripHeightPx
}

/** On-screen display width of a resource card (px). */
export const RESOURCE_CARD_WIDTH_PX = 56

/**
 * Detail-view card width (px) — the size `ResourceModal`'s `DetailCard`/`HeaderCard`/
 * `DetailColumn` actually render at. Distinct from `RESOURCE_CARD_WIDTH_PX` above, which is the
 * COMPACT summary panel's (much smaller) card width; the detail modal is "in detail" and
 * deliberately larger.
 */
export const DETAIL_CARD_WIDTH_PX = 116

/**
 * Measured header pixel dimensions — the two types differ (crystal 592x208, gas 592x223), so the
 * resource-field strip height must be derived per type from the actual asset, never a single
 * hard-coded literal.
 */
const HEADER_PX: Record<ResourceType, { width: number; height: number }> = {
  crystal: { width: 592, height: 208 },
  gas: { width: 592, height: 223 },
}

/**
 * Resource-field strip height (px) at RESOURCE_CARD_WIDTH_PX, per type — derived from the
 * measured header aspect: stripHeightPx = renderedCardWidth / headerAspect = renderedCardWidth
 * *.
 */
export const STRIP_HEIGHT_PX: Record<ResourceType, number> = {
  crystal: RESOURCE_CARD_WIDTH_PX * (HEADER_PX.crystal.height / HEADER_PX.crystal.width),
  gas: RESOURCE_CARD_WIDTH_PX * (HEADER_PX.gas.height / HEADER_PX.gas.width),
}

// Compact summary-panel field geometry. Pure helpers used by ResourceSummaryPanel — every
// number/overlay position is DERIVED from a MEASURED asset aspect (asserted in
// scripts/assetDimensions.test.ts), never an inline pixel literal, the same way STRIP_HEIGHT_PX
// is above.

/** Measured blank crystal/gas card dimensions (resources/{crystal,gas}-blank.png). Same
 *  widths, DIFFERENT heights (208 vs 223) — the per-type field aspect must be derived. */
export const RESOURCE_BLANK_ASSET_PX: Record<ResourceType, { width: number; height: number }> = {
  crystal: { width: 592, height: 208 },
  gas: { width: 592, height: 223 },
}

/** Rendered height (px) of a crystal/gas summary field at a given rendered width, from the
 *  measured blank-card aspect (per type — crystal and gas differ). */
export function resourceFieldHeightPx(type: ResourceType, widthPx: number): number {
  const px = RESOURCE_BLANK_ASSET_PX[type]
  return widthPx * (px.height / px.width)
}

/** Overlay anchor x-fractions (of field width) for a crystal/gas summary field: the worker
 *  symbol + placed-count sit on the LEFT, the value number on the RIGHT (matching
 *  resource-overview.png). Symmetric about the field center so both read as insets. */
export const RESOURCE_FIELD_ANCHORS = {
  worker: 0.22, // left cluster: worker symbol + placed count
  value: 0.78, // right: the resource value number
}

// Shared by both the compact summary panel (one badge per type, reduced from however many cards
// of that type exist) and the resource detail modal (one badge per card, exact state).

/**
 * Severity ranking used to reduce several same-type cards down to the single worst state the
 * compact panel has room to show — `'NONE' < 'PARTIALLY_DEPLETED' < 'FULLY_DEPLETED'`.
 */
const DEPLETION_SEVERITY: Record<ResourceDepletionState, number> = {
  NONE: 0,
  PARTIALLY_DEPLETED: 1,
  FULLY_DEPLETED: 2,
}

/**
 * The worst depletion state among the local player's own (non-`isDefault`, i.e. real per-planet)
 * cards of `type` — `'NONE'` when there are none or none are depleted.
 */
export function worstDepletionOfType(
  cards: readonly ResourceCardState[],
  type: ResourceType,
): ResourceDepletionState {
  let worst: ResourceDepletionState = 'NONE'
  for (const c of cards) {
    if (c.isDefault || c.type !== type) continue
    const state = c.depletionState ?? 'NONE'
    if (DEPLETION_SEVERITY[state] > DEPLETION_SEVERITY[worst]) worst = state
  }
  return worst
}

/** Short, human label for a depletion state — `undefined` for `'NONE'`/`undefined` (nothing to
 *  show), so every caller's "only render a badge when this is defined" check is the same
 *  additive-only pattern `classifyStaging`'s force-mine hint already uses. */
export function depletionLabel(state: ResourceDepletionState | undefined): string | undefined {
  switch (state ?? 'NONE') {
    case 'PARTIALLY_DEPLETED':
      return 'Partially depleted'
    case 'FULLY_DEPLETED':
      return 'Fully depleted'
    default:
      return undefined
  }
}
