/**
 * eventCardTrayVisibility — the R5/R6 pure policy behind `hud/event/EventCardTray.tsx` (iteration
 * 11, doc `.../iteration11/04-milestones.md` §2 M2). Mirrors `commandsAreaVisibility`'s
 * pure-policy/untested-component split (`12-live-map.md:701-703`): every decision about WHEN the
 * tray's row and toggle appear lives in this file, testable with no DOM, so the component itself
 * only switches on this module's output.
 *
 * TWO independent facts, both computed here rather than scattered across the component — see the
 * DESIGN NOTE below for why they are two functions rather than one four-valued one:
 *
 * 1. {@link eventCardTrayVisibility} — is the CARD ROW itself on screen. Exactly three outcomes,
 *    matching this milestone's own literal signature (`04-milestones.md` §2 M2):
 *      - `'absent'`       — no cards to show. Either the phase is not open at all, OR it IS open,
 *                            nothing is selected, and the player has hidden the row (R5). Both
 *                            collapse to the same answer from the ROW's own point of view — see
 *                            `eventCardTrayToggleVisible` for how the component still shows a
 *                            toggle in the second case.
 *      - `'row'`          — the row shows, with NO toggle: a card is selected (R6 — the "play an
 *                            event card?" decision is no longer pending, so there is nothing left
 *                            to show or hide; `trayHidden` is irrelevant once selected, because the
 *                            selected/enlarged card must stay visible regardless of any prior hide).
 *      - `'rowWithToggle'` — the row shows, WITH the toggle above it: the phase is open, nothing is
 *                            selected, and the player has not hidden it.
 *
 * 2. {@link eventCardTrayToggleVisible} — is the TOGGLE ITSELF on screen. Exactly R5/R6's own
 *    words, restated as code: *"the toggle renders iff the phase is open and nothing has been
 *    selected"* (`04-milestones.md` §2 M2) — independent of `trayHidden` on purpose: a toggle that
 *    the hide action could ALSO hide would have no way back.
 *
 * DESIGN NOTE — why two functions, not one four-valued enum. This milestone's own signature names
 * exactly three outcomes: `'absent' | 'row' | 'rowWithToggle'`. `05-testing.md` §3's M2 entry
 * separately describes a fourth rendered state in prose — "open + hidden → the toggle alone" — a
 * combination (phase open, nothing selected, row hidden) that is genuinely "toggle: yes, row: no,"
 * matching neither `'row'` (which the same doc's own words tie to "no toggle") nor a `'rowWithToggle'`
 * that literally shows both. Given the fixed three-value signature is the more specific, more
 * authoritative source (repeated verbatim in this milestone's own brief), this module resolves the
 * tension by treating "the toggle alone" as a description of RENDERED PIXELS, produced by
 * combining this function's `'absent'` (no row) with the SEPARATE, always-available
 * `eventCardTrayToggleVisible` (toggle: yes) — never as a proposal for a fourth enum member.
 * Splitting the toggle's condition into its own one-line function keeps BOTH rules colocated in
 * this one file, each with its own truth-table test, so a future change to either (Q7's
 * alternative R6 reading, or a different R5 toggle lifetime) is still "one line plus one test row"
 * — the module's whole reason to exist. See `eventCardPlayStore.ts`'s header for the placement
 * correction this same milestone made to `01-architecture.md` — unrelated to this design note, but
 * recorded there rather than here since it's about WHERE the component lives, not WHEN it shows.
 *
 * `trayHidden` resetting to `false` on every closed→open phase transition (R5/R6: "a hide never
 * leaks into the next round") is `EventCardTray.tsx`'s own effect — a store-transition lifecycle
 * concern, not a per-render policy question this module answers.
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

/** R5/R6's toggle-only rule — see this file's header, point 2. Independent of `trayHidden` on
 *  purpose: the toggle is the ONE way back from `trayHidden === true`, so hiding must never also
 *  hide the toggle itself. */
export function eventCardTrayToggleVisible(phaseOpen: boolean, selectedCardId: CardId | null): boolean {
  return phaseOpen && selectedCardId === null
}
