/**
 * Pure grouping/stacking layout helper for the resource-card panel (Iteration 2, docs
 * .../iteration2/04-resources-and-faction-ui.md §2). `groupResources` partitions the
 * local player's resource cards into one row per planet, each row holding a crystal
 * column (left, under `catalog.resourceHeaders.crystal`) and a gas column (right,
 * under `...gas`) per §2.1-2.2. `stackOffset` computes the vertical offset for
 * same-planet same-type multiples, which overlap so only the top resource-field strip
 * of a covered card shows (§2.2/§2.4).
 *
 * Row order is first-appearance order of `planetId` in the input `cards` array —
 * deterministic given a fixed fixture ordering, and the fixture already lists cards
 * planet-by-planet (bhekarro, vyctorv, tarsonis; see 01 §5.2), so this naturally
 * matches the acceptance-list order without needing a second planet-ordering source.
 */
import type { PlanetId, ResourceCardState, ResourceDepletionState, ResourceType } from '../../engine/types'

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

/** On-screen display width of a resource card (px). Resource cards are explicitly
 *  small (docs §1) and exempt from Iteration 2's playfield card-width bump — see
 *  src/hud/common/cardSizes.ts's header comment. */
export const RESOURCE_CARD_WIDTH_PX = 56

/** Detail-view card width (px) — the size `ResourceModal`'s `DetailCard`/`HeaderCard`/
 *  `DetailColumn` actually render at (docs .../iteration3/03 §4.2). Distinct from
 *  `RESOURCE_CARD_WIDTH_PX` above, which is the COMPACT summary panel's (much smaller) card
 *  width; the detail modal is "in detail" and deliberately larger.
 *
 *  [Iteration 6, Stream J2, doc .../iteration6/12-inventory-overlay.md §2.1] Moved here from
 *  `ResourceModal.tsx` (where it used to be a private, unexported constant) so it has exactly
 *  ONE source of truth: `ResourceModal.tsx` still renders at this width, and
 *  `hud/build/buildLayout.ts`'s `RESOURCE_BUILD_PLACEMENT` now derives the Resources modal's own
 *  outer WIDTH from it too (two of these columns side by side, doc 12 §2.1's "set the width from
 *  the two columns plus gaps rather than a guessed vw") — a duplicated literal here would let the
 *  two silently drift apart. */
export const DETAIL_CARD_WIDTH_PX = 116

/** Measured header pixel dimensions (docs .../iteration2/01 §4.6,
 *  scripts/assetDimensions.test.ts) — the two types differ (crystal 592x208, gas
 *  592x223), so the resource-field strip height must be derived per type from the
 *  actual asset, never a single hard-coded literal. */
const HEADER_PX: Record<ResourceType, { width: number; height: number }> = {
  crystal: { width: 592, height: 208 },
  gas: { width: 592, height: 223 },
}

/** Resource-field strip height (px) at RESOURCE_CARD_WIDTH_PX, per type — derived from
 *  the measured header aspect: stripHeightPx = renderedCardWidth / headerAspect =
 *  renderedCardWidth * (headerHeight / headerWidth). Centralized here (rather than a
 *  scattered pixel literal) so a covered same-type card shows only its resource-field
 *  strip (docs §2.4), and so the standalone default headers render at the strip's own
 *  native aspect when displayed at the same card width. */
export const STRIP_HEIGHT_PX: Record<ResourceType, number> = {
  crystal: RESOURCE_CARD_WIDTH_PX * (HEADER_PX.crystal.height / HEADER_PX.crystal.width),
  gas: RESOURCE_CARD_WIDTH_PX * (HEADER_PX.gas.height / HEADER_PX.gas.width),
}

// ---------------------------------------------------------------------------
// Compact summary-panel field geometry (Iteration 3, 03 §3). Pure helpers used by
// ResourceSummaryPanel — every number/overlay position is DERIVED from a MEASURED asset
// aspect (asserted in scripts/assetDimensions.test.ts), never an inline pixel literal, the
// same way STRIP_HEIGHT_PX is above. `groupResources`/`stackOffset` above are now used only
// inside the resource MODAL's detail view (ResourceModal), not the compact panel.
// ---------------------------------------------------------------------------

/** Measured worker-pool strip dimensions (resources/workerpool.png). One wide RGBA image
 *  packing BOTH labelled halves — "Unavailable Workers" (left) and "Worker Pool" (right). */
export const WORKERPOOL_ASSET_PX = { width: 1415, height: 501 }

/** Measured blank crystal/gas card dimensions (resources/{crystal,gas}-blank.png). Same
 *  widths, DIFFERENT heights (208 vs 223) — the per-type field aspect must be derived. */
