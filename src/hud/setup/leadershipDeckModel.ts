/**
 * leadershipDeckModel — a faction's printed Leadership cards, as the Setup picker renders them.
 * Pure: `(catalog, faction, stage) -> LeadershipCardModel[] | undefined`. No React, no I/O, and no
 * `sc-console/core` import (`hud/**` may never reach that package — hookup guide §4.1): everything
 * needed is already on the UI `Catalog` shape `projectCatalog.ts` publishes
 * (`Catalog.leadershipCards`, `Catalog.units`).
 *
 * Two consumers, one model: the faction detail's Stage I PREVIEW (any faction, before anyone has
 * chosen — `LEAD-BW-090` allows looking at any deck outside a choice step) and the Stage I CHOICE
 * itself (`leadershipChoiceModel.ts` layers the per-card state on top of this). Both read the same
 * printed facts, so they are resolved once, here.
 */
import type { Catalog, Faction, LeadershipCardInfo, Stage } from '../../engine/types'
import { leadershipCardKey } from '../../engine/types'
import { groupStartingUnits } from './factionPickerModel'

/** The printed traits a card can carry (`LEAD-BW-050`/`070`/`080`), in the order they are shown. */
export type LeadershipTrait = 'specialVictory' | 'hero' | 'staysInPlay'

export interface LeadershipCardModel {
  /** `leadershipCardKey` of the card's id — matches a legal `ChooseLeadershipCard`'s own key. */
  key: string
  faction: Faction
  stage: Stage
  index: number
  name: string
  text: string
  traits: LeadershipTrait[]
  /** Grouped-and-counted roster (`3x Marine, 1x Firebat`), printed order — see
   *  `groupStartingUnits`. `[]` on Stage II/III cards, which carry no roster. */
  startingUnits: { name: string; count: number }[]
  startingWorkers: number
  startingTransports: number
  extraChoice: LeadershipCardInfo['extraChoice']
}

/** Printed label for each trait — UI chrome, spelled once. */
export const LEADERSHIP_TRAIT_LABEL: Record<LeadershipTrait, string> = {
  specialVictory: 'Special Victory',
  hero: 'Hero',
  staysInPlay: 'Stays in play',
}

function traitsOf(card: LeadershipCardInfo): LeadershipTrait[] {
  const traits: LeadershipTrait[] = []
  if (card.specialVictoryTrait) traits.push('specialVictory')
  if (card.heroTrait) traits.push('hero')
  // A Special Victory / Hero card stays in play BY that trait (`LEAD-BW-050`) — saying so again as
  // a third chip would be noise, so the plain "stays in play" chip is only for the cards whose
  // ONLY reason to stay is a printed "Place in your play area".
  if (card.keepInPlayArea && !card.specialVictoryTrait && !card.heroTrait)
    traits.push('staysInPlay')
  return traits
}

/**
 * `faction`'s cards of `stage`, in catalog (printed) order. `undefined` when the running catalog
 * carries no `leadershipCards` map at all (a stub/mock catalog) — the honest absence, the same
 * convention `FactionCardModel.startingUnits` uses; `[]` when the map exists but lists no card for
 * this faction/stage (a partial catalog).
 */
export function leadershipDeck(
  catalog: Catalog,
  faction: Faction,
  stage: Stage,
): LeadershipCardModel[] | undefined {
  const all = catalog.leadershipCards?.[faction]
  if (all === undefined) return undefined
  return all
    .filter((card) => card.stage === stage)
    .map((card) => ({
      key: leadershipCardKey(card),
      faction: card.faction,
      stage: card.stage,
      index: card.index,
      name: card.name,
      text: card.text,
      traits: traitsOf(card),
      startingUnits: groupStartingUnits(card.startingUnits, catalog),
      startingWorkers: card.startingWorkers,
      startingTransports: card.startingTransports,
      extraChoice: card.extraChoice,
    }))
}
