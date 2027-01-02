import { playerIdForSide, supportersBySide, viewerBattleSide } from '../../state/combatModel'
import { isCardPlaced } from '../../live/combatCardPlacementLog'
import { skirmishSideKey } from '../../live/skirmishRevealLog'
import type { SkirmishReveal } from '../../live/skirmishRevealLog'
import type { UnitDef } from '../../engine/types'
import type { CombatPairDraftRow } from './combatPairDraftStore'
import type { CombatBattleSide, CombatSide, CombatState, CombatUnit } from './combatTypes'

export interface BoardUnit {
  id: string
  name: string
  destroyed: boolean
  /** The words after "destroyed"; null while it lives, or when the server gave no reason. */
  reason: string | null
}

export interface BoardHalf {
  side: CombatSide
  front: BoardUnit | null
  /** The front unit is only this player's plan so far: its opposite is still missing. */
  planned: boolean
  support: BoardUnit[]
  standardPlaced: boolean
  /** The standard card came unseen from the deck. */
  standardFromDeck: boolean
  /** Who its mind-controlled front unit was taken from: its standard card comes from their deck. */
  deckOf: string | null
  reinforcementPlaced: boolean
  /** Final values, known once the cards are revealed. */
  attack: number | null
  health: number | null
  /** Why its front unit spared the enemy's although its attack was enough. */
  cannotHit: string | null
  /** Lost a cloaked unit that had no area to withdraw to. */
  noRoomToWithdraw: boolean
}

export interface BoardRow {
  row: number
  resolved: boolean
  opponent: BoardHalf
  viewer: BoardHalf
}

export interface BoardInput {
  state: CombatState
  drafts: readonly CombatPairDraftRow[]
  reveals: ReadonlyMap<number, SkirmishReveal>
  placements: ReadonlyMap<string, boolean>
  /** Sides that lost a cloaked unit for want of room (`skirmishSideKey`). */
  trappedCloaks: ReadonlySet<string>
  /** Battle over. Its last skirmish ends together with it, so no frame ever lists that one
   *  as resolved. */
  concluded?: boolean
  unitName: (unitDefId: string) => string
  /** Why a destroyed unit was lost. */
  lossOf?: (unit: CombatUnit) => { reason: string | null; insteadOfFront: boolean }
  /** From the catalog, by the engine's unit type. */
  unitDef?: (unitDefId: string) => UnitDef | undefined
}

/** One entry per skirmish: who fights, who supports, and what the cards made of it. */
export function boardRows({
  state,
  drafts,
  reveals,
  placements,
  trappedCloaks,
  concluded = false,
  unitName,
  lossOf,
  unitDef,
}: BoardInput): BoardRow[] {
  const rightSide: CombatBattleSide = viewerBattleSide(state) ?? 'ATTACKER'
  const leftSide: CombatBattleSide = rightSide === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER'

  const unit = (id: string | null | undefined): BoardUnit | null => {
    const u = id ? state.units[id] : undefined
    if (!u) return null
    const destroyed = u.destroyed === true
    const reason = (destroyed && lossOf?.(u).reason) || null
    return { id: u.id, name: unitName(u.unitDefId), destroyed, reason }
  }

  /** Only what is printed on the unit: a card that takes the ability away lies on the table. */
  const cannotHit = (ownId: string | null, enemyId: string | null): string | null => {
    const defOf = (id: string | null) => {
      const u = id ? state.units[id] : undefined
      return u && unitDef?.(u.unitDefId)
    }
    const hits = defOf(ownId)?.hits
    const type = defOf(enemyId)?.type
    if (!hits || !type || hits.includes(type)) return null
    return `Can't hit ${type === 'FLYING' ? 'flying' : 'ground'} units`
  }

  return state.skirmishes.map((sk, row) => {
    const support = supportersBySide(state, row)
    const reveal = reveals.get(row)
    /** Then the supporter's line says what the enemy in front can't hit. */
    const diedInstead = (side: CombatSide) =>
      support[side].some((u) => u.destroyed === true && lossOf?.(u).insteadOfFront)

    const half = (side: CombatSide, battleSide: CombatBattleSide): BoardHalf => {
      const attacking = battleSide === 'ATTACKER'
      const settled = unit(attacking ? sk.attackerUnit : sk.defenderUnit)
      const draft = drafts[row]
      const planned = settled ? null : unit(attacking ? draft?.attackerUnit : draft?.defenderUnit)
      const cards = attacking ? sk.attackerCards : sk.defenderCards
      const shown = reveal && (attacking ? reveal.attacker : reveal.defender)
      const enemy = reveal && (attacking ? reveal.defender : reveal.attacker)
      const enough = shown && enemy && shown.finalAttack >= enemy.finalHealth
      return {
        side,
        front: settled ?? planned,
        planned: planned !== null,
        support: support[side].map((u) => unit(u.id)!),
        standardPlaced:
          cards.standard !== null ||
          cards.standardFromDeck ||
          shown !== undefined ||
          isCardPlaced(placements, row, battleSide, 'STANDARD'),
        standardFromDeck: cards.standardFromDeck,
        deckOf: (settled && state.units[settled.id]?.stolenFrom) ?? null,
        reinforcementPlaced:
          cards.reinforcement !== null ||
          (shown?.reinforcement ?? null) !== null ||
          isCardPlaced(placements, row, battleSide, 'REINFORCEMENT'),
        attack: shown?.finalAttack ?? null,
        health: shown?.finalHealth ?? null,
        cannotHit:
          enough && !diedInstead(side === 'viewer' ? 'opponent' : 'viewer')
            ? attacking
              ? cannotHit(sk.attackerUnit, sk.defenderUnit)
              : cannotHit(sk.defenderUnit, sk.attackerUnit)
            : null,
        noRoomToWithdraw: trappedCloaks.has(skirmishSideKey(row, battleSide)),
      }
    }

    return {
      row,
      resolved: state.resolvedRows.includes(row) || (concluded && reveal !== undefined),
      opponent: half('opponent', leftSide),
      viewer: half('viewer', rightSide),
    }
  })
}

