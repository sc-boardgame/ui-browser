import type { Command, Frame, PlayerId } from 'sc-console/core'
import { tidyConsoleLine } from './eventLogText'

/** What the action bar says above its buttons. */
export interface ActionPrompt {
  title: string
  sub?: string
}

/** Titles for the plain "carry on" commands, by the command that offers the way out. */
const PROMPT: Readonly<Record<string, ActionPrompt>> = {
  PassMobilizeStep: { title: 'Move your units', sub: 'Drag units and transports.' },
  DrawResearchCombatCards: { title: 'Research' },
  PassResearchStep: { title: 'Buy technology', sub: 'Pick it in the Inventory.' },
  DeclineEventCards: {
    title: 'Play an event card',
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
  DrawResearchCombatCards: { primary: true },
  PassResearchStep: { label: 'Skip' },
  DeclineEventCards: { label: 'Skip' },
  DeclineBasePlacement: { label: 'No base' },
  DeclinePreemptiveAction: { label: 'Skip' },
  DeclineUnexpectedAction: { label: 'Skip' },
}

export function commandButtonText(cmd: Command, fallback: string): ButtonText & { label: string } {
  return { label: tidyConsoleLine(fallback || cmd['@type']), ...BUTTON[cmd['@type']] }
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
        ? `${press} an order to reveal`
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
  if (frame?.['@kind'] === 'BuildFrame' && frame.order.owner === seat) return { title: 'Build' }
  if (
    frame?.['@kind'] === 'ResearchFrame' &&
    frame.step === 'TECHNOLOGY' &&
    frame.order.owner === seat
  )
    return PROMPT.PassResearchStep!
  return null
}
