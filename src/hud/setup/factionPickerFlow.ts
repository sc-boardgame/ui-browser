/**
 * factionPickerFlow — the Setup picker's mode, focus and status decisions, as pure functions.
 * `FactionPicker.tsx` composes inputs and renders; every decision worth a test lives here (hookup
 * guide §4.4). No React, no store, no `sc-console/core`.
 */
import type { Faction, SetupStep, Stage } from '../../engine/types'
import type { FactionCardModel } from './factionPickerModel'

/**
 * Which of its two surfaces the picker shows. `'leadership'` exactly when an open roster says so,
 * or when the Setup step IS the Brood War Stage I choice (`SET-BW-075`).
 *
 * **The roster is the load-bearing input, not the step.** It is the engine's own statement that a
 * choice is open, it carries which stage is being chosen, and it is the ONLY signal available for
 * the Stage II/III choices: those run at Regrouping's `CHOOSE_LEADERSHIP_CARDS` step
 * (`REGR-BW-107`), where there is no `SetupStep` at all and `step` is `null`. The step check is
 * kept beside it as belt and braces for the one case it covers — a Setup frame whose roster a
 * client has not seen yet.
 *
 * Everything at or before `CHOOSE_FACTIONS`, including the zero-agency steps that flash past, is
 * `'faction'` — a BASE game never sees `'leadership'` because the engine never opens a roster.
 */
export type PickerMode = 'faction' | 'leadership'

export function pickerMode(step: SetupStep | null, hasOpenLeadershipRoster: boolean): PickerMode {
  if (hasOpenLeadershipRoster || step === 'CHOOSE_STAGE_I_LEADERSHIP_CARDS') return 'leadership'
  return 'faction'
}

/**
 * Which faction the detail pane shows when the player hasn't pointed at one: keep `current` if it
 * is still a faction on the roster, else the first faction I could choose right now, else the
 * first still-untaken one, else the first card. Never `null` for a non-empty roster — the detail
 * pane is the whole point of the layout, so it always has something to show; only an empty roster
 * (which `factionCardModels` never produces) yields `null`.
 */
export function defaultFocusedFaction(
  models: readonly FactionCardModel[],
  current: Faction | null,
): Faction | null {
  if (current !== null && models.some((m) => m.faction === current)) return current
  return (
    models.find((m) => m.choosable)?.faction ??
    models.find((m) => m.takenBy === undefined)?.faction ??
    models[0]?.faction ??
    null
  )
}

/** The faction surface's header status — copy spelled once, for the component and its tests. */
export interface PickerStatus {
  /** Short, in the header pill. */
  label: string
  /** One sentence under the title. */
  detail: string
  /** Whether the local player can act right now (drives the pill's accent). */
  active: boolean
}

export const FACTION_STATUS_YOUR_TURN: PickerStatus = {
  label: 'Your pick',
  detail: 'Pick a faction to see its leader, ability and starting forces, then confirm below.',
  active: true,
}
export const FACTION_STATUS_WAITING: PickerStatus = {
  label: 'Waiting',
  detail: 'Another player is choosing — browse the factions meanwhile.',
  active: false,
}

/** `myTurn` is `choosable.size > 0` — decision D1's presence-only turn signal, computed by the
 *  caller exactly as before; this only maps it to copy. Says "another player", never a name: the
 *  frame carries no current-chooser field (docs §14.1), and a guessed name would be a lie. */
export function factionStatus(myTurn: boolean): PickerStatus {
  return myTurn ? FACTION_STATUS_YOUR_TURN : FACTION_STATUS_WAITING
}

/** The leadership surface's own title, which is also the `aria-label` the picker dialog announces
 *  — spelled once, here with the rest of the picker's copy, so the surface and the dialog around it
 *  can never name different stages. The stage is the roster's (`LeadershipChoiceInfo.stage`): the
 *  same surface serves the Stage I choice at Setup and the Stage II/III ones at Regrouping. */
export function leadershipSelectTitle(stage: Stage): string {
  return `Choose your Stage ${stage} Leadership card`
}

export const LEADERSHIP_STATUS_CHOOSE: PickerStatus = {
  label: 'Your pick',
  detail:
    'Your choice stays secret until every player has committed; all cards are then revealed together.',
  active: true,
}

/** After my commit: names how many seats are still choosing — a count, never a name (see above). */
export function leadershipStatusCommitted(stillChoosing: number): PickerStatus {
  const detail =
    stillChoosing === 1
      ? 'Committed. Waiting for 1 more player to choose…'
      : `Committed. Waiting for ${stillChoosing} more players to choose…`
  return { label: 'Committed', detail, active: false }
}

/** The roster is open but does not await me and I have not committed (a seat the engine deferred,
 *  or a legal cache still catching up) — honest, actionless copy. */
export const LEADERSHIP_STATUS_WAITING: PickerStatus = {
  label: 'Waiting',
  detail: 'Waiting for the other players to choose their Leadership cards…',
  active: false,
}

/** The label of the primary action button in faction mode. */
export function factionActionLabel(model: FactionCardModel | null, myTurn: boolean): string {
  if (model === null) return 'Pick a faction'
  if (model.takenBy !== undefined) return `Taken by ${model.takenBy}`
  if (!myTurn) return 'Waiting for another player…'
  // My turn, untaken, yet not offered — the engine offers every unclaimed faction on your turn, so
  // this is only ever a legal cache mid-refresh; say so rather than promise a submit that would go
  // nowhere (`handleFactionCardClick` finds no candidate and does nothing).
  if (!model.choosable) return 'Not available right now'
  return `Play as ${model.leaderName}`
}
