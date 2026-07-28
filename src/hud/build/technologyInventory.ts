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
 * ## Correction — the In Deck / Available split was backwards (`fix/i6-fix-tech-roster`)
 *
 * M23 built `owned` ("In Deck") as `technologyDeck ∪ playAreaTechnologies` and `available` as the
 * faction's printed roster minus that union. **That is backwards.** The maintainer's own words:
 * *"'In Deck' should only show what was already bought from the technology pile. 'Available'
 * should be what is still in the technology pile, available to be bought."*
 *
 * Reading `rulesEngine` settles what `Player.technologyDeck` actually is, rather than guessing
 * from its name: `SetupDecider.splitFactionDecks` (`SET_BG_090`) partitions this player's ENTIRE
 * `Catalog.factionCardPool` into `technologyDeck` (every `TechnologyCard`) and a combat draw
 * pile — so `technologyDeck` starts as this player's own complete, personal, not-yet-purchased
 * technology pile, not a shared market. `ResearchApplier.applyTechnologyPurchased` then REMOVES
 * the bought `CardId` from `technologyDeck` on every purchase (`ResearchDecider` computes
 * `player.technologyDeck().minusAll(...)`) and adds it to `playAreaTechnologies` (a
 * `PLAY_AREA`-destined purchase) or `combatCardDrawPile` (a `COMBAT_DECK`-destined one).
 * `LegalCommandGenerator` generates every offered `PurchaseTechnology` straight off this same
 * `player.technologyDeck()`. So `technologyDeck` **is** "the technology pile, available to be
 * bought" in the maintainer's own phrasing — literally the set `legal` draws its offers from —
 * and `playAreaTechnologies` **is** "what was already bought from the pile" (the
 * permanent-play-area-effect subset of it; see the residual gap below for the other subset).
 * There is no larger "still exists somewhere, not yet in my deck" pool to diff against —
 * `factionTechnologyCardIds` (the printed faction roster) was the wrong source for "Available"
 * all along, because every design in it is ALREADY in one of this player's own piles from the
 * moment Setup finishes.
 *
 * **The corrected split:**
 *  - `owned` ("In Deck") = `playAreaTechnologies` only — already bought, nothing left to do.
 *  - `available` ("Available") = `technologyDeck` only — still in the pile, purchasable.
 *
 * `faction`/`Catalog.factionTechnologyCardIds` are no longer read by this module at all — the
 * roster no longer needs the printed faction pool, only this player's own two piles.
 *
 * ## The degraded path — the state that actually ships today, and how the fix reshapes it
 *
 * `server/.engine-ref` still pins an ancestor of the merged PR (`3298dac`, which predates
 * `270457c`), so `LocalPlayerState.technologyDeck` is `[]` on every live connection right now —
 * not a bug in this repo, the current truth of the wire. This module does not try to distinguish
 * "genuinely empty" (every design purchased or otherwise gone) from "redacted empty" — it cannot,
 * from data alone, and guessing would be exactly the kind of client-side inference the hookup
 * guide's honest-absence rule forbids. An empty `technologyDeck` is treated as DEGRADED
 * uniformly, `degraded: true` on the returned roster, and the caller (`BuildingModal.tsx`'s
 * `TechnologyInventoryPage`) renders plain copy saying so rather than a filled-in guess.
 *
 * **What degrades, specifically — and this is now the OPPOSITE side from before the fix:**
 *  - `owned` ("In Deck") is `playAreaTechnologies` — that field is NEVER redacted, for any
 *    viewer, so "In Deck" is now accurate on every connection, degraded or not. It no longer has
 *    a degraded state at all.
 *  - `available` ("Available") is `technologyDeck` itself — the exact field that is redacted to
 *    `[]` on today's wire. While degraded, `available` is suppressed ENTIRELY rather than shown
 *    as an (incorrectly) empty list: an honestly-empty `available` reads as "nothing left to buy",
 *    which would be just as fabricated a claim as the old bug's "almost my whole faction roster"
 *    was — both dress up a data gap as a fact. The page shows a plain notice instead.
 *
 * **The exact condition under which `degraded` stops being true on every real connection:** BOTH
 * (a) `server/.engine-ref` re-pins to a `rulesEngine` revision that is a descendant of `270457c`,
 * AND (b) `LocalPlayerState.technologyDeck` keeps being projected from `Player.technologyDeck`
 * (it already is, unconditionally — `projectView.ts`'s `projectLocalPlayer`, no further
 * `ui-browser` change needed). The `ui-console` wire-mirror type (`Player.technologyDeck:
 * CardId[]`) already carries the field today — only its VALUES are empty; no mirror PR is needed.
 *
 * **One residual gap, unaffected by this fix (doc 12 §7.4):** a technology purchased to the
 * `COMBAT_DECK` destination moves to `Player.combatCardDrawPile`, which stays blanked for every
 * viewer by a separate redaction path. That purchase is real and already bought, but it appears
 * in neither `owned` nor `available` — the same gap M23 already documented, now simply restated
 * against `owned`'s corrected source (`playAreaTechnologies`) instead of the old union.
 */
