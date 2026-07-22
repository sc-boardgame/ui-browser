import { describe, it, expect } from 'vitest'
import { cardId, planetId, unitDefId } from '../../engine/types'
import { projectCatalog, EVENT_CARD_ID_OFFSET, uiEventCardId } from './projectCatalog'
import { sampleCatalog } from './__fixtures__/sampleWireView'

const catalog = sampleCatalog()

describe('projectCatalog', () => {
  it('projects units as id + printedName', () => {
    const c = projectCatalog(catalog)
    expect(c.units[unitDefId('terran_marine')]).toEqual({ id: 'terran_marine', name: 'Marine' })
    expect(Object.keys(c.units).sort()).toEqual(['terran_firebat', 'terran_marine', 'zerg_zergling'])
  })

  it('projects planetsMeta keyed by ui planet id with the manifest-backed face art path', () => {
    const c = projectCatalog(catalog)
    expect(c.planetsMeta[planetId('bhekarro')]).toEqual({ name: 'Bhekar Ro', faceArt: '/assets/planets/bhekarro.jpg' })
    expect(c.planetsMeta[planetId('tarsonis')]).toEqual({ name: 'Tarsonis', faceArt: '/assets/planets/tarsonis.jpg' })
  })

  it('uses the existing static header + card-back paths', () => {
    const c = projectCatalog(catalog)
    expect(c.cardBackArt).toBe('/assets/cards/back/genericcardbg.jpg')
    expect(c.resourceHeaders).toEqual({
      crystal: '/assets/resources/header-crystal.png',
      gas: '/assets/resources/header-gas.png',
    })
  })

  it('maps Standard cards to major attack/defense and leaves art undefined (no guessed path)', () => {
    const c = projectCatalog(catalog)
    expect(c.cards[cardId(5)]).toEqual({ id: 5, name: 'Assault', attack: 3, defense: 2 })
    expect(c.cards[cardId(5)].art).toBeUndefined()
  })

  it('leaves attack/defense undefined for non-Standard cards', () => {
    const c = projectCatalog(catalog)
    expect(c.cards[cardId(8)]).toEqual({ id: 8, name: 'Backup', attack: undefined, defense: undefined })
  })

  it('resolves a real combat card to its leader-specific art via factionCardPool (Bug B)', () => {
    const c = projectCatalog(catalog)
    // id 30 = "Terran Combat 1", riding in RAYNOR's factionCardPool -> jimraynor's ordinal 1.
    expect(c.cards[cardId(30)]).toEqual({
      id: 30,
      name: 'Terran Combat 1',
      attack: 6,
      defense: 4,
      art: '/assets/cards/combat/jimraynor/1.jpg',
    })
  })

  it('never resolves art for a Technology card sharing the same factionCardPool entry', () => {
    const c = projectCatalog(catalog)
    expect(c.cards[cardId(31)].art).toBeUndefined()
  })

  it('namespaces event cards so they never collide with a real combat CardId', () => {
    const c = projectCatalog(catalog)
    // Combat card 5 and event card 5 both exist; the event card lives at the offset id.
    expect(c.cards[cardId(5)].name).toBe('Assault') // combat card, untouched
    expect(c.cards[cardId(uiEventCardId(5))]).toMatchObject({ name: 'Aggressive Strategy' })
    expect(c.cards[cardId(uiEventCardId(20))]).toMatchObject({ name: 'Air Support' })
    // No real wire CardId reaches the offset range → no collision possible.
    for (const wire of catalog.raw.cards) expect(wire.id).toBeLessThan(EVENT_CARD_ID_OFFSET)
    for (const ev of catalog.raw.eventCards) expect(ev.id).toBeLessThan(EVENT_CARD_ID_OFFSET)
  })

  it('resolves a real base-game Event card to its manifest-backed art (event-card-art-mapping task)', () => {
    const c = projectCatalog(catalog)
    // wire id 5 = "Aggressive Strategy" @ stage I.
    expect(c.cards[cardId(uiEventCardId(5))]).toEqual({
      id: uiEventCardId(5),
      name: 'Aggressive Strategy',
      art: '/assets/cards/event/aggressive-strategy-1.jpg',
    })
    // wire id 20 = "Air Support" @ stage II.
    expect(c.cards[cardId(uiEventCardId(20))]).toEqual({
      id: uiEventCardId(20),
      name: 'Air Support',
      art: '/assets/cards/event/air-support-2.jpg',
    })
  })
})
