import { isPhoneSizedViewport } from '../common/phoneViewport'
import {
  COMBAT_HAND_CONFIG,
  combatHandHoverMaxFanSpanPx,
  combatHandMaxFanWidthPx,
} from './combatHandConfig'

/** The narrowest strip of a card that still shows its numbers and takes a fingertip. */
export const HAND_STRIP_STEP_MIN = 46
/** One of the two buttons that move a hand too long to show whole. */
export const HAND_STRIP_BUTTON_PX = 40
export const HAND_STRIP_EDGE_PX = 12
const COMMANDS_SHARE = 0.38
const COMMANDS_MIN_PX = 250
const COMMANDS_MAX_PX = 330
/** Half of the action bar in the middle of a larger window, with a gap. */
const HALF_COMMANDS_PX = 190

export interface HandStrip {
  step: number
  /** Width of the part that shows cards. */
  width: number
  /** How far the cards can be moved. 0 while all of them fit. */
  scrollMax: number
  /** Width of all of it, buttons included. */
  total: number
}

/** Below this a hand is no longer fanned out but moved sideways, on a phone from the start. */
const FAN_STEP_MIN = 34

/**
 * The viewer's hand where a fan would leave too little of each card: always on a phone, elsewhere
 * from about a dozen cards on. The cards overlap as far as they stay readable, and a hand that is
 * longer than its room can be moved sideways. Null while the fan is fine.
 */
export function combatHandStrip(
  count: number,
  windowWidth: number,
  windowHeight: number,
): HandStrip | null {
  const card = COMBAT_HAND_CONFIG.cardWidth
  const phone = isPhoneSizedViewport(windowWidth, windowHeight)
  if (!phone) {
    const spread = combatHandHoverMaxFanSpanPx(windowWidth, windowHeight)
    if (count < 2 || spread / (count - 1) >= FAN_STEP_MIN) return null
  }
  const commands = Math.min(
    COMMANDS_MAX_PX,
    Math.max(COMMANDS_MIN_PX, windowWidth * COMMANDS_SHARE),
  )
  const room = phone
    ? Math.max(card, windowWidth - commands - 2 * HAND_STRIP_EDGE_PX)
    : Math.max(
        combatHandMaxFanWidthPx(windowWidth) + card,
        windowWidth / 2 - HALF_COMMANDS_PX - HAND_STRIP_EDGE_PX,
      )
  if (count <= 1) return { step: 0, width: card, scrollMax: 0, total: card }
  const roomy = card * (1 - COMBAT_HAND_CONFIG.restOverlap)
  const step = Math.min(roomy, (room - card) / (count - 1))
  if (step >= HAND_STRIP_STEP_MIN) {
    const width = step * (count - 1) + card
    return { step, width, scrollMax: 0, total: width }
  }
  const width = Math.max(card, room - 2 * HAND_STRIP_BUTTON_PX)
  const all = HAND_STRIP_STEP_MIN * (count - 1) + card
  return { step: HAND_STRIP_STEP_MIN, width, scrollMax: Math.max(0, all - width), total: room }
}

/** How many cards lie out of sight before and after the part on show. */
export function hiddenCards({ step, scrollMax }: HandStrip, scroll: number): [number, number] {
  if (scrollMax === 0) return [0, 0]
  const hidden = Math.ceil(scrollMax / step)
  if (scroll >= scrollMax) return [hidden, 0]
  const before = Math.min(hidden - 1, Math.round(scroll / step))
  return [before, hidden - before]
}
