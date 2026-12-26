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

/** Header line of the faction picker: whose move it is, and what is already gone. */
export function factionStatusLine(models: readonly FactionCardModel[], myTurn: boolean): string {
  const taken = models.filter((m) => m.takenBy !== undefined).map((m) => m.leaderName)
  const lead = myTurn
    ? 'Your turn to pick.'
    : 'Another player is choosing. Look at the factions in the meantime.'
  if (taken.length === 0) return lead
  const names =
    taken.length === 1 ? taken[0] : `${taken.slice(0, -1).join(', ')} and ${taken[taken.length - 1]}`
  return `${lead} ${names} ${taken.length === 1 ? 'is' : 'are'} taken.`
}

export interface PickerPrompt {
  title: string
  detail?: string
}

/** Text of the bottom bar for the faction on screen. */
export function factionPrompt(
  model: FactionCardModel,
  myTurn: boolean,
  localPlayerId: string,
): PickerPrompt {
  if (model.takenBy === localPlayerId) {
    return { title: `You play as ${model.leaderName}`, detail: 'Waiting for the other players.' }
  }
  if (model.takenBy !== undefined) {
    return {
      title: `${model.leaderName} is taken by ${model.takenBy}`,
      ...(myTurn ? { detail: 'Pick another faction.' } : {}),
    }
  }
  if (!myTurn) return { title: 'Waiting for another player to pick' }
  if (!model.choosable) {
    return { title: `You can't pick ${model.leaderName} right now`, detail: 'Pick another faction.' }
  }
  return { title: `Play as ${model.leaderName}?`, detail: "You can't change this once you confirm." }
}

/** The heading of the leadership surface, naming the stage actually being committed. */
export function leadershipSelectTitle(stage: Stage): string {
  return `Choose your Stage ${stage} Leadership card`
}

export const LEADERSHIP_SECRET_NOTE =
  'Your choice stays secret until everyone has chosen. All cards are then revealed together.'

export function leadershipWaitingLine(stillChoosing: number): string {
  if (stillChoosing <= 0) return 'Everyone has chosen.'
  return `Waiting for ${stillChoosing} ${stillChoosing === 1 ? 'player' : 'players'} to choose.`
}
