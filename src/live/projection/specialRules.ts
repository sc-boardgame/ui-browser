/**
 * What the optional rules and game modes of this game (`Ruleset.variants`, rulebook "VAR-*") mean
 * for the screen: who is on whose team, how many points win, and one line per rule for the menu.
 */
import type { PlayerId, PlayerView as WirePlayerView } from 'sc-console/core'
import type { SpecialRule } from '../../engine/types'
import { playerNameFrom } from '../../state/playerNames'

const variantsOf = (wire: WirePlayerView): readonly string[] => wire.state.ruleset?.variants ?? []

/** Galactic Conquest and Survival have no conquest points: the last one standing wins. */
export function playsForPoints(wire: WirePlayerView): boolean {
  const variants = variantsOf(wire)
  return !variants.includes('GALACTIC_CONQUEST') && !variants.includes('SURVIVAL')
}

/** Everybody on `player`'s side, himself first. Seat `i` of `n` is in team `i % (n / 2)`. */
export function teamOf(wire: WirePlayerView, player: PlayerId): PlayerId[] {
  const seats = wire.state.flow.turnOrder
  const seat = seats.indexOf(player)
  if (seat < 0 || !variantsOf(wire).includes('TEAM_PLAY')) return [player]
  return [player, seats[(seat + seats.length / 2) % seats.length]!]
}

/** Conquest points `player` and his teammate need (`WIN-BG-020`, `WIN-BG-110`, `VAR-BG-140`). */
export function conquestGoal(wire: WirePlayerView, player: PlayerId): number {
  const team = teamOf(wire, player)
  const aldaris = wire.state.players.find((e) => e.value.faction === 'ALDARIS')
  const each = variantsOf(wire).includes('LARGER_GALAXY')
    ? 25
    : aldaris && !team.includes(aldaris.key)
      ? 20
      : 15
  return each * team.length
}

export function specialRules(
  wire: WirePlayerView,
  names: Readonly<Record<string, string>>,
): SpecialRule[] {
  const variants = variantsOf(wire)
  const rules: SpecialRule[] = []
  const add = (variant: string, title: string, text: string) => {
    if (variants.includes(variant)) rules.push({ title, text })
  }
  const name = (id: PlayerId) => (id === wire.player ? 'you' : playerNameFrom(names, id))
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
    'TEAM_PLAY',
    'Team Play',
    `Teams: ${teams}. ` +
      (playsForPoints(wire)
        ? `Your team wins with ${conquestGoal(wire, wire.player)} points together.`
        : 'Teams win together.'),
  )
  add('LARGER_GALAXY', 'Larger Galaxy', 'Three planets each, 25 points to win, no Special Victory.')
  add('RANDOMIZED_FACTIONS', 'Randomized Factions', 'Factions are dealt, not chosen.')
  add('MORE_STARTING_PLANET_TOKENS', 'More Starting Planets', 'Draw three planets, place two.')
  add('NO_LEADERSHIP_CARDS', 'No Leadership Cards', 'Everybody can win by Special Victory.')
  add(
    'DISPOSABLE_SPECIAL_ORDERS',
    'Disposable Special Orders',
    'You may execute any special order by losing its token for good.',
  )
  return rules
}
