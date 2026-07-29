/**
 * Resolve a technology's printed NAME to a `CardId` **belonging to the viewer's own faction** —
 * pure, colocated-tested.
 *
 * ## The defect this exists to fix (reported live)
 *
 * *"I am Queen of Blades zerg and when dragging a tech card into the staging area it becomes the
 * Overmind technology card."*
 *
 * `Catalog.technologyCardIds` is a `techName -> CardId` bridge built by `projectCatalog.ts` for
 * exactly one job: giving `<Card>` *some* id to render when all a caller has is a bare `techName`
 * from an offered `PurchaseTechnology`. It resolves to the **lowest** `CardId` sharing that name
 * **across the whole catalog** — and the catalog lays each faction's pool out in blocks, so for
 * every zerg design the Overmind's copy has a lower id than Kerrigan's. A Queen of Blades player
 * therefore saw the Overmind's card face for every technology, everywhere that bridge was the only
 * resolution step: the Staging canvas's parked model, and the offer-driven Technology page's own
 * tiles.
 *
 * That was harmless while technology art was RACE-keyed — both zerg leaders resolved to the same
 * file, so the wrong `CardId` still produced the right image. It stopped being harmless the moment
 * art became per-faction (`13-build-modal.md` §13.28.5): the wrong `CardId` now genuinely means the
 * wrong faction's scan. This module is the other half of that change.
 *
 * ## The resolution order
 *
 * 1. **The viewer's own faction pool** — `Catalog.factionTechnologyCardIds[faction]`, the ids in
 *    that faction's own `factionCardPool` entry. This is the fix: it can only ever return a card
 *    this faction actually prints. Where a design has several printed copies it returns the first,
 *    which is all a name can determine — a caller that knows WHICH copy it means passes the
 *    `CardId` directly and never comes here (`TechnologyTile`'s `cardId` prop, `PlacedItem.
 *    technologyCardId`).
 * 2. **The global name bridge** — `Catalog.technologyCardIds`, i.e. exactly today's behaviour.
 *    Reached only when the faction pool can't answer: mock mode (which projects no pool), an
 *    unrecognized faction, or a design that faction doesn't print. Kept rather than degrading to
 *    "no art at all" because a possibly-wrong-faction card face is still the right DESIGN, and
 *    every call site's alternative is a blank placeholder.
 *
 * Note step 1 deliberately does NOT read `LocalPlayerState.technologyDeck`. The deck would be
 * equally faction-correct, but it is redacted to `[]` on a server pinned before `rulesEngine`
 * `270457c` (see `technologyInventory.ts`'s header), so it cannot be relied on for a fix that has
 * to work on today's wire — and it is no more precise than the pool, since neither can say which
 * of a design's copies a bare name meant.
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
 * can answer — degrade, never guess. `<Card>` renders its placeholder face on `undefined`, which is
 * the honest outcome for a design nothing in the catalog carries.
 *
 * @param faction The viewer's wire `Faction` name (`state/factions.ts`'s `FACTION_BY_SLUG`).
 *   `undefined` skips straight to the global bridge.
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
