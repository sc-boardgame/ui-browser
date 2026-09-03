/**
 * setupTurn.test.ts — the Setup staging area's "can I act right now?" predicate.
 *
 * The four things that can go wrong here, in the order they'd hurt:
 *
 *  1. **the veil appears when the player CAN act** — worst case: the staging area greys out at the
 *     exact moment he has to drag something out of it. The base sub-decision is the sharp edge
 *     (`PlacePlanet` is not legal while you owe a base, but `PlaceBase` is), and it gets its own
 *     named test;
 *  2. **the veil appears on unknown state** — `legal` not yet fetched would otherwise flash it
 *     across every step transition;
 *  3. **the veil never appears**, i.e. the predicate reads some unrelated command as actionable;
 *  4. **a rule creeps in** — the predicate must stay a presence check over `@type` and never
 *     inspect a command's fields, which the "field-free" test pins by handing it commands whose
 *     payloads are nonsense.
 */
import { describe, expect, it } from 'vitest'
import type { Command } from 'sc-console/core'
import {
  SETUP_CONSOLE_ONLY_COMMANDS,
  SETUP_STEP_ACTIONABLE_COMMANDS,
  WAITING_FOR_OTHER_PLAYER,
  canActInSetupStep,
  setupAwaitingOtherPlayer,
  setupConsoleOnlyNotice,
} from './setupTurn'
import type { SetupStep } from '../engine/types'

const cmd = (type: string, rest: Record<string, unknown> = {}): Command =>
  ({ '@type': type, player: 'p1', ...rest }) as unknown as Command

/** The four steps that mount a staging area — `setupStagingModel.ts`'s `STEPS_WITH_STAGING_ROW`. */
const STAGING_STEPS: readonly SetupStep[] = [
  'PLACE_PLANETS_ROUND_1',
  'PLACE_PLANETS_ROUND_2',
  'PLACE_Z_AXIS_ROUTES',
  'PLACE_STARTING_FORCES',
]

describe('the veil shows exactly when nothing this step is about is legal', () => {
  it('waits when the legal set is empty, at every staging step', () => {
    for (const step of STAGING_STEPS) {
      expect(setupAwaitingOtherPlayer(step, []), step).toBe(true)
    }
  })

  it('waits when the only legal commands belong to some other step', () => {
    // A `PlaceZAxisRoute` is no help during planet placement, and vice versa.
    expect(setupAwaitingOtherPlayer('PLACE_PLANETS_ROUND_1', [cmd('PlaceZAxisRoute')])).toBe(true)
    expect(setupAwaitingOtherPlayer('PLACE_Z_AXIS_ROUTES', [cmd('PlacePlanet')])).toBe(true)
    expect(setupAwaitingOtherPlayer('PLACE_STARTING_FORCES', [cmd('PlaceBase')])).toBe(true)
  })

  it('lifts the moment this step\'s own command is offered', () => {
    expect(setupAwaitingOtherPlayer('PLACE_PLANETS_ROUND_1', [cmd('PlacePlanet')])).toBe(false)
    expect(setupAwaitingOtherPlayer('PLACE_PLANETS_ROUND_2', [cmd('PlacePlanet')])).toBe(false)
    expect(setupAwaitingOtherPlayer('PLACE_Z_AXIS_ROUTES', [cmd('PlaceZAxisRoute')])).toBe(false)
    expect(setupAwaitingOtherPlayer('PLACE_STARTING_FORCES', [cmd('PlaceStartingForces')])).toBe(false)
  })

  it('lifts even when the step\'s command is buried among unrelated ones', () => {
    const legal = [cmd('ChooseFaction'), cmd('UseDoubleTime'), cmd('PlacePlanet'), cmd('PassMobilizeStep')]
    expect(setupAwaitingOtherPlayer('PLACE_PLANETS_ROUND_1', legal)).toBe(false)
  })
})

/**
 * The single most likely way this feature ships wrong. `LegalCommandGenerator.legalPlacePlanets`
 * gates on `currentPlanetPlacer`, and a player who has just placed a planet and now owes the base
 * decision is NOT the current placer any more — so no `PlacePlanet` is legal for him. If the table
 * listed only `PlacePlanet`, the staging area would grey out at exactly the moment he has to drag
 * his own base token out of it.
 */
describe('the base sub-decision does NOT count as waiting', () => {
  it('lifts while I owe the base decision, though no PlacePlanet is legal for me', () => {
    for (const step of ['PLACE_PLANETS_ROUND_1', 'PLACE_PLANETS_ROUND_2'] as const) {
      expect(setupAwaitingOtherPlayer(step, [cmd('PlaceBase')]), step).toBe(false)
      expect(setupAwaitingOtherPlayer(step, [cmd('DeclineBasePlacement')]), step).toBe(false)
    }
  })

  // The mirror image: ANOTHER player owes the base decision, which blocks my own PlacePlanet. My
  // legal set is empty and I really am waiting.
  it('waits when someone else owes it, so nothing at all is offered to me', () => {
    expect(setupAwaitingOtherPlayer('PLACE_PLANETS_ROUND_1', [])).toBe(true)
  })
})

