/** The Inventory's page 3 (Technology) roster + pricing — pure, colocated-tested. */
import type { Catalog, CardId, ResourceCost } from '../../engine/types'

/**
 * One tile's worth of roster data — a real `CardId`, its printed name (== `techName`, the pinned
 * identity `projectCatalog.test.ts`'s `technologyCardIds` tests already assert), and its catalog
 * cost (`undefined` only if the catalog itself doesn't carry one — never guessed).
 */
export interface TechnologyRosterEntry {
  cardId: CardId
  techName: string
  cost: ResourceCost | undefined
}

export interface TechnologyInventoryRoster {
  /** Every technology currently in the player's own `technologyDeck` — the whole page. */
  cards: TechnologyRosterEntry[]
  /** `true` exactly when `technologyDeck` is absent or empty — today's wire-redacted state (see
   *  this module's header for why this is the only honest signal available). */
  degraded: boolean
}

/**
 * A technology's printed cost, by `CardId` — never by name. Trivial once the catalog carries
 * `CardDef.cost` (`engine/types.ts`), but named and exported so `hud/build/` has exactly one
 * place that reads a technology's cost THIS way, mirroring `buildingCost`/`moduleCost` in
 * `buildCost.ts` for their own catalogs.
 */
export function technologyCatalogCost(catalog: Catalog, id: CardId): ResourceCost | undefined {
  return catalog.cards[id]?.cost
}

/** One roster entry, or `undefined` if the catalog doesn't recognize `id` at all — degrades
 *  gracefully (skip, never throw or fabricate a name) per this file's own and every sibling
 *  projection module's convention. */
function rosterEntry(catalog: Catalog, id: CardId): TechnologyRosterEntry | undefined {
  const def = catalog.cards[id]
  if (!def) return undefined
  return { cardId: id, techName: def.name, cost: technologyCatalogCost(catalog, id) }
}

/**
 * The Inventory Technology page's whole roster: every card in the player's own technology deck,
 * plus the `degraded` flag the page's copy branches on. Pure and total — no React, no store
 * access, mirroring `buildAvailability.ts`'s `buildUnitRoster` in shape.
 *
 * Takes only the one pile it reads.
 * @param technologyDeck The player's own `LocalPlayerState.technologyDeck` — still-in-the-pile,
 * not-yet-bought technologies.
 */
export function buildTechnologyInventoryRoster(
  catalog: Catalog,
  technologyDeck: readonly CardId[] | undefined,
): TechnologyInventoryRoster {
  const deck = technologyDeck ?? []
  if (deck.length === 0) return { cards: [], degraded: true }

  const cards: TechnologyRosterEntry[] = []
  for (const id of deck) {
    const entry = rosterEntry(catalog, id)
    if (entry) cards.push(entry)
  }
  return { cards, degraded: false }
}
