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
 * ## The degraded path — the state that actually ships today
 *
 * `server/.engine-ref` still pins an ancestor of the merged PR (`3298dac`, which predates
 * `270457c`), so `LocalPlayerState.technologyDeck` is `[]` on every live connection right now —
 * not a bug in this repo, the current truth of the wire. This module does not try to distinguish
 * "genuinely empty" (every design purchased or otherwise gone) from "redacted empty" — it cannot,
 * from data alone, and guessing would be exactly the kind of client-side inference the hookup
 * guide's honest-absence rule forbids. Instead: an empty deck is treated as DEGRADED uniformly,
 * `degraded: true` on the returned roster, and the caller (`BuildingModal.tsx`'s
 * `TechnologyInventoryPage`) renders plain copy saying so rather than a filled-in guess.
 *
 * **What degrades, specifically:**
 *  - `owned` (the "In Deck" area, doc 12 §7.3) still shows `playAreaTechnologies` — that field is
 *    NEVER redacted, for any viewer, so it stays exactly as accurate as it always was. Only the
 *    still-in-deck (not yet purchased) portion is missing.
 *  - `available` (the "Available" area) is suppressed ENTIRELY while degraded, not merely
 *    incomplete: `available` is defined as "this faction's printed roster minus what you own", and
 *    with the deck's true contents invisible, computing that difference would show almost the
 *    WHOLE faction roster as "available to research" when in reality most of it is sitting,
 *    hidden, in the player's own deck already. That would be a fabricated list wearing an honest
 *    label — worse than showing nothing.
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
  /** doc 12 §7.3's "In Deck" area: `technologyDeck ∪ playAreaTechnologies`, in that order (deck
   *  entries — purchasable — before play-area entries — already bought). */
  owned: TechnologyRosterEntry[]
  /** doc 12 §7.3's "Available" area: this faction's printed technology roster minus everything in
   *  `owned` above. ALWAYS `[]` while `degraded` — see this module's header. */
  available: TechnologyRosterEntry[]
  /** `true` exactly when `technologyDeck` is absent or empty — today's wire-redacted state (see
   *  this module's header for why this is the only honest signal available, and why `available`
   *  is suppressed rather than partially computed while this is `true`). */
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
 * The Inventory Technology page's whole roster: `owned` (In Deck) + `available` + the `degraded`
 * flag the page's copy branches on. Pure and total — no React, no store access, mirroring
 * `buildAvailability.ts`'s `buildUnitRoster` in shape (real server-provided facts in, a
 * classified roster out, no `legal` involved anywhere — doc 12 §1.1's roster/affordance split
 * applies here exactly as it does on pages 1 and 2).
 *
 * @param faction This player's OWN faction, WIRE-spelled (`'RAYNOR'`, `'MENGSK'`, …) — the exact
 *   key `Catalog.factionTechnologyCardIds` uses. Callers hold a `LeaderSlug`
 *   (`state/factions.ts`) and resolve it via `FACTION_BY_SLUG` before calling; this module takes
 *   the already-resolved string so it needs no `state/**` import of its own.
 * @param technologyDeck The player's own `LocalPlayerState.technologyDeck` — `undefined`
 *   (never projected, e.g. mock mode) is treated identically to an empty array.
 * @param playAreaTechnologies The player's own `LocalPlayerState.playAreaTechnologies` — never
 *   redacted, always a real array.
 */
export function buildTechnologyInventoryRoster(
  catalog: Catalog,
  faction: string,
  technologyDeck: readonly CardId[] | undefined,
  playAreaTechnologies: readonly CardId[],
): TechnologyInventoryRoster {
  const deck = technologyDeck ?? []
  const degraded = deck.length === 0

  const ownedIds = new Set<CardId>([...deck, ...playAreaTechnologies])

  const owned: TechnologyRosterEntry[] = []
  for (const id of deck) {
    const entry = rosterEntry(catalog, id, false)
    if (entry) owned.push(entry)
  }
  for (const id of playAreaTechnologies) {
    const entry = rosterEntry(catalog, id, true)
    if (entry) owned.push(entry)
  }

  const available: TechnologyRosterEntry[] = []
  if (!degraded) {
    for (const id of catalog.factionTechnologyCardIds?.[faction] ?? []) {
      if (ownedIds.has(id)) continue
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
