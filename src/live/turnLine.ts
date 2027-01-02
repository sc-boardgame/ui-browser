import { UNPLAYED_OVERMIND, victoryExplanation } from 'sc-console/core'
import type { Frame } from 'sc-console/core'
import type { Phase, PlayerSummary } from '../engine/types'

/** Whose move it is and what they are doing, for the line under the phase strip. */
export interface TurnLine {
  /** Whose colour and badge the line carries; null when it is about everybody. */
  player: PlayerSummary | null
  mine: boolean
  /** "Your turn", a player's name, or a heading such as "Setup". */
  who: string
  text: string
}

export interface TurnLineInput {
  phase: Phase
  players: readonly PlayerSummary[]
  localPlayerId: string | null
  /** "Your turn" would not say which of the player's seats it is. */
  severalSeats: boolean
  /** The frame on top of the engine's flow stack; null in the sample game. */
  frame: Frame | null
  /** That frame's order counts as a special (golden) one. */
  isSpecial: boolean
  planetName: (enginePlanetId: string) => string
  touch: boolean
}

const BUILD_STEP: Record<string, string> = {
  UNITS: 'units',
  UPGRADES: 'upgrades',
  BASE: 'base',
}
const RESEARCH_STEP: Record<string, string> = {
  COMBAT_CARDS: 'draw cards',
  TECHNOLOGY: 'buy technology',
  SPECIAL_CAPABILITY: 'use the special order',
}
/** [you, somebody else] for the steps where one player moves at a time. */
const SETUP_STEP: Record<string, [string, string]> = {
  CHOOSE_FACTIONS: ['choose a faction', 'is choosing a faction'],
  PLACE_PLANETS_ROUND_1: ['place a planet', 'is placing a planet'],
  PLACE_PLANETS_ROUND_2: ['place a planet', 'is placing a planet'],
  PLACE_PLANETS_ROUND_3: ['place a planet', 'is placing a planet'],
  PLACE_Z_AXIS_ROUTES: ['place a Z-axis route', 'is placing a Z-axis route'],
  PLACE_STARTING_FORCES: ['place your starting forces', 'is placing their starting forces'],
}
const REGROUPING_STEP: Record<string, string> = {
  CHOOSE_LEADERSHIP_CARDS: 'Choosing Leadership cards',
  PLAY_EVENT_CARDS: 'Playing event cards',
  DISCARD_COMBAT_CARDS: 'Discarding cards',
}
const BATTLE_STEP: Record<string, string> = {
  START_OF_BATTLE_ABILITIES: 'abilities',
  ESTABLISH_SKIRMISHES: 'pairing units',
  ASSIGN_SUPPORT: 'assigning support',
  PLACE_COMBAT_CARDS: 'placing cards',
  RESOLVE_SKIRMISHES: 'resolving skirmishes',
  RESOLVE_SPLASH_DAMAGE: 'splash damage',
  RESOLVE_RETREATS: 'retreating',
}

export function ordersLeft(n: number): string {
  return `${n} ${n === 1 ? 'order' : 'orders'} left`
}

