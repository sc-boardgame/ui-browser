/**
 * What the optional rules and game modes of this game (`Ruleset.variants`, rulebook "VAR-*") mean
 * for the screen: who is on whose team, how many points win, and one line per rule for the menu.
 */
import { scenarioFactions, scenarioOf, scenarioSideOf, teammateOf } from 'sc-console/core'
import type { CatalogIndex, PlayerId, PlayerView as WirePlayerView } from 'sc-console/core'
import type { ScenarioSummary, SpecialRule } from '../../engine/types'
import { LEADER_NAME_BY_FACTION } from '../../state/factions'
import { playerNameFrom } from '../../state/playerNames'
import { ruleNumbersOf } from '../ruleNumbers'

const variantsOf = (wire: WirePlayerView): readonly string[] => wire.state.ruleset?.variants ?? []

/** Galactic Conquest, Survival and most sides of a scenario have no conquest points. */
export function playsForPoints(wire: WirePlayerView, player: PlayerId): boolean {
  if (scenarioOf(wire)) return scenarioSideOf(wire, player)?.conquestPoints !== undefined
  const variants = variantsOf(wire)
  return !variants.includes('GALACTIC_CONQUEST') && !variants.includes('SURVIVAL')
}

/**
 * How many bases `player` may have in Survival: the `printed` number (`VAR-BW-200`), or three in
 * Faster Survival (`VAR-BW-205`), less those he has lost. `undefined` in every other game.
 */
export function baseLimit(
  wire: WirePlayerView,
  player: PlayerId,
  printed: number | undefined,
): number | undefined {
  const variants = variantsOf(wire)
  if (!variants.includes('SURVIVAL')) return undefined
  const supply = variants.includes('FASTER_SURVIVAL') ? 3 : printed
  const me = wire.state.players.find((p) => p.key === player)?.value
  return supply === undefined ? undefined : supply - (me?.lostComponents?.bases ?? 0)
}

/** Everybody on `player`'s side, himself first. */
export function teamOf(wire: WirePlayerView, player: PlayerId): PlayerId[] {
  const mate = teammateOf(wire, player)
  return mate === undefined ? [player] : [player, mate]
}

/** Conquest points `player` and his teammate need (`WIN-BG-020`, `WIN-BG-110`, `VAR-BG-140`). */
export function conquestGoal(
  wire: WirePlayerView,
  player: PlayerId,
  catalog?: CatalogIndex,
): number {
  const numbers = ruleNumbersOf(catalog)
  const scenarioPoints = scenarioSideOf(wire, player)?.conquestPoints
  if (scenarioPoints !== undefined) return scenarioPoints
  const team = teamOf(wire, player)
  const aldaris = wire.state.players.find((e) => e.value.faction === 'ALDARIS')
  const each = variantsOf(wire).includes('LARGER_GALAXY')
    ? numbers.conquestPointsToWinInLargerGalaxy
    : aldaris && !team.includes(aldaris.key)
      ? numbers.conquestPointsToWinAgainstAldaris
      : numbers.conquestPointsToWin
  return each * team.length
}

export function scenarioSummary(wire: WirePlayerView): ScenarioSummary | null {
  const scenario = scenarioOf(wire)
  if (!scenario) return null
  const factions = scenarioFactions(wire)
  return {
    name: scenario.name,
    factions,
    sides: scenario.sides
      .map((side) => ({
        goal: side.goal,
        factions: side.factions.filter((f) => factions.includes(f)),
      }))
      .filter((side) => side.factions.length > 0),
    rounds: scenario.rounds,
  }
}

const UNDO = [
  'Undo',
  'Take back moves while it is your turn, except those that revealed something hidden.',
] as const

const AI_FACTIONS_LAST = [
  'AIs choose last',
  'AI players choose their factions after everyone else.',
] as const

export function specialRules(
  wire: WirePlayerView,
  names: Readonly<Record<string, string>>,
  catalog?: CatalogIndex,
): SpecialRule[] {
  const variants = variantsOf(wire)
  const rules: SpecialRule[] = []
  const add = (variant: string, title: string, text: string) => {
    if (variants.includes(variant)) rules.push({ title, text })
  }
  const name = (id: PlayerId) => (id === wire.player ? 'you' : playerNameFrom(names, id))
  const scenario = scenarioSummary(wire)
  if (scenario) {
    add('AI_FACTIONS_LAST', ...AI_FACTIONS_LAST)
    add('UNDO', ...UNDO)
    return [
      { title: 'Scenario', text: `${scenario.name}.` },
      ...scenario.sides.map((side) => ({
        title: side.factions.map((f) => LEADER_NAME_BY_FACTION[f]).join(' and '),
        text: side.goal,
      })),
      ...rules,
    ]
  }
  const seats = wire.state.flow.turnOrder
  const teams = seats
    .slice(0, seats.length / 2)
    .map((id) => teamOf(wire, id).map(name).join(' and '))
    .join(', ')

  add('GALACTIC_CONQUEST', 'Galactic Conquest', 'No conquest points. The last one standing wins.')
  add(
    'SURVIVAL',
    'Survival',
    'Without a base you are out, and lost bases never return. The last one standing wins. ' +
      'Conquest areas pay resource tokens.',
  )
  add(
    'FASTER_SURVIVAL',
    'Faster Survival',
    'Three bases each for the entire game, the first one included.',
  )
  add(
    'TEAM_PLAY',
    'Team Play',
    `Teams: ${teams}. ` +
      (playsForPoints(wire, wire.player)
        ? `Your team wins with ${conquestGoal(wire, wire.player, catalog)} points together.`
        : 'Teams win together.'),
  )
  add(
    'TEAMS_CHOOSE_FACTIONS',
    'Teams choose factions',
    'Everyone chooses a faction instead of being dealt one.',
  )
  const pointsToWin = ruleNumbersOf(catalog).conquestPointsToWinInLargerGalaxy
  add(
    'LARGER_GALAXY',
    'Larger Galaxy',
    `Three planets each, ${pointsToWin} points to win, no Special Victory.`,
  )
  add('RANDOMIZED_FACTIONS', 'Randomized Factions', 'Factions are dealt, not chosen.')
  add('MORE_STARTING_PLANET_TOKENS', 'More Starting Planets', 'Draw three planets, place two.')
  add('NO_LEADERSHIP_CARDS', 'No Leadership Cards', 'Everybody can win by Special Victory.')
  add(
    'DISPOSABLE_SPECIAL_ORDERS',
    'Disposable Special Orders',
    'You may execute any special order by losing its token for good.',
  )
  add('AI_FACTIONS_LAST', ...AI_FACTIONS_LAST)
  add('UNDO', ...UNDO)
  return rules
}
