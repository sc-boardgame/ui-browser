/**
 * setupLeadership — the ONE place the wire's "Choose Stage I Leadership Cards" facts are read and
 * narrowed into the small, `sc-console/core`-free shapes `hud/setup/**` consumes (the exact
 * discipline `setupFrameFlow.ts` established for `SetupFrame.step`/`pendingBaseDecision`: derive a
 * UI-local summary here, never hand a raw frame across the hud/live boundary — `importBoundary
 * .test.ts` forbids `hud/**` from importing `sc-console/core` even as a type).
 *
 * Pure: `(WirePlayerView) -> summary`. No React, no store, no I/O — see the colocated test.
 *
 * ── The wire fact, and the type gap it lives behind ──────────────────────────────────────────
 * `Frame.SetupFrame` (rulesEngine `engine/state/Frame.java`) carries a trailing
 * `Optional<PendingLeadershipChoice> pendingLeadershipChoice` — the open `SET-BW-075` roster:
 * `(stage, committed: Map<PlayerId, LeadershipCardId>, awaiting: Set<PlayerId>, deferred:
 * Set<PlayerId>, resolutions: Map<PlayerId, LeadershipCardResolution>)` (api-reference.md §8.2).
 * The server encodes engine records generically (`OutboundJson`: one key per record component, an
 * `Optional` as its value or `null`, a `Map` as `[{key, value}]` entries), so the field IS on
 * every wire `SetupFrame` — but `sc-console/core`'s hand-mirrored `SetupFrame` TYPE
 * (`model/view.ts`) predates BW3 and does not list it. `WirePendingLeadershipChoice` below is the
 * honest, local statement of that wire shape; `SetupFrameWithLeadership` widens the core type by
 * exactly that one optional field. Nothing here is invented (hookup guide §2.5): every value read
 * is a real record component the engine already publishes, only the TypeScript type lags.
 *
 * ── Redaction, and why "who has committed" is computed from `awaiting` ──────────────────────
 * `PlayerView.withoutHiddenLeadershipChoices` (rulesEngine) blanks every `committed`/`resolutions`
 * entry but the VIEWER's own before the view leaves the server (`LEAD-BW-020`'s secret choice,
 * Decision D3). So `committed` can never answer "who else has committed" — it holds at most my own
 * entry. `awaiting` and `deferred` are public, so a seat that is in neither has committed: that is
 * the only redaction-safe derivation, and it is the one `leadershipChoiceInfo` makes.
 */
import { topFrame } from 'sc-console/core'
import type { LeadershipCardId, PlayerView as WirePlayerView, SetupFrame } from 'sc-console/core'
import type { Faction, SetupStep, Stage } from '../engine/types'

/** The Brood War-only Setup step this module is about (`SET-BW-075`). One constant, so the hooks
 *  and the picker's mode decision spell it the same way. */
export const CHOOSE_STAGE_I_LEADERSHIP_CARDS: SetupStep = 'CHOOSE_STAGE_I_LEADERSHIP_CARDS'

/** Wire form of `engine.state.PendingLeadershipChoice` — see the header for the sourcing. */
export interface WirePendingLeadershipChoice {
  stage: Stage
  /** Redacted to the viewer's own entry (at most one) by the server. */
  committed: { key: string; value: LeadershipCardId }[]
  awaiting: string[]
  /** Subtle Planning's (BW11) own seam — always empty until that Event card lands, but read
   *  honestly rather than assumed empty, since a deferred seat has NOT committed. */
  deferred: string[]
  /** Redacted like `committed`; never read here (the resolution is the engine's to apply). */
  resolutions: { key: string; value: unknown }[]
}

type SetupFrameWithLeadership = SetupFrame & {
  pendingLeadershipChoice?: WirePendingLeadershipChoice | null
}

/** The open Stage I roster on the top `SetupFrame`, or `null` — no frame, a non-Setup frame, or a
 *  Setup frame outside the step (the engine leaves the `Optional` empty there). */
export function pendingLeadershipChoice(view: WirePlayerView): WirePendingLeadershipChoice | null {
  const top = topFrame(view)
  if (!top || top['@kind'] !== 'SetupFrame') return null
  return (top as SetupFrameWithLeadership).pendingLeadershipChoice ?? null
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
