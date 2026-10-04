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
 *  - **composed** — a card the server never offers bare because its commit needs a mandatory
 *    resolution (`extraChoice: 'mandatory'`, Storage Facilities). While another of my cards IS
 *    offered (so the roster awaits me and the legal cache is current) it is choosable too, and its
 *    editor (`LeadershipResolutionEditor.tsx`, beside Commit) composes that resolution;
 *  - **committed** — my own committed card, visible to me alone until the whole roster reveals.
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
export const HINT_TOKEN_SPLIT =
  'Choose how its resource tokens split between mineral and gas beside the Commit button, then commit.'
export const HINT_OPTIONAL_POWERS =
  'Its powers are optional — set them beside the Commit button, or commit as is to decline them.'
export const HINT_CHOOSE_TARGET = 'Choose its target beside the Commit button, then commit.'
export const HINT_NOT_OFFERED = 'Not offered by the server right now.'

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
        : hintFor(card, state)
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

function hintFor(card: LeadershipCardModel, state: LeadershipCardState): string | undefined {
  switch (state) {
    case 'unavailable':
      return HINT_NOT_OFFERED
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

// ── The in-card editors' drafts (`LeadershipResolutionEditor.tsx`) ───────────────────────────

/** Emperor Arcturus I's editor, as the player is filling it in. `''` = a planet slot not picked. */
export interface ArcturusEditorState {
  pickPlanets: boolean
  planets: [string, string]
  newFirstPlayer: string | null
}

export const EMPTY_ARCTURUS: ArcturusEditorState = {
  pickPlanets: false,
  planets: ['', ''],
  newFirstPlayer: null,
}

/** The draft the editor describes, or `null` while it is incomplete (planet pick on, but not two
 *  different planets) — Commit stays disabled until then. Declining both powers is a valid draft. */
export function arcturusDraftOf(state: ArcturusEditorState): LeadershipResolutionDraft | null {
  if (!state.pickPlanets)
    return { kind: 'arcturus', planets: null, newFirstPlayer: state.newFirstPlayer }
  const [a, b] = state.planets
  if (a === '' || b === '' || a === b) return null
  return { kind: 'arcturus', planets: [a, b], newFirstPlayer: state.newFirstPlayer }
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
  if (card.extraChoice === 'optional') return arcturusDraftOf(arcturus)
  return undefined
}