export const RESOURCE_BLANK_ASSET_PX: Record<ResourceType, { width: number; height: number }> = {
  crystal: { width: 592, height: 208 },
  gas: { width: 592, height: 223 },
}

/** Rendered height (px) of the worker-pool strip at a given rendered width, from the
 *  measured asset aspect (height/width). Keeps the single two-half art un-stretched. */
export function workerPoolHeightPx(widthPx: number): number {
  return widthPx * (WORKERPOOL_ASSET_PX.height / WORKERPOOL_ASSET_PX.width)
}

/** Rendered height (px) of a crystal/gas summary field at a given rendered width, from the
 *  measured blank-card aspect (per type — crystal and gas differ). */
export function resourceFieldHeightPx(type: ResourceType, widthPx: number): number {
  const px = RESOURCE_BLANK_ASSET_PX[type]
  return widthPx * (px.height / px.width)
}

/** The two number overlays sit centered in each half of the worker-pool strip. Centers are
 *  expressed as a fraction of the strip WIDTH: splitting the two-half art down the middle
 *  puts each half-center at the middle of its half (¼ and ¾). Symmetric about 0.5.
 *  (Fine-tuned against the art's actual label positions after a screenshot; the halves are
 *  visually centered, so the geometric split holds.) */
export function workerPoolHalfCenters(): { unavailable: number; available: number } {
  return { unavailable: 0.25, available: 0.75 }
}

/** Overlay anchor x-fractions (of field width) for a crystal/gas summary field: the worker
 *  symbol + placed-count sit on the LEFT, the value number on the RIGHT (matching
 *  resource-overview.png). Symmetric about the field center so both read as insets. */
export const RESOURCE_FIELD_ANCHORS = {
  worker: 0.22, // left cluster: worker symbol + placed count
  value: 0.78, // right: the resource value number
}

/**
 * Iteration 3.1 fix pass, item 3: within `resources/workerpool.png` the "Unavailable
 * Workers" panel (left half) is INSET from the top of the image — the art reserves the
 * top ~31% of the frame as empty backdrop above that panel, while the "Worker Pool" panel
 * (right half) fills the frame's full height. So the unavailable-workers content sits
 * lower, proportionally, than the worker-pool content (see
 * docs/agents/tasks/iteration3/resource-overview.png, where the two badges are visibly
 * offset). Measured against the actual asset: the unavailable panel's visible band is
 * roughly [0.31, 1.0] of the image height, so its content center sits ~0.15 of the strip
 * height BELOW the image's vertical center (0.5) that the worker-pool number already uses.
 * Expressed as a fraction of the strip's RENDERED height (like every other geometry helper
 * here) so it scales with the field instead of being a fixed pixel literal. Only the
 * unavailable number moves; the worker-pool number stays at the vertical center. */
export const UNAVAILABLE_WORKER_Y_OFFSET_FRACTION = 0.15

/** Downward offset (px) for the "Unavailable Workers" number, at a given rendered
 *  worker-pool strip height — see `UNAVAILABLE_WORKER_Y_OFFSET_FRACTION`. */
export function unavailableWorkerYOffsetPx(stripHeightPx: number): number {
  return stripHeightPx * UNAVAILABLE_WORKER_Y_OFFSET_FRACTION
}

// ---------------------------------------------------------------------------
// Depletion indicators (sc-boardgame/ui-browser#9) — until this fix, depletion was communicated
// ONLY implicitly, by which jpg `resourceArtManifest.ts` picked (the `_depleted` variant, baked-in
// banner). Shared by both the compact summary panel (one badge per type, reduced from however
// many cards of that type exist) and the resource detail modal (one badge per card, exact state).
// ---------------------------------------------------------------------------

/** Severity ranking used to reduce several same-type cards down to the single worst state the
 *  compact panel has room to show — `'NONE' < 'PARTIALLY_DEPLETED' < 'FULLY_DEPLETED'`. */
const DEPLETION_SEVERITY: Record<ResourceDepletionState, number> = {
  NONE: 0,
  PARTIALLY_DEPLETED: 1,
  FULLY_DEPLETED: 2,
}

/** The worst depletion state among the local player's own (non-`isDefault`, i.e. real per-planet)
 *  cards of `type` — `'NONE'` when there are none or none are depleted. A permanent resource
 *  (`isDefault: true`) never depletes (RES-BG-060) so it's excluded regardless of `type`, matching
 *  `classifyStaging`'s own "isDefault stands in for permanent" convention
 *  (`live/paymentClassification.ts`). Used by `ResourceSummaryPanel`, which aggregates by type and
 *  has no room to show every card's own state individually. */
export function worstDepletionOfType(cards: readonly ResourceCardState[], type: ResourceType): ResourceDepletionState {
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