export function turnLine({
  phase,
  players,
  localPlayerId,
  severalSeats,
  frame,
  isSpecial,
  planetName,
  touch,
}: TurnLineInput): TurnLine | null {
  const byId = (id: string | null | undefined) => players.find((p) => p.id === id) ?? null
  const line = (player: PlayerSummary | null, you: string, they: string): TurnLine | null => {
    if (!player) return null
    const mine = player.id === localPlayerId
    // The server finishes for whoever gave up.
    if (player.out === 'forfeited') {
      return { player, mine: false, who: mine ? 'You' : player.name, text: 'gave up' }
    }
    const yours =
      player.id === UNPLAYED_OVERMIND ? 'As the Overmind' : severalSeats ? player.name : 'Your turn'
    return { player, mine, who: mine ? yours : player.name, text: mine ? you : they }
  }
  const heading = (who: string, text: string): TurnLine => ({
    player: null,
    mine: false,
    who,
    text,
  })
  const press = touch ? 'tap' : 'click'
  const active =
    players.find((p) => p.isActive && p.id === localPlayerId) ??
    players.find((p) => p.isActive) ??
    null

  const special = isSpecial ? 'special ' : ''
  const bySpecial = isSpecial ? ' (special)' : ''

  switch (frame?.['@kind']) {
    case 'SetupFrame': {
      const step = SETUP_STEP[frame.step]
      if (frame.step === 'CHOOSE_STAGE_I_LEADERSHIP_CARDS')
        return heading('Everyone', 'is choosing a Leadership card')
      if (frame.step === 'CHOOSE_SCENARIO_EVENT_CARDS')
        return heading('Everyone', 'is choosing Event cards')
      const force = frame.pendingStartingForces?.[0]
      if (force) {
        const what = frame.pendingBaseDecision ? 'base' : 'forces'
        const planet = planetName(force.force.planet)
        return line(
          byId(force.player),
          `place your ${what} on ${planet}`,
          `is placing their ${what} on ${planet}`,
        )
      }
      return step ? line(active, step[0], step[1]) : null
    }
    case 'BuildFrame': {
      const planet = planetName(frame.planet)
      const step = BUILD_STEP[frame.step] ?? 'units'
      return line(
        byId(frame.order.owner),
        `${special}build on ${planet}, ${step}`,
        `is building on ${planet}${bySpecial}`,
      )
    }
    case 'MobilizeFrame': {
      const planet = planetName(frame.planet)
      return line(
        byId(frame.order.owner),
        `${special}mobilize on ${planet}`,
        `is mobilizing on ${planet}${bySpecial}`,
      )
    }
    case 'ResearchFrame': {
      const step = RESEARCH_STEP[frame.step]
      return line(
        byId(frame.order.owner),
        `${special}research${step ? `, ${step}` : ''}`,
        `is researching${bySpecial}`,
      )
    }
    case 'DefendFrame': {
      const planet = planetName(frame.planet)
      return line(byId(frame.player), `defend ${planet}`, `is defending ${planet}`)
    }
    case 'BattleFrame': {
      const step = BATTLE_STEP[frame.step]
      return heading('Battle', `for ${planetName(frame.planet)}${step ? `, ${step}` : ''}`)
    }
    case 'HeroRetaliationFrame':
      return line(
        byId(frame.player),
        'answer for your fallen hero',
        'is answering for a fallen hero',
      )
    case 'RegroupingFrame': {
      const text = REGROUPING_STEP[frame.step]
      if (!text) return null
      return active
        ? line(active, text.toLowerCase(), `is ${text.toLowerCase()}`)
        : heading('Everyone', `is ${text.toLowerCase()}`)
    }
    case 'GameOverFrame': {
      const names = frame.winners.map((id) =>
        id === localPlayerId ? 'You' : (byId(id)?.name ?? id),
      )
      const gaveUp = players
        .filter((p) => p.out === 'forfeited')
        .map((p) => (p.id === localPlayerId ? 'You' : p.name))
      const why =
        frame.resolution['@kind'] === 'Scenario'
          ? `: ${victoryExplanation(frame.resolution)}`
          : frame.resolution['@kind'] === 'Elimination' && gaveUp.length > 0
            ? `. ${gaveUp.join(', ')} gave up`
            : ''
      return heading(names.length > 1 ? 'Winners' : 'Winner', names.join(', ') + why)
    }
  }

  if (frame?.['@kind'] === 'PlanningFrame') {
    if (frame.pendingPreemptiveActionChoices.length > 0)
      return line(active, 'use Preemptive Action or skip it', 'may use Preemptive Action')
    if (frame.pending.length === 0 && frame.pendingUnexpectedActionChoices.length > 0)
      return line(active, 'use Unexpected Action or skip it', 'may use Unexpected Action')
    if (frame.pending.length === 0 && frame.pendingOrderStackRotationChoices.length > 0)
      return line(active, 'rearrange an order stack or skip it', 'may rearrange an order stack')
  }
  if (frame?.['@kind'] === 'ExecutionFrame' && frame.pendingOrderRevealReactions.length > 0)
    return line(active, 'react to the revealed order', 'may react to the revealed order')
  if (phase === 'PLANNING')
    return line(
      active,
      `${press} a planet, ${ordersLeft(active?.ordersRemaining ?? 0)}`,
      'is placing an order',
    )
  if (phase === 'EXECUTION' && frame?.['@kind'] === 'ExecutionFrame' && frame.revealed)
    return line(active, `${press} the revealed order`, 'is deciding on the revealed order')
  if (phase === 'EXECUTION')
    return line(active, `${press} an order to reveal`, 'is choosing an order to reveal')
  return line(active, 'make your choice', 'is choosing')
}
