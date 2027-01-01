import { describe, expect, it } from 'vitest'
import type { Faction } from '../../engine/types'
import type { FactionCardModel } from './factionPickerModel'
import {
  defaultFocusedFaction,
  factionPrompt,
  factionStatusLine,
  leadershipSelectTitle,
  leadershipWaitingLine,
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

describe('factionStatusLine', () => {
  const open = [model('RAYNOR'), model('KERRIGAN'), model('TASSADAR')]
  const taken = (count: number) =>
    open.map((m, i) => (i < count ? { ...m, takenBy: `p${i + 2}` } : m))

  it('says whose turn it is, without naming a player the game doesn’t name', () => {
    expect(factionStatusLine(open, true)).toBe('Your pick.')
    expect(factionStatusLine(open, false)).toMatch(/^Another player is choosing\./)
  })

  it('lists the factions that are gone', () => {
    expect(factionStatusLine(taken(1), true)).toBe('Your pick. Leader RAYNOR is taken.')
    expect(factionStatusLine(taken(3), true)).toBe(
      'Your pick. Leader RAYNOR, Leader KERRIGAN and Leader TASSADAR are taken.',
    )
  })

  it('names my teammate', () => {
    expect(factionStatusLine(open, true, 'Anna')).toBe('Your pick. Your ally is Anna.')
    expect(factionStatusLine(taken(1), true, 'Anna')).toBe(
      'Your pick. Your ally is Anna. Leader RAYNOR is taken.',
    )
  })
})

describe('factionPrompt', () => {
  const title = (over: Partial<FactionCardModel>, myTurn: boolean) =>
    factionPrompt(model('TASSADAR', over), myTurn, 'p1').title

  it('asks for a faction I can take, and warns that it is final', () => {
    expect(factionPrompt(model('TASSADAR', { choosable: true }), true, 'p1')).toEqual({
      title: 'Play as Leader TASSADAR?',
      detail: 'This is final.',
    })
  })

  it('names who took it, and points to another one only on my turn', () => {
    expect(title({ takenBy: 'p2' }, true)).toBe('Leader TASSADAR is taken by p2')
    expect(factionPrompt(model('TASSADAR', { takenBy: 'p2' }), true, 'p1').detail).toBe(
      'Pick another.',
    )
    expect(factionPrompt(model('TASSADAR', { takenBy: 'p2' }), false, 'p1').detail).toBeUndefined()
  })

  it('tells me what I play, that it isn’t my turn, or that this one isn’t offered', () => {
    expect(title({ takenBy: 'p1' }, false)).toBe('You play as Leader TASSADAR')
    expect(title({}, false)).toBe('Wait for your turn')
    expect(title({}, true)).toBe("Leader TASSADAR isn't available")
  })
})

describe('leadershipWaitingLine', () => {
  it('counts the players still choosing', () => {
    expect(leadershipWaitingLine(0)).toBe('Everyone has chosen.')
    expect(leadershipWaitingLine(1)).toBe('Waiting for 1 player.')
    expect(leadershipWaitingLine(3)).toBe('Waiting for 3 players.')
  })
})

describe('leadershipSelectTitle — the surface and the dialog name the same stage', () => {
  it('names the stage the roster says is open, all three of them', () => {
    expect(leadershipSelectTitle('I')).toBe('Choose your Stage I Leadership card')
    expect(leadershipSelectTitle('II')).toBe('Choose your Stage II Leadership card')
    expect(leadershipSelectTitle('III')).toBe('Choose your Stage III Leadership card')
  })
})
