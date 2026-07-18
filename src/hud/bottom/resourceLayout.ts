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
import type { PlanetId, ResourceCardState, ResourceType } from '../../engine/types'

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
