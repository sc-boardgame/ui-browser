/**
 * leadershipChoiceModel — the WHOLE logic of the Stage I Leadership-card choice surface
 * (`SET-BW-075`, `LEAD-BW-020`): `(deck, choosableKeys, roster) -> LeadershipChoiceCardModel[]`.
 * Pure, so `LeadershipSelect.tsx` stays presentation (hookup guide §4.4 — a pure module beats a
 * DOM test). Layers a per-card STATE over `leadershipDeckModel.ts`'s printed facts; the two inputs
 * that decide it arrive already narrowed by `live/**` — `choosableKeys` from
 * `useChoosableLeadershipCards()` (the legal set, keyed), `roster` from `useLeadershipChoice()`.
 *
 * Keeps three facts apart, the same way `factionPickerModel.ts` does for factions:
 *  - **offered** — the server lists a legal `ChooseLeadershipCard` for this card (`choosableKeys`);
 *  - **why not offered** — the card's own `extraChoice`, which is the ONLY reason a card of my own
 *    faction/stage that the roster awaits me for can be missing from the legal set while another
 *    of my cards is present: a mandatory resolution the board cannot compose (Storage Facilities);
 *  - **committed** — my own committed card, visible to me alone until the whole roster reveals.
 */
import type { LeadershipChoiceInfo } from '../../live/setupLeadership'
import type { LeadershipCardModel } from './leadershipDeckModel'
import { leadershipCardKey } from '../../engine/types'

export type LeadershipCardState =
  /** Awaiting me and offered — clicking selects it, Commit submits it. */
  | 'choosable'
  /** My own committed card, held face-down for everyone else until the reveal. */
  | 'committed'
  /** Awaiting me, but never offered bare: needs a mandatory `resolution` only the console composes. */
  | 'consoleOnly'
  /** Awaiting me, not offered, and no resolution to blame — the card's mechanic isn't authored yet
   *  (`Rejection.LeadershipCardEffectNotYetAvailable`), or the legal cache is still catching up. */
  | 'unavailable'
  /** Not mine to act on right now: I have committed (some OTHER card), or the roster doesn't await
   *  me, or there is no roster at all (the faction-detail preview). */
  | 'inert'

export interface LeadershipChoiceCardModel extends LeadershipCardModel {
  state: LeadershipCardState
  /** One short line explaining a non-obvious state, or `undefined`. UI chrome, never rule text. */
  hint: string | undefined
}

/** The hints, spelled once so the component and its tests read the SAME strings (the
 *  `setupTurn.ts` `WAITING_FOR_OTHER_PLAYER` convention). */
export const HINT_CONSOLE_ONLY =
  'Needs a resource-token choice the board cannot compose yet — commit this card from the console.'
export const HINT_OPTIONAL_POWERS_DECLINED =
  'Committing here declines its optional powers (choosing starting planets, passing the first-player token) — use the console to exercise them.'
export const HINT_NOT_OFFERED = 'Not offered by the server right now.'

export function leadershipChoiceCards(
  deck: readonly LeadershipCardModel[],
  choosableKeys: ReadonlySet<string>,
  roster: LeadershipChoiceInfo | null,
): LeadershipChoiceCardModel[] {
  const committedKey = roster?.myCommittedCard ? leadershipCardKey(roster.myCommittedCard) : null
  return deck.map((card) => {
    const state = stateOf(card, choosableKeys, roster, committedKey)
    return { ...card, state, hint: hintFor(card, state) }
  })
}

function stateOf(
  card: LeadershipCardModel,
  choosableKeys: ReadonlySet<string>,
  roster: LeadershipChoiceInfo | null,
  committedKey: string | null,
): LeadershipCardState {
  if (committedKey !== null) return card.key === committedKey ? 'committed' : 'inert'
  if (!roster?.awaitingMe) return 'inert'
  if (choosableKeys.has(card.key)) return 'choosable'
  return card.extraChoice === 'mandatory' ? 'consoleOnly' : 'unavailable'
}

function hintFor(card: LeadershipCardModel, state: LeadershipCardState): string | undefined {
  switch (state) {
    case 'consoleOnly':
      return HINT_CONSOLE_ONLY
    case 'unavailable':
      return HINT_NOT_OFFERED
    case 'choosable':
      return card.extraChoice === 'optional' ? HINT_OPTIONAL_POWERS_DECLINED : undefined
    default:
      return undefined
  }
}

/** How many seats have not committed yet — the number the "waiting" status line names. */
export function seatsStillChoosing(roster: LeadershipChoiceInfo): number {
  return roster.roster.filter((seat) => !seat.committed).length
}
