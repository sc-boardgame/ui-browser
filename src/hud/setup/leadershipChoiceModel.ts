/**
 * leadershipChoiceModel — the WHOLE logic of the Stage I Leadership-card choice surface
 * (`SET-BW-075`, `LEAD-BW-020`): `(deck, choosableKeys, roster) -> LeadershipChoiceCardModel[]`.
 * Pure, so `LeadershipSelect.tsx` stays presentation.
 * - **offered** — the server lists a legal `ChooseLeadershipCard` for this card
 *   (`choosableKeys`);
 * - **composed** — a card the server never offers bare because its commit needs a mandatory
 *   resolution (`extraChoice: 'mandatory'`, Storage Facilities).
 * - **committed** — my own committed card, visible to me alone until the whole roster reveals.
 */
import type { LeadershipChoiceInfo } from '../../live/setupLeadership'
import type { LeadershipResolutionDraft } from '../../live/leadershipResolution'
import type { LeadershipCardModel } from './leadershipDeckModel'
import { leadershipCardKey } from '../../engine/types'

export type LeadershipCardState =
  /** Awaiting me and offered — clicking selects it, Commit submits it. */
  | 'choosable'
  /** My own committed card, held face-down for everyone else until the reveal. */
  | 'committed'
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
export const HINT_TOKEN_SPLIT = 'Split its resource tokens between minerals and gas, then confirm.'
export const HINT_OPTIONAL_POWERS = 'Next, pick your starting planets and the first player.'
export const HINT_CHOOSE_TARGET = 'Choose its target above, then confirm.'
export const HINT_NOT_OFFERED = 'Not offered'
export const HINT_NO_SPECIAL_VICTORY = 'No Special Victory in a Larger Galaxy'

export function leadershipChoiceCards(
  deck: readonly LeadershipCardModel[],
  choosableKeys: ReadonlySet<string>,
  roster: LeadershipChoiceInfo | null,
  /** Cards whose commit is a pick among offered targets (`useLeadershipOfferedChoices`). */
  targetedKeys: ReadonlySet<string> = new Set(),
): LeadershipChoiceCardModel[] {
  const committedKey = roster?.myCommittedCard ? leadershipCardKey(roster.myCommittedCard) : null
  return deck.map((card) => {
    const state = stateOf(card, choosableKeys, roster, committedKey)
    const hint =
      state === 'choosable' && targetedKeys.has(card.key)
        ? HINT_CHOOSE_TARGET
        : hintFor(card, state, roster?.largerGalaxy ?? false)
    return { ...card, state, hint }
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
  // Never offered bare; composable on the card while the legal set shows the roster awaits me.
  const composable =
    card.extraChoice === 'mandatory' && card.gameStartTokens !== undefined && choosableKeys.size > 0
  return composable ? 'choosable' : 'unavailable'
}

function hintFor(
  card: LeadershipCardModel,
  state: LeadershipCardState,
  largerGalaxy: boolean,
): string | undefined {
  switch (state) {
    case 'unavailable':
      return largerGalaxy && card.traits.includes('specialVictory')
        ? HINT_NO_SPECIAL_VICTORY
        : HINT_NOT_OFFERED
    case 'choosable':
      if (card.extraChoice === 'mandatory') return HINT_TOKEN_SPLIT
      return card.extraChoice === 'optional' ? HINT_OPTIONAL_POWERS : undefined
    default:
      return undefined
  }
}

/** How many seats have not committed yet — the number the "waiting" status line names. */
export function seatsStillChoosing(roster: LeadershipChoiceInfo): number {
  return roster.roster.filter((seat) => !seat.committed).length
}

// ── The drafts of the cards that carry a choice ──────────────────────────────────────────────

/** Emperor Arcturus I's choices, as the player is making them: planets in pick order,
 *  and the seat that gets the first-player token (`null` leaves it where it is). */
export interface ArcturusEditorState {
  planets: readonly string[]
  newFirstPlayer: string | null
}

export const EMPTY_ARCTURUS: ArcturusEditorState = { planets: [], newFirstPlayer: null }

/** Picks `id`, or puts it back if it is picked. A pick beyond `picks` replaces the oldest. */
export function toggleStartingPlanet(
  planets: readonly string[],
  id: string,
  picks: number,
): string[] {
  return planets.includes(id) ? planets.filter((p) => p !== id) : [...planets, id].slice(-picks)
}

/** The draft the choices describe, or `null` with only some of the planets picked: it takes all
 *  of them, or none to draw them at random. */
export function arcturusDraftOf(
  state: ArcturusEditorState,
  picks: number,
): LeadershipResolutionDraft | null {
  if (state.planets.length > 0 && state.planets.length < picks) return null
  return {
    kind: 'arcturus',
    planets: state.planets.length === 0 ? null : [...state.planets],
    newFirstPlayer: state.newFirstPlayer,
  }
}

/**
 * The resolution draft Commit sends for `card`: `undefined` for a card that takes none, `null`
 * while its editor is incomplete. `tokenMineral` is Storage Facilities' mineral share. `targeted`
 * says the card's commit is a pick among offered targets, and `targetKey` is the one picked
 * (`null` until the player picks — the first target is never chosen for them).
 */
export function commitDraftFor(
  card: LeadershipCardModel,
  tokenMineral: number,
  arcturus: ArcturusEditorState,
  picks: number,
  targeted = false,
  targetKey: string | null = null,
): LeadershipResolutionDraft | null | undefined {
  if (targeted) return targetKey === null ? null : { kind: 'offered', key: targetKey }
  if (card.extraChoice === 'mandatory') {
    const total = card.gameStartTokens
    if (total === undefined) return null
    const mineral = Math.max(0, Math.min(total, tokenMineral))
    return { kind: 'tokens', mineral, gas: total - mineral }
  }
  if (card.extraChoice === 'optional') return arcturusDraftOf(arcturus, picks)
  return undefined
}
