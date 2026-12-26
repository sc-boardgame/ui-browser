/**
 * eventCardTrayVisibility — the R5/R6 pure policy behind `hud/event/EventCardTray.tsx`. Mirrors
 * `commandsAreaVisibility`'s pure-policy/untested-component split: every decision about WHEN the
 * tray's row and toggle appear lives in this file, testable with no DOM, so the component itself
 * only switches on this module's output.
 * - `'rowWithToggle'` — the row shows, WITH the toggle above it: the phase is open, nothing is
 *   selected, and the player has not hidden it.
 * 2. {@link eventCardTrayToggleVisible} — is the TOGGLE ITSELF on screen.
 */
import type { CardId } from '../../engine/types'

export type EventCardTrayVisibility = 'absent' | 'row' | 'rowWithToggle'

export function eventCardTrayVisibility(
  phaseOpen: boolean,
  selectedCardId: CardId | null,
  trayHidden: boolean,
): EventCardTrayVisibility {
  if (!phaseOpen) return 'absent'
  if (selectedCardId !== null) return 'row'
  return trayHidden ? 'absent' : 'rowWithToggle'
}

/**
 * R5/R6's toggle-only rule — see this file's header, point 2. Independent of `trayHidden` on
 * purpose: the toggle is the ONE way back from `trayHidden === true`, so hiding must never also
 * hide the toggle itself.
 */
export function eventCardTrayToggleVisible(
  phaseOpen: boolean,
  selectedCardId: CardId | null,
): boolean {
  return phaseOpen && selectedCardId === null
}
