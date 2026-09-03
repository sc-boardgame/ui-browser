/**
 * setupLeadership — the ONE place the wire's "Choose Stage I Leadership Cards" facts are read and
 * narrowed into the small, `sc-console/core`-free shapes `hud/setup/**` consumes (the exact
 * discipline `setupFrameFlow.ts` established for `SetupFrame.step`/`pendingBaseDecision`: derive a
 * UI-local summary here, never hand a raw frame across the hud/live boundary — `importBoundary
 * .test.ts` forbids `hud/**` from importing `sc-console/core` even as a type).
 *
 * Pure: `(WirePlayerView) -> summary`. No React, no store, no I/O — see the colocated test.
 *
 * ── The wire fact ────────────────────────────────────────────────────────────────────────────
 * `Frame.SetupFrame` (rulesEngine `engine/state/Frame.java`) carries a trailing
 * `Optional<PendingLeadershipChoice> pendingLeadershipChoice` — the open `SET-BW-075` roster:
 * `(stage, committed: Map<PlayerId, LeadershipCardId>, awaiting: Set<PlayerId>, deferred:
 * Set<PlayerId>, resolutions: Map<PlayerId, LeadershipCardResolution>)` (api-reference.md §8.2).
 * The server encodes engine records generically (`OutboundJson`: one key per record component, an
 * `Optional` as its value or `null`, a `Map` as `[{key, value}]` entries), and `sc-console/core`
 * mirrors it as `SetupFrame.pendingLeadershipChoice: PendingLeadershipChoice | null`
 * (`model/view.ts`) — the type read here, nothing local. Nothing here is invented (hookup guide
 * §2.5): every value read is a real record component the engine already publishes.
 *
 * ── Redaction, and why "who has committed" is computed from `awaiting` ──────────────────────
 * `PlayerView.withoutHiddenLeadershipChoices` (rulesEngine) blanks every `committed`/`resolutions`
 * entry but the VIEWER's own before the view leaves the server (`LEAD-BW-020`'s secret choice,
 * Decision D3). So `committed` can never answer "who else has committed" — it holds at most my own
 * entry. `awaiting` and `deferred` are public, so a seat that is in neither has committed: that is
 * the only redaction-safe derivation, and it is the one `leadershipChoiceInfo` makes.
 */
import { topFrame } from 'sc-console/core'
import type { PendingLeadershipChoice, PlayerView as WirePlayerView } from 'sc-console/core'
import type { Faction, SetupStep, Stage } from '../engine/types'

/** The Brood War-only Setup step this module is about (`SET-BW-075`). One constant, so the hooks
 *  and the picker's mode decision spell it the same way. */
export const CHOOSE_STAGE_I_LEADERSHIP_CARDS: SetupStep = 'CHOOSE_STAGE_I_LEADERSHIP_CARDS'

/** The open Stage I roster on the top `SetupFrame`, or `null` — no frame, a non-Setup frame, or a
 *  Setup frame outside the step (the engine leaves the `Optional` empty there). */
export function pendingLeadershipChoice(view: WirePlayerView): PendingLeadershipChoice | null {
  const top = topFrame(view)
  if (!top || top['@kind'] !== 'SetupFrame') return null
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
  }
}

/** Whether the running game plays with the Brood War expansion — `GameState.ruleset.broodWar`,
 *  the engine's own switch (`docs/architecture.md §7`), never inferred from catalog contents (the
 *  catalog carries the Leadership card library under BOTH rulesets). `false` when the field is
 *  absent (an older/stub view), so a base-game picker is the default reading of an unknown. */
export function isBroodWarRuleset(view: WirePlayerView): boolean {
  return view.state.ruleset?.broodWar === true
}

/** The viewer's own chosen faction, or `null` while they have not chosen one yet (a seat gets a
 *  `players` entry only once it has — the same decision-D2 fact `factionPickerModel.ts` relies on
 *  for "taken by"). Tolerates a view with no `players`/`turnOrder` table at all (a partial test
 *  fixture) the same way — every reader here answers "nothing known" rather than throwing, per
 *  the projection layer's own never-throw convention. */
export function localFaction(view: WirePlayerView): Faction | null {
  const me = (view.state.players ?? []).find((entry) => entry.key === view.player)
  return me?.value.faction ?? null
}
