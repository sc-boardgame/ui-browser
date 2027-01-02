import { formatEvent } from 'sc-console/core'
import type { CatalogIndex, RedactedEvent } from 'sc-console/core'

export interface EventLogText {
  /** Whose event it is, for the badge; null when it belongs to nobody. */
  player: string | null
  text: string
}

/** Bookkeeping the phase strip, the turn line or the open screen already shows. */
const SILENT: ReadonlySet<string> = new Set([
  'ExecutionTurnAdvanced',
  'BuildStepAdvanced',
  'ResearchStepAdvanced',
  'RegroupingStepAdvanced',
  'SetupStepAdvanced',
  'BattleStepAdvanced',
  'BattleSideAwaited',
  'SplashTriggerCredited',
  'SkirmishTargetChoiceAwaited',
  'CancelReplacementAwaited',
  'EndOfDestroyUnitsCasualtyAwaited',
  'CloakWithdrawalAwaited',
  'StartOfBattleForcedDestroyResolved',
  'EventDeckAssembled',
  'EventCardsRevealedToOwner',
  'BuildingStarted',
  'MobilizationStarted',
  'ResearchStarted',
  'PlanningTurnsDropped',
  'RegroupingDecisionsDropped',
  'UndoPointSet',
  'UndoPointsCleared',
  'FactionChoiceMoved',
])

const ORDER_NAME: Record<string, string> = {
  BUILD: 'Build',
  MOBILIZE: 'Mobilize',
  RESEARCH: 'Research',
  STAR: 'Star',
  DEFEND: 'Defend',
}

/** Unwraps the engine's boxed numbers (`{ value: 2 }`, `{ intValue: 2 }`) as well as plain ones. */
function numberIn(v: unknown): number | null {
  if (typeof v === 'number') return v
  if (v && typeof v === 'object')
    return Object.values(v).find((x): x is number => typeof x === 'number') ?? null
  return null
}

/** Who acted: the field is `player` or `owner`, or the owner inside an id. */
function actorOf(ev: RedactedEvent): string | null {
  for (const key of ['player', 'owner'] as const) {
    if (typeof ev[key] === 'string') return ev[key]
  }
  for (const key of ['order', 'unit', 'base', 'transport'] as const) {
    const id = ev[key] as { owner?: unknown } | null | undefined
    if (typeof id?.owner === 'string') return id.owner
  }
  return null
}

/** The console's one-line wording, turned into a sentence a player reads: no enum names, no
 *  zero-based areas or skirmishes, no "worker(s)". */
export function tidyConsoleLine(line: string): string {
  const tidy = line
    .replace(/^you's\b/, 'your')
    .replace(/^you is\b/, 'you are')
    .replace(/ — paid: .*$/, '')
    .replace(
      /^Execution phase began — first to act: (.*)$/,
      'The execution phase began, $1 goes first',
    )
    .replace(
      /^Planning phase began — (.*) goes first \(\d+ order placement\(s\) scheduled\)/,
      'The planning phase began, $1 goes first',
    )
    .replace(/^Regrouping phase began(?: — )?/, (m) =>
      m.endsWith(' ') ? 'The regrouping phase began, ' : 'The regrouping phase began',
    )
    .replace(/(?:\/a(?:rea )?| area )(\d+)/g, (_m, n: string) => ` area ${Number(n) + 1}`)
    .replace(/\bskirmish (\d+)\b/g, (_m, n: string) => `skirmish ${Number(n) + 1}`)
    .replace(
      /(?<!\d)(\d+) ([\w-]+(?: [\w-]+)?)\(s\)/g,
      (_m, n: string, noun: string) => `${n} ${noun}${n === '1' ? '' : 's'}`,
    )
    .replace(/ #\d+/g, '')
    .replace(/\b(?!II+\b|EMP\b)[A-Z]{2,}(?:_[A-Z]+)*\b/g, (word) => {
      const lower = word.toLowerCase().replaceAll('_', ' ')
      return ORDER_NAME[word] ?? lower
    })
  return tidy.charAt(0).toUpperCase() + tidy.slice(1)
}

/** What the event log says about one event, or null for the ones it leaves out. */
export function eventLogText(
  event: RedactedEvent,
  { viewer, catalog }: { viewer: string | null; catalog?: CatalogIndex },
): EventLogText | null {
  const type = event['@kind']
  if (SILENT.has(type) || (type === 'ExtraEventCardExecutionChanged' && !event.available))
    return null
  const player = actorOf(event)
  const who = player === null ? 'Somebody' : player === viewer ? 'You' : player
  const planet =
    typeof event.planet === 'string' ? (catalog?.planetName(event.planet) ?? event.planet) : null

  if (type === 'OrderPlaced' && planet)
    return { player, text: `${who} placed an order on ${planet}` }
  if (type === 'OrderRevealed' && planet) {
    const order = event.order as { type?: string; special?: boolean } | undefined
    const name = ORDER_NAME[String(event.type ?? order?.type)]
    if (name) {
      const special = (event.special ?? order?.special) === true ? 'special ' : ''
      return { player, text: `${who} revealed a ${special}${name} order on ${planet}` }
    }
  }
  // "Returned" alone reads like units retreating from there.
  if (type === 'OrderReturned' && planet)
    return {
      player,
      text: `${who} took ${player === viewer ? 'your' : 'their'} order token back from ${planet}`,
    }
  if (type === 'StartOfBattleForcedDestroyChoiceAwaited') {
    const loser = event.abilityOwner === 'ATTACKER' ? 'defender' : 'attacker'
    return { player, text: `The ${loser} must choose a unit to lose` }
  }
  if (type === 'ExcessUnitLossPending') {
    const side = event.side === 'ATTACKER' ? 'attacker' : 'defender'
    const count = numberIn(event.requiredCount) ?? 1
    const lost = count === 1 ? 'a unit' : `${count} units`
    return { player, text: `Too many units in the area: the ${side} must choose ${lost} to lose` }
  }
  if (type === 'GuardTokenDiscardedForHealthBonus') {
    const bonus = numberIn((event.bonus as { healthBonus?: unknown } | null)?.healthBonus)
    return {
      player,
      text: `${who} spent a guard token${bonus === null ? '' : ` for +${bonus} health`}`,
    }
  }
  const line = tidyConsoleLine(formatEvent(event, { viewer, catalog }))
  // A name keeps the spelling its player chose.
  const named = player !== null && line.toLowerCase().startsWith(player.toLowerCase())
  return { player, text: named ? player + line.slice(player.length) : line }
}
