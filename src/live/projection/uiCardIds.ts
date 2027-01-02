/** The one id space of `Catalog.cards`, which holds combat, technology, Event and Leadership cards. */
import type { Faction } from 'sc-console/core'
import type { Stage } from '../../engine/types'

/** Every wire `Faction`, in a stable order. */
export const WIRE_FACTIONS: Faction[] = [
  'RAYNOR',
  'MENGSK',
  'KERRIGAN',
  'OVERMIND',
  'ALDARIS',
  'TASSADAR',
]

/**
 * Wire `EventCardId`s and combat/tech `CardId`s are SEPARATE integer namespaces on the wire (a
 * neutral shared event deck vs. per-player combat/tech cards), but the UI `Catalog.cards` is ONE
 * map keyed by a bare number. Namespace every event card through this single documented mapping
 * so the two never collide in that map.
 */
export const EVENT_CARD_ID_OFFSET = 1_000_000
export function uiEventCardId(wireEventCardId: number): number {
  return EVENT_CARD_ID_OFFSET + wireEventCardId
}

/**
 * The exact inverse of {@link uiEventCardId} — `undefined` for a ui `CardId` that is not in the
 * event-card namespace at all (a combat or technology card), so a caller can never mistake one
 * for the other.
 */
export function wireEventCardId(uiCardId: number): number | undefined {
  return uiCardId >= EVENT_CARD_ID_OFFSET ? uiCardId - EVENT_CARD_ID_OFFSET : undefined
}

/**
 * The ui `CardId` namespace for Brood War Leadership cards — a third, disjoint range beside the
 * raw combat/technology ids (small ints) and `EVENT_CARD_ID_OFFSET`'s event range, so
 * `Catalog.cards` can hold all three families in one map for the shared `<Card>` component.
 */
export const LEADERSHIP_CARD_ID_OFFSET = 2_000_000
const STAGE_ORDINAL: Record<Stage, number> = { I: 0, II: 1, III: 2 }
export function uiLeadershipCardId(faction: Faction, stage: Stage, index: number): number {
  return (
    LEADERSHIP_CARD_ID_OFFSET +
    WIRE_FACTIONS.indexOf(faction) * 100 +
    STAGE_ORDINAL[stage] * 10 +
    index
  )
}
