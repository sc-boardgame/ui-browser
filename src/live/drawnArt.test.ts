import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DrawnFace } from '../drawn'
import { customCatalog, withUmoja } from './projection/__fixtures__/customCatalog'
import { sampleCatalog } from './projection/__fixtures__/sampleWireView'

const names: string[] = []
let failures = 0
vi.mock('../drawn', async (original) => ({
  ...(await original<object>()),
  createPainter: () => ({
    draw: async (face: DrawnFace) => {
      names.push(face.kind === 'planet' ? face.name : face.kind)
      if (failures-- > 0) throw new Error('offline')
      return {
        width: 1,
        toBlob: (done: (blob: Blob) => void, type: string) =>
          done(new Blob(['x'], { type: canWrite(type) })),
      }
    },
  }),
}))
let canWrite = (type: string) => type

let blobs: string[]
const load = () => import('./drawnArt')
const settle = () => vi.advanceTimersByTimeAsync(1000)

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  names.length = 0
  failures = 0
  blobs = []
  canWrite = (type) => type
  vi.stubGlobal('document', {})
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push((blob as Blob).type)
    return `blob:${blobs.length}`
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const scanOf = (id: number) => `scan ${id}`

describe('with the printed rules', () => {
  it('everything is a scan and nothing is ever drawn', async () => {
    const { cardPictures } = await load()
    const pictures = cardPictures(sampleCatalog(), true)
    expect(pictures.card(30, scanOf)).toBe('scan 30')
    expect(pictures.card(31, () => undefined)).toBeUndefined()
    expect(pictures.planet('tarsonis', 'scan')).toBe('scan')
    expect(pictures.resource('tarsonis', 0, false, 'scan')).toBe('scan')
    expect(pictures.resource('tarsonis', 0, false, undefined)).toBeUndefined()
    pictures.hurry(['tarsonis'], [30])
    await settle()
    expect(names).toEqual([])
  })
})

describe('with custom rules', () => {
  it('a changed card is empty until it is drawn, an unchanged one keeps its scan', async () => {
    const { cardPictures, onDrawnArt } = await load()
    const told = vi.fn()
    onDrawnArt(told)
    const pictures = cardPictures(customCatalog({ changed: { cards: [30] } }), false)
    expect(pictures.card(30, scanOf)).toBeUndefined()
    expect(pictures.card(5, scanOf)).toBe('scan 5')
    await settle()
    expect(told).toHaveBeenCalled()
    expect(pictures.card(30, scanOf)).toBe('blob:1')
  })

  it('a new planet has an empty tile first, then a drawn one', async () => {
    const { cardPictures } = await load()
    const pictures = cardPictures(withUmoja(), false)
    expect(pictures.planet('umoja_prime', 'scan')).toBe('')
    expect(pictures.planet('tarsonis', 'scan')).toBe('scan')
    await settle()
    expect(pictures.planet('umoja_prime', 'scan')).toMatch(/^blob:/)
    expect(pictures.resource('umoja_prime', 0, false, undefined)).toMatch(/^blob:/)
  })

  it('a copy of a printed card shows that card’s scan', async () => {
    const { cardPictures } = await load()
    const pictures = cardPictures(
      customCatalog({
        changed: { cards: [400] },
        edit: (raw) => {
          raw.cards.push({ ...raw.cards.find((card: { id: number }) => card.id === 30), id: 400 })
          raw.factionCardPool[0].value.push(400)
        },
      }),
      false,
    )
    expect(pictures.card(400, scanOf)).toBe('scan 30')
  })

  it('draws equal cards once, and nothing again for a catalog that comes back', async () => {
    const { cardPictures } = await load()
    const catalog = () =>
      customCatalog({
        changed: { cards: [30, 400] },
        edit: (raw) => {
          raw.cards.push({ ...raw.cards.find((card: { id: number }) => card.id === 30), id: 400 })
          raw.factionCardPool[0].value.push(400)
        },
      })
    const pictures = cardPictures(catalog(), false)
    await settle()
    expect(names).toEqual(['combat'])
    expect(pictures.card(30, scanOf)).toBe(pictures.card(400, scanOf))
    cardPictures(sampleCatalog(), false)
    expect(cardPictures(catalog(), false).card(30, scanOf)).toBe('blob:1')
    await settle()
    expect(names).toHaveLength(1)
  })

  it('draws first what is on the board and in the hand', async () => {
    const { cardPictures } = await load()
    const pictures = cardPictures(
      customCatalog({
        changed: { planets: ['tarsonis', 'bhekar_ro', 'vyctor_v'], eventCards: [5], cards: [30] },
      }),
      false,
    )
    pictures.hurry(['vyctorv'], [30])
    await settle()
    // The first one was already under way.
    expect(names).toEqual(['Tarsonis', 'Vyctor V', 'combat', 'Bhekar Ro', 'event'])
  })

  it('tries again when a picture could not be drawn, but not forever', async () => {
    const { cardPictures } = await load()
    failures = 2
    const pictures = cardPictures(customCatalog({ changed: { cards: [30] } }), false)
    await settle()
    expect(pictures.card(30, scanOf)).toBeUndefined()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(pictures.card(30, scanOf)).toBe('blob:1')
    expect(names).toHaveLength(3)

    names.length = 0
    failures = Infinity
    cardPictures(customCatalog({ changed: { cards: [31] } }), false)
    await vi.advanceTimersByTimeAsync(600_000)
    expect(names).toHaveLength(4)
  })

  it('saves JPEG where the browser can’t write WebP', async () => {
    canWrite = (type) => (type === 'image/webp' ? 'image/png' : type)
    const { cardPictures } = await load()
    cardPictures(customCatalog({ changed: { cards: [30, 31] } }), false)
    await settle()
    expect(blobs).toEqual(['image/jpeg', 'image/jpeg'])
  })
})
