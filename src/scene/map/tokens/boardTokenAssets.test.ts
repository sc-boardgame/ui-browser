import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  CONQUEST_POINT_TOKEN_ART,
  GUARD_TOKEN_ART,
  GUARD_TOKEN_OUTLINE,
  boardTokenArtJobs,
  defendOrderArt,
  mindControlArt,
} from './boardTokenAssets.ts'

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'public')

describe('board-token art — conquest-point, guard and mind-control tokens', () => {
  it('uses the shared "1" conquest-point coin, never a faction conquest-track marker', () => {
    expect(CONQUEST_POINT_TOKEN_ART.src).toBe('main/shared/marker/planetary/conquestpoint.jpg')
    expect(CONQUEST_POINT_TOKEN_ART.src).not.toMatch(/marker\/special\/conquest\.jpg$/)
  })

  it('uses the one shared guard token', () => {
    expect(GUARD_TOKEN_ART.src).toBe('main/shared/marker/special/guardtoken.jpg')
  })

  it("picks the mind-control marker by the CONTROLLER's leader, Tassadar's for anyone else", () => {
    expect(mindControlArt('aldaris')).toBe('/assets/markers/special/mindcontrol/aldaris.jpg')
    expect(mindControlArt('tassadar')).toBe('/assets/markers/special/mindcontrol/tassadar.jpg')
    expect(mindControlArt('jimraynor')).toBe('/assets/markers/special/mindcontrol/tassadar.jpg')
    expect(mindControlArt(undefined)).toBe('/assets/markers/special/mindcontrol/tassadar.jpg')
  })

  it('the guard-token outline is a closed polygon inside the unit UV square', () => {
    expect(GUARD_TOKEN_OUTLINE.length).toBeGreaterThanOrEqual(6)
    for (const [u, v] of GUARD_TOKEN_OUTLINE) {
      expect(u).toBeGreaterThanOrEqual(0)
      expect(u).toBeLessThanOrEqual(1)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
})

describe('boardTokenArtJobs — the prep-assets copy list', () => {
  it('lists every url the resolvers can return, once', () => {
    const urls = boardTokenArtJobs().map((j) => j.url)
    expect(new Set(urls).size).toBe(urls.length)
    expect(urls).toContain(CONQUEST_POINT_TOKEN_ART.url)
    expect(urls).toContain(GUARD_TOKEN_ART.url)
    expect(urls).toContain(mindControlArt('aldaris'))
    expect(urls).toContain(mindControlArt('tassadar'))
    expect(urls).toContain(defendOrderArt('aldaris'))
    expect(urls).toContain(defendOrderArt('queenofblades'))
  })

  it('every listed file is committed under public/ as a real JPEG, not an LFS pointer', () => {
    for (const { url } of boardTokenArtJobs()) {
      const file = resolve(PUBLIC, url.replace(/^\//, ''))
      expect(existsSync(file), url).toBe(true)
      const head = readFileSync(file).subarray(0, 3)
      expect([...head], url).toEqual([0xff, 0xd8, 0xff])
    }
  })
})
