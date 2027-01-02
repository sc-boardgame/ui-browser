/**
 * factionPickerModel — the WHOLE faction-picker's logic. Pure: `(catalog, view, choosable) ->
 * FactionCardModel[]`. No React, no I/O, and no `sc-console/core` import — `hud/` may never
 * reach that package directly; everything this needs is already on the hand-authored
 * `engine/types.ts` UI `Catalog`/`PlayerView` shapes Stream 0 projected.
 *
 * Card order is FIXED and race-grouped — `FACTION_CARD_ORDER` below — and is never re-derived
 * from availability: a card must not move under the cursor when another player takes one.
 */
import type { Catalog, Faction, PlayerView, Race, ScenarioSummary } from '../../engine/types'
import { unitDefId } from '../../engine/types'
import type { Faction as StateFaction } from '../../state/factions'
import {
  FACTION_COLOR_BY_FACTION,
  RACE_BY_SLUG,
  SLUG_BY_FACTION,
  factionFromHeroArt,
} from '../../state/factions'
import { FACTION_COPY, shieldsText } from './factionCopy'

/**
 * Fixed, race-grouped card order: `MENGSK, RAYNOR | OVERMIND, KERRIGAN | TASSADAR, ALDARIS` —
 * the `Faction` union's own declaration order reordered by race, NOT a sort by availability.
 * `factionCardModels` below always returns entries in exactly this order.
 */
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
  /** `undefined` ⇒ render the `[PLACEHOLDER]` block — never a broken `<img>`. */
  portraitUrl: string | undefined
  /** Grouped-and-counted roster (`2x Marine, 1x Wraith`), catalog/printed order.
   *  `undefined` ⇒ the running catalog carried no `startingForces` at all (a stub/mock catalog) —
   *  the honest absence, never a guessed `[]`. */
  startingUnits: { name: string; count: number }[] | undefined
  startingWorkers: number | undefined
  startingTransports: number | undefined
  /**
   * The `PlayerId` who has taken this faction, or `undefined` — decision D2: derived from
   * `view.players`, never from the (empty-for-everyone-but-the-chooser) legal set.
   */
  takenBy: string | undefined
  /** A legal `ChooseFaction` exists for this faction AND nobody has taken it yet. */
  choosable: boolean
  /**
   * `FACTION_COLOR_BY_FACTION[faction]` (`state/factions.ts`) — see this iteration's README for
   * why this reuses the existing seat/token colour table rather than a new `FACTION_ACCENT` one.
   */
  accent: string
}

/**
 * `/assets/portraits/<slug>.jpg` for `faction`, or `undefined` if the shared slug table (Gap 4)
 * carries no entry for it — the honest-absence case hookup guide §1.4 requires (never a guessed
 * path).
 */
export function portraitUrlForFaction(faction: Faction): string | undefined {
  const slug = SLUG_BY_FACTION[faction as StateFaction]
  return slug ? `/assets/portraits/${slug}.jpg` : undefined
}

/**
 * Groups a faction's raw starting-unit roster (`FactionStartingForces.units` — catalog/printed
 * order, one raw `UnitDefId` string per unit, duplicates repeated) into `{name, count}` rows,
 * preserving first-occurrence order (`2x Marine, 1x Wraith`, never re-sorted alphabetically).
 */
export function groupStartingUnits(
  ids: readonly string[],
  catalog: Catalog,
): { name: string; count: number }[] {
  const order: string[] = []
  const counts = new Map<string, number>()
  for (const raw of ids) {
    const name = catalog.units[unitDefId(raw)]?.name ?? raw
    if (!counts.has(name)) order.push(name)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return order.map((name) => ({ name, count: counts.get(name)! }))
}

/** `view.players` -> the `PlayerId` who has taken `faction`, or `undefined`. */
function takenByFor(faction: Faction, view: PlayerView): string | undefined {
  for (const player of view.players) {
    if (!player.heroArt) continue
    if (factionFromHeroArt(player.heroArt) === (faction as StateFaction)) return player.id
  }
  return undefined
}

/**
 * `(catalog, view, choosable) -> FactionCardModel[]`, one entry per faction (in a scenario: per
 * faction in it), in
 * `FACTION_CARD_ORDER` — doc 02 §4's whole picker logic, all of it here so `FactionCard.tsx`
 * stays pure presentation.
 */
export function factionCardModels(
  catalog: Catalog,
  view: PlayerView,
  choosable: ReadonlySet<Faction>,
  scenario: ScenarioSummary | null = null,
): FactionCardModel[] {
  const inGame = FACTION_CARD_ORDER.filter((f) => !scenario || scenario.factions.includes(f))
  return inGame.map((faction) => {
    const copy = FACTION_COPY[faction as StateFaction]
    const forces = catalog.startingForces?.[faction]
    const takenBy = takenByFor(faction, view)
    const race = RACE_BY_SLUG[SLUG_BY_FACTION[faction as StateFaction]]
    const draw = catalog.defendingDraw
    return {
      faction,
      race,
      leaderName: copy.leaderName,
      blurb: copy.blurb,
      ability: draw && race === 'protoss' ? shieldsText(draw.protoss, draw.others) : copy.ability,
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