import type { Catalog, CardId, ResourceCost } from '../../engine/types'

/** One tile's worth of roster data — a real `CardId`, its printed name (== `techName`, the
 *  pinned identity `projectCatalog.test.ts`'s `technologyCardIds` tests already assert), its
 *  catalog cost (`undefined` only if the catalog itself doesn't carry one — never guessed), and
 *  whether this specific copy is already in the player's play area (bought) or still in the deck
 *  (not yet bought, still draggable/purchasable). */
export interface TechnologyRosterEntry {
  cardId: CardId
  techName: string
  cost: ResourceCost | undefined
  /** `true` when this copy already sits in `playAreaTechnologies` (bought — nothing left to do
   *  with it here). `false` for a still-in-deck copy, purchasable via the ordinary Research-order
   *  Staging flow this module does not itself build (see `TechnologyTile.tsx`'s `locked` prop). */
  owned: boolean
}

export interface TechnologyInventoryRoster {
  /** doc 12 §7.3's "In Deck" area, corrected: `playAreaTechnologies` only — technologies already
   *  bought from the pile. Every entry here has `owned: true`. NEVER degrades — that field is
   *  never redacted, for any viewer. */
  owned: TechnologyRosterEntry[]
  /** doc 12 §7.3's "Available" area, corrected: `technologyDeck` only — technologies still in the
   *  pile, available to be bought. Every entry here has `owned: false`. ALWAYS `[]` while
   *  `degraded` — see this module's header. */
  available: TechnologyRosterEntry[]
  /** `true` exactly when `technologyDeck` is absent or empty — today's wire-redacted state (see
   *  this module's header for why this is the only honest signal available, and why `available`
   *  is suppressed rather than shown as a false empty list while this is `true`). */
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
function rosterEntry(catalog: Catalog, id: CardId, owned: boolean): TechnologyRosterEntry | undefined {
  const def = catalog.cards[id]
  if (!def) return undefined
  return { cardId: id, techName: def.name, cost: technologyCatalogCost(catalog, id), owned }
}

/**
 * The Inventory Technology page's whole roster: `owned` (In Deck — already bought) + `available`
 * (still in the pile, purchasable) + the `degraded` flag the page's copy branches on. Pure and
 * total — no React, no store access, mirroring `buildAvailability.ts`'s `buildUnitRoster` in shape
 * (real server-provided facts in, a classified roster out, no `legal` involved anywhere — doc 12
 * §1.1's roster/affordance split applies here exactly as it does on pages 1 and 2).
 *
 * No `faction`/`Catalog` faction-pool parameter — see this module's header "Correction" section
 * for why the corrected `available` no longer needs the printed faction roster at all, only this
 * player's own `technologyDeck`.
 *
 * @param technologyDeck The player's own `LocalPlayerState.technologyDeck` — still-in-the-pile,
 *   not-yet-bought technologies. `undefined` (never projected, e.g. mock mode) is treated
 *   identically to an empty array; either shape is indistinguishable from "redacted empty" on
 *   today's wire, hence `degraded`.
 * @param playAreaTechnologies The player's own `LocalPlayerState.playAreaTechnologies` — already
 *   bought. Never redacted, always a real array.
 */
export function buildTechnologyInventoryRoster(
  catalog: Catalog,
  technologyDeck: readonly CardId[] | undefined,
  playAreaTechnologies: readonly CardId[],
): TechnologyInventoryRoster {
  const deck = technologyDeck ?? []
  const degraded = deck.length === 0

  const owned: TechnologyRosterEntry[] = []
  for (const id of playAreaTechnologies) {
    const entry = rosterEntry(catalog, id, true)
    if (entry) owned.push(entry)
  }

  const available: TechnologyRosterEntry[] = []
  if (!degraded) {
    for (const id of deck) {
      const entry = rosterEntry(catalog, id, false)
      if (entry) available.push(entry)
    }
  }

  return { owned, available, degraded }
}

/**
 * Whether one roster entry may be dragged into Staging — doc 12 §1.1.1's rule, extracted as its
 * own pure predicate (mirroring `buildAvailability.ts`'s `inventoryUnitDraggability`) precisely so
 * a future "just add a `legal` check" edit has to widen this signature, which shows up in review.
 * An OWNED (already-purchased) entry has nothing left to buy — not draggable, the technology
 * equivalent of page 2's "Max Level" building. Everything else (still in deck) is draggable
 * UNCONDITIONALLY, exactly like an unlocked unit on page 1: staging is for pre-calculation and
 * never gated on `legal` — only the eventual drop-OUT-of-Staging submit is (unchanged, doc 10 §5).
 */
export function technologyRosterDraggability({ owned }: { owned: boolean }): { draggable: boolean } {
  return { draggable: !owned }
}
