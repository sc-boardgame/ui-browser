/**
 * setupLeadership — the ONE place the wire's "Choose Stage I Leadership Cards" facts are read
 * and narrowed into the small, `sc-console/core`-free shapes `hud/setup/**` consumes (the exact
 * discipline `setupFrameFlow.ts` established for `SetupFrame.step`/`pendingBaseDecision`: derive
 * a UI-local summary here, never hand a raw frame across the hud/live boundary —
 * `importBoundary.test.ts` forbids `hud/**` from importing `sc-console/core` even as a type).
 */
import { topFrame } from 'sc-console/core'
import type { PendingLeadershipChoice, PlayerView as WirePlayerView } from 'sc-console/core'
import type { Faction, SetupStep, Stage } from '../engine/types'

/** The Brood War-only Setup step the STAGE I choice runs in (`SET-BW-075`). One constant, so the
 *  hooks and the picker's mode decision spell it the same way. Stage II/III have no Setup step of
 *  their own — they open at Regrouping's own {@link CHOOSE_LEADERSHIP_CARDS} step instead. */
export const CHOOSE_STAGE_I_LEADERSHIP_CARDS: SetupStep = 'CHOOSE_STAGE_I_LEADERSHIP_CARDS'

/** The Regrouping step the STAGE II/III choices run in (`REGR-BW-107`) — the Brood War step folded
 *  between `RETRIEVE_WORKERS` and `GAIN_CONQUEST_POINTS`, skipped in the rounds where the stage has
 *  not advanced (`LEAD-BW-030`). Named for the same reason its Setup sibling above is. */
export const CHOOSE_LEADERSHIP_CARDS = 'CHOOSE_LEADERSHIP_CARDS'

/**
 * The open roster on the top frame, or `null` — no frame, a frame kind that carries no roster,
 * or one whose `Optional` the engine left empty (every step but the two the choice runs in).
 */
export function pendingLeadershipChoice(view: WirePlayerView): PendingLeadershipChoice | null {
  const top = topFrame(view)
  if (!top) return null
  if (top['@kind'] !== 'SetupFrame' && top['@kind'] !== 'RegroupingFrame') return null
  // `?? null` tolerates a view from a server that predates the field (an older/stub payload) —
  // an absent Optional and an empty one both read as "no open roster".
  return top.pendingLeadershipChoice ?? null
}

/** The `hud/**`-safe summary of an open roster. */
export interface LeadershipChoiceInfo {
  stage: Stage
  /** The viewer's own `PlayerId` (`view.player`) — which seat of `roster` is "me". */
  viewer: string
  /** Every seat in seating order (`flow.turnOrder`) with whether it has committed — the public
   *  half of the roster, derived from `awaiting`/`deferred` (see the header on redaction). */
  roster: { player: string; committed: boolean }[]
  /** The viewer is on `awaiting` — the server will accept a `ChooseLeadershipCard` from them. */
  awaitingMe: boolean
  /** The viewer's OWN committed card, or `null` while they are still awaiting. Only ever the
   *  viewer's — every other entry is redacted away before the view is sent. */
  myCommittedCard: { faction: Faction; stage: Stage; index: number } | null
  /** The game is played in a Larger Galaxy, where nobody may choose the Special Victory card
   *  (`VAR-BW-185`). */
  largerGalaxy: boolean
}

/** `null` exactly when {@link pendingLeadershipChoice} is. */
export function leadershipChoiceInfo(view: WirePlayerView): LeadershipChoiceInfo | null {
  const pending = pendingLeadershipChoice(view)
  if (!pending) return null
  const awaiting = new Set(pending.awaiting ?? [])
  // `deferred` is Subtle Planning's (BW11) own seam — empty until that Event card lands, but a
  // deferred seat has NOT committed, so it is read honestly rather than assumed empty.
  const deferred = new Set(pending.deferred ?? [])
  const roster = (view.state.flow.turnOrder ?? []).map((player) => ({
    player,
    committed: !awaiting.has(player) && !deferred.has(player),
  }))
  const mine = (pending.committed ?? []).find((entry) => entry.key === view.player)
  return {
    stage: pending.stage,
    viewer: view.player,
    roster,
    awaitingMe: awaiting.has(view.player),
    myCommittedCard: mine
      ? { faction: mine.value.faction, stage: mine.value.stage, index: mine.value.index }
      : null,
    largerGalaxy: view.state.ruleset?.variants?.includes('LARGER_GALAXY') ?? false,
  }
}

/** Whether the running game plays with the Brood War expansion — `GameState.ruleset.broodWar`,
 *  the engine's own switch (`docs/architecture.md §7`), never inferred from catalog contents (the
 *  catalog carries the Leadership card library under BOTH rulesets). `false` when the field is
 *  absent (an older/stub view), so a base-game picker is the default reading of an unknown. */
export function isBroodWarRuleset(view: WirePlayerView): boolean {
  return view.state.ruleset?.broodWar === true
}

/**
 * The viewer's own chosen faction, or `null` while they have not chosen one yet (a seat gets a
 * `players` entry only once it has — the same decision-D2 fact `factionPickerModel.ts` relies on
 * for "taken by").
 */
export function localFaction(view: WirePlayerView): Faction | null {
  const me = (view.state.players ?? []).find((entry) => entry.key === view.player)
  return me?.value.faction ?? null
}
