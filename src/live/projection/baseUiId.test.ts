import { describe, expect, it } from 'vitest'
import { uiBaseId } from './baseUiId'

describe('uiBaseId', () => {
  it('is unique per AREA on the same planet — the whole point (#32)', () => {
    // The reported case: two players each holding a base on Antiga Prime, areas 1 and 2. A
    // planet-keyed id could not tell them apart, which is why only one ever rendered.
    expect(uiBaseId('antigaprime', 1)).not.toBe(uiBaseId('antigaprime', 2))
  })

  it('is unique per PLANET for the same area index', () => {
    expect(uiBaseId('tarsonis', 0)).not.toBe(uiBaseId('bhekarro', 0))
  })

  it('is stable for the same inputs — React keys and in-flight drags depend on it', () => {
    expect(uiBaseId('tarsonis', 1)).toBe(uiBaseId('tarsonis', 1))
  })

  it('treats an absent areaIndex as area 0, matching every render call site`s own fallback', () => {
    // `Planet.tsx` positions a base with no projected area at `areas[areaIndex ?? 0]`; the id it
    // is drawn under must be the id it was minted with, or a click could not resolve it.
    expect(uiBaseId('tarsonis', undefined)).toBe(uiBaseId('tarsonis', 0))
  })

  it('is a plain, readable string — encoded, never parsed back', () => {
    expect(uiBaseId('tarsonis', 2)).toBe('base-tarsonis-a2')
  })
})
