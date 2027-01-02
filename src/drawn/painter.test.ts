/** What ends up on the pictures: the right frames, portraits and words, at the right places. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callsOf, fakeBrowser, textOn } from './__fixtures__/fakeCanvas'
import { smallCatalog } from './__fixtures__/smallCatalog'
import { CatalogFaces, TILE, createPainter, tileFrame, wedgeContains, wedgeOf } from './index'
import { yieldPlace } from './drawPlanet'
import type { CombatFace, DrawnUnit, TechnologyFace } from './faces'

const faces = new CatalogFaces(smallCatalog())
let loaded: string[]
beforeEach(() => {
  loaded = fakeBrowser()
})
afterEach(() => void vi.unstubAllGlobals())

const files = () => new Set(loaded.map((url) => url.replace('/art/', '')))

describe('the painter', () => {
  it('writes values, units and text on a combat card', async () => {
    const canvas = await createPainter('/art/').draw(faces.card(1)!, 2)
    expect([canvas.width, canvas.height]).toEqual([1080, 1680])
    const text = textOn(canvas)
    for (const part of ['9', '4', '3', '7', 'Trooper', 'Spectre', 'Gain1health.']) {
      expect(text).toContain(part)
    }
    expect(files()).toEqual(
      new Set(['RAYNOR-combat.webp', 'RAYNOR-strips.webp', 'portraits.webp', 'icons.webp']),
    )
  })

  it('uses the second window for more than three units and names all of them', async () => {
    const units: DrawnUnit[] = ['A', 'B', 'C', 'D', 'E'].map((letter) => ({
      name: `Unit${letter}`,
      portrait: 'terran_marine',
    }))
    const face: CombatFace = { ...(faces.card(1) as CombatFace), units }
    const text = textOn(await createPainter('/art/').draw(face))
    for (const { name } of units) expect(text).toContain(name)
  })

  it.each([
    ['technology', 3, 4],
    ['technology', 3, 9],
    ['combat', 1, 7],
    ['combat', 1, 13],
  ])('shows every unit of a %s card (%i) for %i units', async (_kind, id, count) => {
    const units: DrawnUnit[] = Array.from({ length: count }, (_, i) => ({
      name: `Unit${String.fromCodePoint(65 + i)}`,
      portrait: 'terran_marine',
    }))
    const face = { ...(faces.card(id) as CombatFace | TechnologyFace), units }
    const canvas = await createPainter('/art/').draw(face)
    const names = callsOf(canvas).filter(
      ({ name, args }) => name === 'fillText' && String(args[0]).startsWith('Unit'),
    )
    expect(names.map(({ args }) => args[0])).toEqual(units.map(({ name }) => name))
    // Each at its own place on the card.
    const places = names.map(({ args }) => [
      Math.round(Number(args[1])),
      Math.round(Number(args[2])),
    ])
    expect(new Set(places.map(String)).size).toBe(count)
    for (const [x] of places) {
      expect(x).toBeGreaterThan(50)
      expect(x).toBeLessThan(490)
    }
  })

  it('has a dot for all eight copies that rules allow', async () => {
    const face = { ...(faces.card(3) as TechnologyFace), copies: 8 }
    const canvas = await createPainter('/art/').draw(face)
    expect(callsOf(canvas).filter(({ name }) => name === 'arc')).toHaveLength(8)
  })

  it('writes name, price and text on a technology card, a dot for each copy', async () => {
    const canvas = await createPainter('/art/').draw(faces.card(3)!)
    const text = textOn(canvas)
    for (const part of ['Ghost', 'Jump.', '3', '2']) expect(text).toContain(part)
    expect(text.toLowerCase()).toContain('moonboots')
    expect(callsOf(canvas).filter(({ name }) => name === 'arc')).toHaveLength(2)
    expect(files()).toContain('RAYNOR-tech.webp')
  })

  it('writes what a faction starts with on a Leadership card', async () => {
    const text = textOn(await createPainter('/art/').draw(faces.leadership('KERRIGAN', 'I', 2)!))
    expect(text).toContain('StartingUnits:2Zerglings,1Spectre,1Transport,8Workers')
    expect(files()).toContain('KERRIGAN-lead.webp')
  })

  it('takes the frame of the Event card’s stage', async () => {
    const text = textOn(await createPainter('/art/').draw(faces.event(7)!))
    expect(text).toContain('Duck.')
    expect(files()).toEqual(new Set(['event2.webp']))
  })

  it('a resource card shows the planet it belongs to', async () => {
    const canvas = await createPainter('/art/').draw(faces.resource('umoja', 0, true)!)
    expect(textOn(canvas).toLowerCase()).toContain('umoja')
    expect(files()).toEqual(new Set(['res-gas.webp', 'surfaces/helios.webp', 'icons.webp']))
  })

  it('cuts a planet tile out along its connectors, or fills the square without them', async () => {
    const painter = createPainter('/art/')
    const face = faces.planet('umoja')!
    const canvas = await painter.draw(face)
    expect([canvas.width, canvas.height]).toEqual([1024, 1024])
    const clips = (of: unknown) => callsOf(of).filter(({ name }) => name === 'clip').length
    const square = await painter.draw({ ...face, sides: undefined })
    expect(clips(canvas)).toBe(clips(square) + 1)
  })

  it('draws a planet whose picture doesn’t exist on another one', async () => {
    await createPainter('/art/').draw({ ...faces.planet('umoja')!, surface: 'atlantis' })
    expect(files()).toContain('surfaces/avernus_station.webp')
  })

  it('loads each picture once', async () => {
    const painter = createPainter('/art/')
    await painter.draw(faces.card(1)!)
    const before = loaded.length
    await painter.draw(faces.card(1)!)
    expect(loaded).toHaveLength(before)
  })

  it('tries a picture again that did not load', async () => {
    let down = true
    fakeBrowser({ failing: () => down })
    const painter = createPainter('/art/')
    await expect(painter.draw(faces.event(7)!)).rejects.toThrow('event2.webp')
    down = false
    await expect(painter.draw(faces.event(7)!)).resolves.toBeDefined()
  })
})

describe('the yield of an area', () => {
  const radius = TILE.discRadius * tileFrame(false).unit
  const layouts = [
    [0, 180],
    [54, 180, 306],
    [0, 90, 180, 270],
    [70, 165, 290],
    [20, 50, 350],
    [0, 60, 120, 180, 240, 300],
  ]
  it.each(layouts.map((borders) => [borders]))('lies in its own area for borders %j', (borders) => {
    borders.forEach((_, i) => {
      const wedge = wedgeOf({ borders, moon: false }, i)!
      const { x, y, scale } = yieldPlace(wedge, radius)
      expect(wedgeContains(wedge, (Math.atan2(x, -y) * 180) / Math.PI)).toBe(true)
      expect(Math.hypot(x, y)).toBeLessThan(radius)
      expect(scale).toBeGreaterThanOrEqual(0.5)
      expect(scale).toBeLessThanOrEqual(1)
    })
  })
})
