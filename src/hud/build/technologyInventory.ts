/**
 * The Inventory's page 3 (Technology) roster + pricing — pure, colocated-tested (Iteration 6,
 * Stream J6 — doc `.../iteration6/12-inventory-overlay.md` §7, doc
 * `.../iteration6/13-upstream-and-mirror-work.md` §2).
 *
 * ## The un-redaction, and what it makes possible
 *
 * `Player.technologyDeck` used to be redacted to empty for every viewer, including its own owner
 * (`PlayerView.withoutHiddenCards`). `rulesEngine` PR #13 (commit `270457c`, MERGED to
 * `rulesEngine`'s `main`) un-redacts it — every player sees every player's technology deck in
 * full, exactly like `discardPile`/`playAreaTechnologies` already were. That is what makes this
 * module possible: with real `CardId`s in hand, a technology's cost is `Catalog.cards[cardId].
 * cost` (`engine/types.ts`'s `CardDef.cost`) — an EXACT lookup, because a `CardId` names one
 * physical printed design.
 *
 * **This is a genuinely different, and more correct, answer than `live/technologyCost.ts`'s.**
 * That module prices a technology from the OFFERED command's own payment, keyed by `techName` —
 * correct for what it does (there is no other way to price an ACTIVE purchase, because `legal`
 * only ever names a `techName`), but it cannot answer "what does every technology in my deck
 * cost" the way this module can, because it only ever sees what `legal` is offering RIGHT NOW.
 * Doc 13 §2's whole point: a `techName` does not determine a price (the shipped catalog carries
 * two `Cloaking Field` designs at different costs) — pricing by `CardId` is what removes that
 * ambiguity, and it is only possible once the deck itself is visible.
 *
 * ## One roster, not two areas (maintainer request, post-iteration-6)
 *
 * M23 shipped this page as two labelled areas, "In Deck" and "Available"; a later fix
 * (`fix/i6-fix-tech-roster`) corrected which pile fed which. The whole split is now **gone**:
 * *"Remove the separation of 'In Deck' and 'Available' — we only want to display all technology
 * cards that are currently in the technology deck."*
 *
 * So this module reads exactly ONE pile, `Player.technologyDeck`, and returns one flat list.
 * Reading `rulesEngine` confirms that is the right pile to be the whole page:
 * `SetupDecider.splitFactionDecks` (`SET_BG_090`) partitions this player's ENTIRE
 * `Catalog.factionCardPool` into `technologyDeck` (every `TechnologyCard`) and a combat draw pile,
 * so `technologyDeck` starts as this player's own complete, personal, not-yet-purchased technology
 * pile; `ResearchApplier.applyTechnologyPurchased` REMOVES a bought `CardId` from it on every
 * purchase; and `LegalCommandGenerator` generates every offered `PurchaseTechnology` straight off
 * it. `technologyDeck` **is** "the technology pile, available to be bought" — literally the set
 * `legal` draws its offers from — so a card being in this roster and a card being purchasable are
 * the same fact, which is exactly why the second area (and with it the per-entry `owned` flag and
 * the `technologyRosterDraggability` predicate that branched on it) has nothing left to say.
 *
 * `playAreaTechnologies` is no longer read here at all. Already-bought technologies are still
 * shown, in their own dedicated surface — `hud/bottom/TechnologiesInPlay.tsx`'s play-area strip —
 * which is where a bought card belongs; this page is the pile you buy FROM.
 *
 * ## The degraded path — the state that actually ships today
 *
 * `server/.engine-ref` still pins an ancestor of the merged PR (`3298dac`, which predates
 * `270457c`), so `LocalPlayerState.technologyDeck` is `[]` on every live connection right now —
 * not a bug in this repo, the current truth of the wire. This module does not try to distinguish
 * "genuinely empty" (every design purchased or otherwise gone) from "redacted empty" — it cannot,
 * from data alone, and guessing would be exactly the kind of client-side inference the hookup
 * guide's honest-absence rule forbids. An empty `technologyDeck` is treated as DEGRADED uniformly,
 * `degraded: true` on the returned roster, `cards` suppressed entirely rather than rendered as a
 * (falsely) empty grid — an honestly-empty grid reads as "nothing left to buy", which would be
 * just as fabricated a claim as a guessed roster — and the caller
 * (`BuildingModal.tsx`'s `TechnologyInventoryPage`) renders plain copy saying so.
 *
 * **The exact condition under which `degraded` stops being true on every real connection:** BOTH
 * (a) `server/.engine-ref` re-pins to a `rulesEngine` revision that is a descendant of `270457c`,
 * AND (b) `LocalPlayerState.technologyDeck` keeps being projected from `Player.technologyDeck`
 * (it already is, unconditionally — `projectView.ts`'s `projectLocalPlayer`, no further
 * `ui-browser` change needed). The `ui-console` wire-mirror type (`Player.technologyDeck:
 * CardId[]`) already carries the field today — only its VALUES are empty; no mirror PR is needed.
 */
import type { Catalog, CardId, ResourceCost } from '../../engine/types'

/** One tile's worth of roster data — a real `CardId`, its printed name (== `techName`, the
 *  pinned identity `projectCatalog.test.ts`'s `technologyCardIds` tests already assert), and its
 *  catalog cost (`undefined` only if the catalog itself doesn't carry one — never guessed).
 *
 *  No `owned` flag: every entry is a still-in-the-pile, purchasable copy, because
 *  `technologyDeck` is the only pile this roster reads (see the module header). */
export interface TechnologyRosterEntry {
  cardId: CardId
  techName: string
  cost: ResourceCost | undefined
}

export interface TechnologyInventoryRoster {
  /** Every technology currently in the player's own `technologyDeck` — the whole page. ALWAYS
   *  `[]` while `degraded`; see this module's header for why suppressed beats falsely-empty. */
  cards: TechnologyRosterEntry[]
  /** `true` exactly when `technologyDeck` is absent or empty — today's wire-redacted state (see
   *  this module's header for why this is the only honest signal available). */
  degraded: boolean
}

/** A technology's printed cost, by `CardId` — never by name. Trivial once the catalog carries
 *  `CardDef.cost` (`engine/types.ts`), but named and exported so `hud/build/**` has exactly one
 *  place that reads a technology's cost THIS way, mirroring `buildingCost`/`moduleCost` in
 *  `buildCost.ts` for their own catalogs. `undefined` when the catalog has no cost for this id —
 *  render no readout, never a guessed one (this file's own "never guess" rule). */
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
 * access, mirroring `buildAvailability.ts`'s `buildUnitRoster` in shape (real server-provided
 * facts in, a roster out, no `legal` involved anywhere — doc 12 §1.1's roster/affordance split
 * applies here exactly as it does on pages 1 and 2).
 *
 * Takes only the one pile it reads. `playAreaTechnologies` was a second parameter until the
 * two-area split was removed (see the module header) — a caller still holding one should drop it
 * rather than pass it here.
 *
 * @param technologyDeck The player's own `LocalPlayerState.technologyDeck` — still-in-the-pile,
 *   not-yet-bought technologies. `undefined` (never projected, e.g. mock mode) is treated
 *   identically to an empty array; either shape is indistinguishable from "redacted empty" on
 *   today's wire, hence `degraded`.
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