describe('unknown state fails OPEN — never a veil', () => {
  it('does not wait while the legal set has never been fetched (null)', () => {
    for (const step of STAGING_STEPS) {
      expect(setupAwaitingOtherPlayer(step, null), step).toBe(false)
    }
  })

  // Also covers the seat-change window: `liveStore.invalidateLegal()` sets `legal` back to `null`,
  // and a veil flashing on every hotseat switch would be a regression of its own.
  it('does not wait for a step with no staging row at all', () => {
    const noRow: readonly SetupStep[] = [
      'DETERMINE_FIRST_PLAYER',
      'CHOOSE_FACTIONS',
      'ASSEMBLE_EVENT_DECK',
      'DRAW_PLANETS',
      'SPLIT_DECKS',
      'DRAW_STARTING_HANDS',
    ]
    for (const step of noRow) {
      expect(setupAwaitingOtherPlayer(step, []), step).toBe(false)
    }
  })
})

describe('it stays a presence check, never a rule', () => {
  it('reads only @type — a command with a nonsense payload still counts as actionable', () => {
    const absurd = cmd('PlacePlanet', { planet: null, x: 'not-a-number', side: {} })
    expect(setupAwaitingOtherPlayer('PLACE_PLANETS_ROUND_1', [absurd])).toBe(false)
  })

  it('canActInSetupStep is the exact inverse of setupAwaitingOtherPlayer', () => {
    const cases: [SetupStep, Command[] | null][] = [
      ['PLACE_PLANETS_ROUND_1', []],
      ['PLACE_PLANETS_ROUND_1', [cmd('PlacePlanet')]],
      ['PLACE_Z_AXIS_ROUTES', null],
      ['CHOOSE_FACTIONS', []],
    ]
    for (const [step, legal] of cases) {
      expect(canActInSetupStep(step, legal)).toBe(!setupAwaitingOtherPlayer(step, legal))
    }
  })
})

describe('the table itself', () => {
  it('has a row for exactly the four staging steps, and none for any other', () => {
    expect(Object.keys(SETUP_STEP_ACTIONABLE_COMMANDS).sort()).toEqual([...STAGING_STEPS].sort())
  })

  it('never lists an empty command set — a row that can never lift the veil is a bug, not a config', () => {
    for (const [step, types] of Object.entries(SETUP_STEP_ACTIONABLE_COMMANDS)) {
      expect(types!.length, step).toBeGreaterThan(0)
    }
  })
})

describe('the copy', () => {
  // Names no player: this module cannot know whose turn it is (see its header), and a name here
  // would be exactly the client-side guess it exists to avoid.
  it('says "other player", never a specific one', () => {
    expect(WAITING_FOR_OTHER_PLAYER).toBe('Waiting for other player...')
  })
})

// ── The one case where "waiting for other player" is a lie ────────────────────────────────────
//
// Two Brood War Stage I Leadership cards place an installation token after their holder's starting
// units land. While that decision stands the engine offers `PlaceStartingForces` to NOBODY (its own
// `currentStartingForcesPlacer` returns empty) and `PlaceInstallation` to exactly the seat that owes
// it — so that seat, alone of the six, is being told to wait for a turn that is already his. The
// staging area still cannot issue the command (it has no map gesture yet, by decision), so what is
// fixed here is the MESSAGE, not the veil: name the thing and point at the console, the same move
// the combat viewport makes for its own console-only commands.

const PLACE_INSTALLATION = cmd('PlaceInstallation', { planet: 'tarsonis', areaIndex: 0 })

describe('a console-only command legal for me is not "waiting for other player"', () => {
  it('names the pending installation token and points at the console', () => {
    const notice = setupConsoleOnlyNotice('PLACE_STARTING_FORCES', [PLACE_INSTALLATION])
    expect(notice).toContain('installation token')
    expect(notice).toContain('console')
    // The veil itself is unchanged: the staging area genuinely cannot issue this command, so the
    // tiles must stay inert. Only the sentence over them differs.
    expect(setupAwaitingOtherPlayer('PLACE_STARTING_FORCES', [PLACE_INSTALLATION])).toBe(true)
  })

  it('is null for every ordinary state, so the pre-existing copy is what renders', () => {
    // Nothing offered at all — the honest "waiting", at every staging step.
    for (const step of STAGING_STEPS) {
      expect(setupConsoleOnlyNotice(step, [])).toBeNull()
    }
    // Offered to somebody else: `legal` is this seat's own set, so it simply does not appear here.
    expect(setupConsoleOnlyNotice('PLACE_STARTING_FORCES', [cmd('PlacePlanet')])).toBeNull()
    // A step with no console-only row, even holding the command (which the engine never does).
    expect(setupConsoleOnlyNotice('PLACE_PLANETS_ROUND_1', [PLACE_INSTALLATION])).toBeNull()
    // Unfetched legal set — the veil is lifted entirely there anyway (fail-open rule 1).
    expect(setupConsoleOnlyNotice('PLACE_STARTING_FORCES', null)).toBeNull()
  })

  it('stays a presence check over @type, never a rule — a nonsense payload still counts', () => {
    expect(setupConsoleOnlyNotice('PLACE_STARTING_FORCES', [cmd('PlaceInstallation')])).not.toBeNull()
  })

  it('the console-only table only names steps that mount a staging area, with non-empty rows', () => {
    for (const [step, table] of Object.entries(SETUP_CONSOLE_ONLY_COMMANDS)) {
      expect(STAGING_STEPS).toContain(step as SetupStep)
      expect(Object.keys(table!).length, step).toBeGreaterThan(0)
      // A type in BOTH tables would be contradictory: the staging area cannot both drive a command
      // and send the player to the console for it.
      for (const type of Object.keys(table!)) {
        expect(SETUP_STEP_ACTIONABLE_COMMANDS[step as SetupStep] ?? []).not.toContain(type)
      }
    }
  })
})
