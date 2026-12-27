/**
 * setupTurn — the PURE "can I act in the Setup phase right now, or am I waiting on somebody
 * else?" predicate behind the staging area's *"Waiting for other player…"* veil.
 */
import type { Command, CommandType } from 'sc-console/core'
import type { SetupStep } from '../engine/types'

/**
 * Which command types mean *"I can act"* at each Setup step that has a staging row — a
 * hand-maintained allowlist, on `commandsArea.ts`'s `COMMANDS_AREA_TIERS` precedent, and NOT
 * derived from `COMMAND_SPECS.phase` (which would sweep in every other Setup-phase command
 * regardless of which step actually offers it).
 */
export const SETUP_STEP_ACTIONABLE_COMMANDS: Readonly<
  Partial<Record<SetupStep, readonly CommandType[]>>
> = {
  PLACE_PLANETS_ROUND_1: ['PlacePlanet', 'PlaceBase', 'DeclineBasePlacement'],
  PLACE_PLANETS_ROUND_2: ['PlacePlanet', 'PlaceBase', 'DeclineBasePlacement'],
  PLACE_PLANETS_ROUND_3: ['PlacePlanet', 'PlaceBase', 'DeclineBasePlacement'],
  PLACE_Z_AXIS_ROUTES: ['PlaceZAxisRoute'],
  PLACE_STARTING_FORCES: ['PlaceStartingForces', 'PlaceBase'],
}

/**
 * Whether the viewer can currently issue ANY command this Setup step is about.
 *
 * `legal` is `liveStore.legal` verbatim — `null` while unfetched. A plain presence check: this
 * function never inspects a command's fields, never counts, and never asks whether a particular
 * placement would be accepted. It only asks whether the server is offering anything at all.
 */
export function canActInSetupStep(step: SetupStep, legal: readonly Command[] | null): boolean {
  const types = SETUP_STEP_ACTIONABLE_COMMANDS[step]
  if (!types) return true
  if (legal === null) return true // unfetched ⇒ unknown ⇒ never a veil (fail-open rule 1)
  return legal.some((c) => types.includes(c['@type']))
}

/**
 * Whether the staging area should show its *"Waiting for other player…"* veil — the exact
 * inverse of {@link canActInSetupStep}, named positively so the component reads as what it
 * renders.
 */
export function setupAwaitingOtherPlayer(
  step: SetupStep,
  legal: readonly Command[] | null,
): boolean {
  return !canActInSetupStep(step, legal)
}

/** The veil's copy. UI chrome, not command text, and exported so the component and its tests read
 *  the SAME string — the convention `eventCardPlay.ts`'s `HINT_*`/`LABEL_*` constants set.
 *
 *  Says "other player", never a name: this module cannot know whose turn it is (see the header),
 *  and inventing a name would be the client-side guess the whole module exists to avoid. */
export const WAITING_FOR_OTHER_PLAYER = 'Waiting for another player'

/**
 * ## The one case where "waiting" is a LIE, and what is said instead
 *
 * The veil above claims *"you cannot act right now"*, and every case in this module's header
 * makes that true.
 *
 * It was deliberately console-only (`commandsArea.ts`'s own Brood War block: it needed a Setup
 * area click, "exactly like PlaceBase", which did not exist yet).
 */
export const SETUP_CONSOLE_ONLY_COMMANDS: Readonly<
  Partial<Record<SetupStep, Readonly<Record<string, string>>>>
> = {
  // [sc-boardgame/ui-browser#100] `PlaceInstallation`'s row moved out, exactly as planned above:
  // the owed token now has its own staging tile (`hud/installation/InstallationStaging.tsx`, a
  // drag or a tap on a lit area), and `SetupStaging` steps aside for it while the placement is
  // owed — so this veil is never on screen for that seat at all.
}

/**
 * The veil's copy when the reason it is up is a console-only command legal for THIS seat —
 * `null` when it is not, which is every base-game state and every ordinary Brood War one, so the
 * caller falls back to {@link WAITING_FOR_OTHER_PLAYER} unchanged.
 */
export function setupConsoleOnlyNotice(
  step: SetupStep,
  legal: readonly Command[] | null,
): string | null {
  const table = SETUP_CONSOLE_ONLY_COMMANDS[step]
  if (!table || legal === null) return null
  for (const command of legal) {
    const label = table[command['@type']]
    if (label) return `Your turn: ${label}.`
  }
  return null
}
