/**
 * Resolve a technology's printed NAME to a `CardId` **belonging to the viewer's own faction** —
 * pure, colocated-tested.
 */
import type { CardId } from '../../engine/types'

/** The subset of `Catalog` this resolver reads — structural, so a test can pass a plain object and
 *  a caller can pass the real catalog unchanged. */
export interface TechnologyCardIdSources {
  /** `Catalog.factionTechnologyCardIds` — wire `Faction` name (`'KERRIGAN'`, …) -> that faction's
   *  own technology `CardId`s. Absent in mock mode. */
  factionTechnologyCardIds?: Partial<Record<string, CardId[]>>
  /** `Catalog.technologyCardIds` — the global lowest-id-per-name bridge (step 2). */
  technologyCardIds?: Record<string, CardId>
  /** `Catalog.cards` — only `name` is read, to match a pool id back to the printed name. */
  cards: Readonly<Record<number, { name: string }>>
}

/**
 * `(techName, faction) -> a CardId of that faction's own copy`, or `undefined` when neither step
 * can answer — degrade, never guess. `<Card>` renders its placeholder face on `undefined`, which
 * is the honest outcome for a design nothing in the catalog carries.
 * @param faction The viewer's wire `Faction` name (`state/factions.ts`'s `FACTION_BY_SLUG`).
 */
export function ownTechnologyCardId(
  techName: string,
  faction: string | undefined,
  sources: TechnologyCardIdSources,
): CardId | undefined {
  if (faction) {
    for (const id of sources.factionTechnologyCardIds?.[faction] ?? []) {
      if (sources.cards[id]?.name === techName) return id
    }
  }
  return sources.technologyCardIds?.[techName]
}
