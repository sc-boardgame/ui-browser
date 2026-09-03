/**
 * factionPickerModel — the WHOLE faction-picker's logic (iteration7 doc 02 §4). Pure:
 * `(catalog, view, choosable) -> FactionCardModel[]`. No React, no I/O, and no `sc-console/core`
 * import — `hud/**` may never reach that package directly (hookup guide §4.1); everything this
 * needs is already on the hand-authored `engine/types.ts` UI `Catalog`/`PlayerView` shapes Stream
 * 0 projected (doc 01 §4 Gaps 1-3).
 *
 * Card order is FIXED and race-grouped (doc 02 §1) — `FACTION_CARD_ORDER` below — and is never
 * re-derived from availability: a card must not move under the cursor when another player takes
 * one.
 *
 * Two `Faction` types exist in this codebase with the exact same six literal values: this file's
 * own `engine/types.ts` one (the "hud-safe" one, importable here, and the key space of
 * `Catalog.startingForces`) and `state/factions.ts`'s one (the key space of `SLUG_BY_FACTION`/
 * `FACTION_COLOR_BY_FACTION`/`factionCopy.ts`). Both are aliased on import below — `Faction` stays
 * the engine one (this module's own public vocabulary), `StateFaction` the other — but since a
 * TypeScript literal-string union has no nominal identity, a value of one is usable anywhere the
 * other is expected with no runtime cast; the alias exists solely so both can be imported without
 * a name collision.
 */
import type { Catalog, Faction, PlayerView, Race } from '../../engine/types'
import { unitDefId } from '../../engine/types'
import type { Faction as StateFaction } from '../../state/factions'
import { FACTION_COLOR_BY_FACTION, RACE_BY_SLUG, SLUG_BY_FACTION, factionFromHeroArt } from '../../state/factions'
import { FACTION_COPY } from './factionCopy'

/** Fixed, race-grouped card order (doc 02 §1): `MENGSK, RAYNOR | OVERMIND, KERRIGAN | TASSADAR,
 *  ALDARIS` — the `Faction` union's own declaration order reordered by race, NOT a sort by
 *  availability. `factionCardModels` below always returns entries in exactly this order. */
export const FACTION_CARD_ORDER: readonly Faction[] = [
  'MENGSK',
  'RAYNOR',
  'OVERMIND',
  'KERRIGAN',
  'TASSADAR',
  'ALDARIS',
]

export interface FactionCardModel {
  faction: Faction
  race: Race
  leaderName: string
  blurb: string
  ability: string
  /** `undefined` ⇒ render the `[PLACEHOLDER]` block (hookup guide §1.4) — never a broken `<img>`. */
  portraitUrl: string | undefined
  /** Grouped-and-counted roster (`2x Marine, 1x Wraith`), catalog/printed order.
   *  `undefined` ⇒ the running catalog carried no `startingForces` at all (a stub/mock catalog) —
   *  the honest absence, never a guessed `[]`. */
  startingUnits: { name: string; count: number }[] | undefined
  startingWorkers: number | undefined
  startingTransports: number | undefined
  /** The `PlayerId` who has taken this faction, or `undefined` — decision D2: derived from
   *  `view.players`, never from the (empty-for-everyone-but-the-chooser) legal set. */
  takenBy: string | undefined
  /** A legal `ChooseFaction` exists for this faction AND nobody has taken it yet. The second half
   *  of that AND is the `takenBy !== undefined ⇒ choosable === false` invariant doc 02 §4 asks for
   *  — enforced here by construction, not merely asserted by a test, so a projection mix-up (the
   *  legal cache briefly disagreeing with `view.players` around a re-seed boundary) can never
   *  render a taken card as clickable. */
  choosable: boolean
  /** `FACTION_COLOR_BY_FACTION[faction]` (`state/factions.ts`) — see this iteration's README for
   *  why this reuses the existing seat/token colour table rather than a new `FACTION_ACCENT` one
   *  (plan deviation #1, recorded in the Stream A report). */
  accent: string
}