export interface SupportGroup {
  name: string
  destroyed: boolean
  units: BoardUnit[]
}

/** Units of the same kind share one line. */
export function supportGroups(units: readonly BoardUnit[]): SupportGroup[] {
  const groups: SupportGroup[] = []
  for (const unit of units) {
    const same = groups.find((g) => g.name === unit.name && g.destroyed === unit.destroyed)
    if (same) same.units.push(unit)
    else groups.push({ name: unit.name, destroyed: unit.destroyed, units: [unit] })
  }
  return groups
}

/** Which supporters were destroyed and why, one line for all of a kind that fell the same way. */
export function supportLosses(support: readonly BoardUnit[]): string[] {
  const counts = new Map<string, number>()
  for (const { name, reason } of support) {
    if (!reason) continue
    const line = `${name} destroyed ${reason}`
    counts.set(line, (counts.get(line) ?? 0) + 1)
  }
  return [...counts].map(([line, n]) => (n > 1 ? `${n} × ${line}` : line))
}

/** How many columns a half needs, so that its support takes two or three lines, not a tower. */
export function supportColumns(groupCount: number): number {
  return groupCount <= 2 ? 1 : groupCount <= 4 ? 2 : 3
}

/** How a finished skirmish ended, in words; null while it is still open. */
export function skirmishOutcome({ resolved, opponent, viewer }: BoardRow): string | null {
  if (!resolved) return null
  const lost = [opponent, viewer].filter((h) => h.front?.destroyed)
  if (lost.length === 2) return 'Both destroyed'
  if (lost.length === 1) return `${lost[0]!.front!.name} destroyed`
  const support = [...opponent.support, ...viewer.support].filter((u) => u.destroyed)
  if (support.length === 1) return `${support[0]!.name} destroyed`
  if (support.length > 1) return `${support.length} units destroyed`
  return 'Both survive'
}

/** The battle's four steps as the player sees them; -1 before the first and after the last. */
export const BATTLE_STEPS = ['Pair', 'Support', 'Cards', 'Resolve'] as const
export function battleStepIndex(step: CombatState['step']): number {
  switch (step) {
    case 'ESTABLISH_SKIRMISHES':
      return 0
    case 'ASSIGN_SUPPORT':
      return 1
    case 'PLACE_COMBAT_CARDS':
      return 2
    case 'RESOLVE_SKIRMISHES':
    case 'RESOLVE_SPLASH_DAMAGE':
    case 'RESOLVE_RETREATS':
      return 3
    default:
      return -1
  }
}

export function playerName(
  state: CombatState,
  side: CombatSide,
  players: readonly { id: string; name: string }[],
): string {
  const id = playerIdForSide(state, side)
  return players.find((p) => p.id === id)?.name.trim() || id || 'Opponent'
}
