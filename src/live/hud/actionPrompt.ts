import type { Command, Frame, PlayerId } from 'sc-console/core'
import { tidyConsoleLine } from './eventLogText'

/** What the action bar says above its buttons. */
export interface ActionPrompt {
  title: string
  sub?: string
  /** The turn line already says what this is about, with the planet. */
  inTurnLine?: boolean
}

/** Titles for the plain "carry on" commands, by the command that offers the way out. */
const PROMPT: Readonly<Record<string, ActionPrompt>> = {
  PassMobilizeStep: {
    title: 'Move your units',
    sub: 'Drag units and transports.',
    inTurnLine: true,
  },
  PassDefendMoveUnits: {
    title: 'Move units in',
    sub: 'Drag units to the lit area. The guard token follows.',
    inTurnLine: true,
  },
  DrawResearchCombatCards: { title: 'Research', inTurnLine: true },
  PassResearchStep: {
    title: 'Buy technology',
    sub: 'Pick it in the Inventory.',
    inTurnLine: true,
  },
  DeclineEventCards: {
    title: 'Event cards',
    sub: 'Pick one, or skip.',
  },
  DeclineBasePlacement: { title: 'Place a base?', sub: 'Tap a lit area.' },
  DeclinePreemptiveAction: {
    title: 'Preemptive Action',
    sub: 'Place an extra order.',
  },
  DeclineUnexpectedAction: {
    title: 'Unexpected Action',
    sub: 'Place an extra order.',
  },
  UseProgressiveStrategy: { title: 'Strategy card' },
  UseSpecializedStrategy: { title: 'Strategy card' },
  ChooseSpecialResearchCapability: { title: 'Special order' },
  UseDoubleTime: { title: 'Play Double Time' },
}

interface ButtonText {
  /** Left out where the console's own wording carries a number the player needs. */
  label?: string
  primary?: boolean
}

const BUTTON: Readonly<Record<string, ButtonText>> = {
  PassMobilizeStep: { label: 'Done', primary: true },
  PassDefendMoveUnits: { label: 'Done', primary: true },
  DrawResearchCombatCards: { primary: true },
  PassResearchStep: { label: 'Skip' },
  DeclineEventCards: { label: 'Skip' },
  DeclineBasePlacement: { label: 'No base' },
  DeclinePreemptiveAction: { label: 'Skip' },
  DeclineUnexpectedAction: { label: 'Skip' },
}

export function commandButtonText(cmd: Command, fallback: string): ButtonText & { label: string } {
  const label = tidyConsoleLine(fallback || cmd['@type']).replace(/^(Draw \d+) combat /, '$1 ')
  return { label, ...BUTTON[cmd['@type']] }
}

/** The first command in `PROMPT`'s order that is on offer names the bar. */
export function promptFor(
  commands: readonly Command[],
  endingDrawsEventCard = false,
): ActionPrompt | null {
  const offered = new Set(commands.map((c) => c['@type'] as string))
  const type = Object.keys(PROMPT).find((t) => offered.has(t))
  if (!type) return null
  if (type === 'PassMobilizeStep' && endingDrawsEventCard)
    return { ...PROMPT[type]!, sub: 'Move a unit, or you draw an Event card.' }
  return PROMPT[type]!
}

/** The steps you answer in the Inventory. */
export function inventoryPromptFor(
  frame: Frame | undefined,
  seat: PlayerId | null,
): ActionPrompt | null {
  if (frame?.['@kind'] === 'BuildFrame' && frame.order.owner === seat)
    return { title: 'Build', inTurnLine: true }
  if (
    frame?.['@kind'] === 'ResearchFrame' &&
    frame.step === 'TECHNOLOGY' &&
    frame.order.owner === seat
  )
    return PROMPT.PassResearchStep!
  return null
}