/**
 * `/assets/portraits/<slug>.jpg` for `faction`, or `undefined` if the shared slug table (Gap 4)
 * carries no entry for it — the honest-absence case hookup guide §1.4 requires (never a guessed
 * path). `SLUG_BY_FACTION` is a total `Record<Faction, LeaderSlug>` today (Stream 0 copied all six
 * portraits), so the `undefined` branch is a defensive one, not currently reachable through
 * `FACTION_CARD_ORDER` — exercised directly in the test with an out-of-domain faction string, the
 * same "never trust the type system to prove a runtime invariant" caution the rest of this
 * codebase takes with unrecognized ids. Reuses `SLUG_BY_FACTION` rather than a second slug table,
 * so a portrait and the hero-art slug can never disagree about a faction's asset directory.
 */
export function portraitUrlForFaction(faction: Faction): string | undefined {
  const slug = SLUG_BY_FACTION[faction as StateFaction]
  return slug ? `/assets/portraits/${slug}.jpg` : undefined
}

/**
 * Groups a faction's raw starting-unit roster (`FactionStartingForces.units` — catalog/printed
 * order, one raw `UnitDefId` string per unit, duplicates repeated) into `{name, count}` rows,
 * preserving first-occurrence order (`2x Marine, 1x Wraith`, never re-sorted alphabetically).
 * Printed names resolve via `Catalog.units[id].name` — the raw wire `UnitDefId` space
 * `FactionStartingForces.units`'s own doc comment (`engine/types.ts`) says to cross-reference,
 * the same way every other unit-id-keyed field in that file already does. An id absent from
 * `catalog.units` (shouldn't happen for a real catalog — see `projectStartingForces`'s doc
 * comment) falls back to the raw id string rather than a guessed label: the id itself is still
 * real data, just not name-resolved. Exported (since the Stage I Leadership cards) because
 * `leadershipDeckModel.ts` groups a card's own printed roster the exact same way — one grouping
 * rule for both places a starting roster is rendered.
 */
export function groupStartingUnits(ids: readonly string[], catalog: Catalog): { name: string; count: number }[] {
  const order: string[] = []
  const counts = new Map<string, number>()
  for (const raw of ids) {
    const name = catalog.units[unitDefId(raw)]?.name ?? raw
    if (!counts.has(name)) order.push(name)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return order.map((name) => ({ name, count: counts.get(name)! }))
}

/**
 * `view.players` -> the `PlayerId` who has taken `faction`, or `undefined` (decision D2, doc 02
 * §4). A seat that has not yet chosen a faction projects with `heroArt === ''`
 * (`projectView.ts`'s players loop) — that must be skipped, never handed to
 * `factionFromHeroArt`, whose empty/unrecognized-input fallback degrades to `DEFAULT_LEADER_SLUG`
 * (Mengsk) and would otherwise misreport every not-yet-chosen seat as having taken Mengsk.
 */
function takenByFor(faction: Faction, view: PlayerView): string | undefined {
  for (const player of view.players) {
    if (!player.heroArt) continue
    if (factionFromHeroArt(player.heroArt) === (faction as StateFaction)) return player.id
  }
  return undefined
}

/**
 * `(catalog, view, choosable) -> FactionCardModel[]`, one entry per faction, in
 * `FACTION_CARD_ORDER` — doc 02 §4's whole picker logic, all of it here so `FactionCard.tsx` stays
 * pure presentation (hookup guide §4.4 — a pure module beats a DOM test).
 *
 * `choosable` arrives as a plain `ReadonlySet<Faction>`, built by `liveReact.ts`'s
 * `useChoosableFactions()` from `matchChooseFaction` — so this module stays free of any
 * bridge/wire import and its own test needs no fake legal set.
 */
export function factionCardModels(
  catalog: Catalog,
  view: PlayerView,
  choosable: ReadonlySet<Faction>,
): FactionCardModel[] {
  return FACTION_CARD_ORDER.map((faction) => {
    const copy = FACTION_COPY[faction as StateFaction]
    const forces = catalog.startingForces?.[faction]
    const takenBy = takenByFor(faction, view)
    return {
      faction,
      race: RACE_BY_SLUG[SLUG_BY_FACTION[faction as StateFaction]],
      leaderName: copy.leaderName,
      blurb: copy.blurb,
      ability: copy.ability,
      portraitUrl: portraitUrlForFaction(faction),
      startingUnits: forces ? groupStartingUnits(forces.units, catalog) : undefined,
      startingWorkers: forces?.workers,
      startingTransports: forces?.transports,
      takenBy,
      choosable: choosable.has(faction) && takenBy === undefined,
      accent: FACTION_COLOR_BY_FACTION[faction as StateFaction],
    }
  })
}
