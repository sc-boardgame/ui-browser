import { describe, expect, it } from 'vitest'
import type { Faction } from '../../engine/types'
import type { FactionCardModel } from './factionPickerModel'
import {
  FACTION_STATUS_WAITING,
  FACTION_STATUS_YOUR_TURN,
  LEADERSHIP_STATUS_CHOOSE,
  defaultFocusedFaction,
  factionActionLabel,
  factionStatus,
  leadershipStatusCommitted,
  leadershipSelectTitle,
  pickerMode,
} from './factionPickerFlow'

function model(faction: Faction, over: Partial<FactionCardModel> = {}): FactionCardModel {
  return {
    faction,
    race: 'terran',
    leaderName: `Leader ${faction}`,
    blurb: '',
    ability: '',
    portraitUrl: undefined,
    startingUnits: undefined,
    startingWorkers: undefined,
    startingTransports: undefined,
    takenBy: undefined,
    choosable: false,
    accent: '#fff',
    ...over,
  }
}

describe('pickerMode — which surface the Setup picker shows', () => {
  it('is faction for every step at or before CHOOSE_FACTIONS, and for the zero-agency steps that flash past', () => {
    expect(pickerMode('DETERMINE_FIRST_PLAYER', false)).toBe('faction')
    expect(pickerMode('CHOOSE_FACTIONS', false)).toBe('faction')
    expect(pickerMode('ASSEMBLE_EVENT_DECK', false)).toBe('faction')
    expect(pickerMode(null, false)).toBe('faction')
  })

  it('is leadership at the Brood War Stage I step (SET-BW-075)', () => {
    expect(pickerMode('CHOOSE_STAGE_I_LEADERSHIP_CARDS', false)).toBe('leadership')
  })

  it('is leadership on a roster with NO Setup step at all — the Stage II/III choice at Regrouping', () => {
    // `useSetupFrame()` is null there (the top frame is a `RegroupingFrame`), so the roster is the
    // only input left. Before issue #67 this answered 'faction', and the picker showed six
    // already-taken factions instead of the Leadership deck.
    expect(pickerMode(null, true)).toBe('leadership')
  })

  it('an open roster outranks a step mirror that has not caught up', () => {
    expect(pickerMode('ASSEMBLE_EVENT_DECK', true)).toBe('leadership')
    expect(pickerMode(null, true)).toBe('leadership')
  })
})

describe('defaultFocusedFaction — the detail pane is never empty', () => {
  const models = [
    model('MENGSK', { takenBy: 'p2' }),
    model('RAYNOR', { takenBy: 'p3' }),
    model('OVERMIND'),
    model('KERRIGAN', { choosable: true }),
    model('TASSADAR', { choosable: true }),
    model('ALDARIS'),
  ]

  it('keeps the faction the player pointed at, whatever its state', () => {
    expect(defaultFocusedFaction(models, 'MENGSK')).toBe('MENGSK')
    expect(defaultFocusedFaction(models, 'ALDARIS')).toBe('ALDARIS')
  })

  it('falls back to the first choosable faction in roster order', () => {
    expect(defaultFocusedFaction(models, null)).toBe('KERRIGAN')
  })

  it('then to the first untaken faction when nothing is choosable (not my turn)', () => {
    const waiting = models.map((m) => ({ ...m, choosable: false }))
    expect(defaultFocusedFaction(waiting, null)).toBe('OVERMIND')
  })

  it('then to the first card when everything is taken, and null only for an empty roster', () => {
    const allTaken = models.map((m) => ({ ...m, choosable: false, takenBy: 'x' }))
    expect(defaultFocusedFaction(allTaken, null)).toBe('MENGSK')
    expect(defaultFocusedFaction([], null)).toBeNull()
  })

  it('a pointed-at faction absent from the roster is ignored, not returned', () => {
    expect(defaultFocusedFaction(models, 'NOT_A_FACTION' as Faction)).toBe('KERRIGAN')
  })
})

describe('status copy', () => {
  it('factionStatus maps decision D1 turn signal to the two statuses, active only on my turn', () => {
    expect(factionStatus(true)).toBe(FACTION_STATUS_YOUR_TURN)
    expect(factionStatus(false)).toBe(FACTION_STATUS_WAITING)
    expect(FACTION_STATUS_YOUR_TURN.active).toBe(true)
    expect(FACTION_STATUS_WAITING.active).toBe(false)
  })

  it('the waiting copy names no player — the frame carries no current-chooser field', () => {
    expect(FACTION_STATUS_WAITING.detail).toMatch(/another player/i)
    expect(FACTION_STATUS_WAITING.detail).not.toMatch(/p[0-9]/)
  })

  it('leadershipStatusCommitted counts the seats still choosing, singular and plural', () => {
    expect(leadershipStatusCommitted(1).detail).toBe(
      'Committed. Waiting for 1 more player to choose…',
    )
    expect(leadershipStatusCommitted(3).detail).toBe(
      'Committed. Waiting for 3 more players to choose…',
    )
    expect(leadershipStatusCommitted(2).active).toBe(false)
    expect(LEADERSHIP_STATUS_CHOOSE.active).toBe(true)
  })
})

describe('factionActionLabel — the primary button says what it does', () => {
  it('names the leader when the faction is mine to take', () => {
    expect(factionActionLabel(model('TASSADAR', { choosable: true }), true)).toBe(
      'Play as Leader TASSADAR',
    )
  })
  it('names who took it, my turn or not', () => {
    expect(factionActionLabel(model('TASSADAR', { takenBy: 'p2' }), true)).toBe('Taken by p2')
    expect(factionActionLabel(model('TASSADAR', { takenBy: 'p2' }), false)).toBe('Taken by p2')
  })
  it('says it is waiting when it is not my turn, and prompts for a pick with no focus', () => {
    expect(factionActionLabel(model('TASSADAR'), false)).toBe('Waiting for another player…')
    expect(factionActionLabel(null, true)).toBe('Pick a faction')
  })
  it('my turn but the faction is not offered (a legal cache mid-refresh): honest, never a false promise', () => {
    expect(factionActionLabel(model('TASSADAR', { choosable: false }), true)).toBe(
      'Not available right now',
    )
  })
})

describe('leadershipSelectTitle — the surface and the dialog name the same stage', () => {
  it('names the stage the roster says is open, all three of them', () => {
    expect(leadershipSelectTitle('I')).toBe('Choose your Stage I Leadership card')
    expect(leadershipSelectTitle('II')).toBe('Choose your Stage II Leadership card')
    expect(leadershipSelectTitle('III')).toBe('Choose your Stage III Leadership card')
  })
})
