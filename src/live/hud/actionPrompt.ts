import type { Command, Frame, PlayerId } from 'sc-console/core'
import { tidyConsoleLine } from './eventLogText'

/** What the action bar says above its buttons. */
export interface ActionPrompt {
  title: string
  sub?: string
}

/** Titles for the plain "carry on" commands, by the command that offers the way out. */
const PROMPT: Readonly<Record<string, ActionPrompt>> = {
  PassMobilizeStep: { title: 'Move your units', sub: 'Drag units and transports on the map.' },
  DrawResearchCombatCards: { title: 'Draw combat cards' },
  PassResearchStep: { title: 'Buy technology', sub: 'Pick it in the Inventory.' },
  DeclineEventCards: {
    title: 'Play an event card',
    sub: 'Pick a card to see what it does, or skip.',
  },
  DeclineBasePlacement: { title: 'Place your base here?', sub: 'Tap a lit area to place it.' },
  DeclinePreemptiveAction: {
    title: 'Preemptive Action',
    sub: 'Tap a planet to place an extra order.',
  },
  DeclineUnexpectedAction: {
    title: 'Unexpected Action',
    sub: 'Tap a planet to place an extra order.',
  },
  UseProgressiveStrategy: { title: 'Use your strategy card' },
  UseSpecializedStrategy: { title: 'Use your strategy card' },
  ChooseSpecialResearchCapability: { title: 'Use your special order' },
  UseDoubleTime: { title: 'Play Double Time' },
}

interface ButtonText {
  label: string
  primary?: boolean
}

const BUTTON: Readonly<Record<string, ButtonText>> = {
  PassMobilizeStep: { label: 'Finish mobilizing', primary: true },
  DrawResearchCombatCards: { label: 'Draw combat cards', primary: true },
  PassResearchStep: { label: 'Skip' },
  DeclineEventCards: { label: 'Skip' },
  DeclineBasePlacement: { label: 'No base' },
  DeclinePreemptiveAction: { label: 'Skip' },
  DeclineUnexpectedAction: { label: 'Skip' },
}

export function commandButtonText(cmd: Command, fallback: string): ButtonText {
  return BUTTON[cmd['@type']] ?? { label: tidyConsoleLine(fallback || cmd['@type']) }
}

/** The first command in `PROMPT`'s order that is on offer names the bar. */
export function promptFor(commands: readonly Command[]): ActionPrompt | null {
  const offered = new Set(commands.map((c) => c['@type'] as string))
  const type = Object.keys(PROMPT).find((t) => offered.has(t))
  return type ? PROMPT[type]! : null
}

/** What to do when the answer is a press on the map, so there is no button to show. */
export function mapPrompt(
  frame: Frame | undefined,
  seat: PlayerId | null,
  touch: boolean,
): string | null {
  const press = touch ? 'Tap' : 'Click'
  switch (frame?.['@kind']) {
    case 'PlanningFrame':
      return frame.pending[0] === seat ? `${press} a planet to place an order` : null
    case 'ExecutionFrame':
      return frame.current === seat && frame.revealed === null
        ? `${press} one of your order stacks to reveal it`
        : null
    default:
      return null
  }
}

/** The steps you answer in the Inventory. */
export function inventoryPromptFor(
  frame: Frame | undefined,
  seat: PlayerId | null,
): ActionPrompt | null {
  if (frame?.['@kind'] === 'BuildFrame' && frame.order.owner === seat)
    return { title: 'You are building', sub: 'Pick what to build in the Inventory.' }
  if (
    frame?.['@kind'] === 'ResearchFrame' &&
    frame.step === 'TECHNOLOGY' &&
    frame.order.owner === seat
  )
    return PROMPT.PassResearchStep!
  return null
}
