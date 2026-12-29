import { describe, expect, it } from 'vitest'
import { allStylesheets } from './cssTestkit'
import {
  PHONE_MAX_HEIGHT_PX,
  PHONE_MAX_WIDTH_PX,
  PHONE_MEDIA_QUERY,
  isPhoneSizedViewport,
} from './phoneViewport'

/** The only other breakpoints: a file, and why the phone one doesn't do there. */
const OWN_BREAKPOINTS: Record<string, { query: string; why: string }> = {
  'hud/combat/CombatEffects.css': {
    query: '(max-width: 1279.98px), (max-height: 479.98px)',
    why: 'the chips move below the name together with the header',
  },
  'hud/combat/CombatHeader.css': {
    query: '(max-width: 1279.98px), (max-height: 479.98px)',
    why: 'the step names only fit beside the title on a wide screen',
  },
  'hud/combat/CombatRowNumbers.css': {
    query: '(max-height: 479.98px)',
    why: 'the numbers shrink with the battlefield’s height only',
  },
  'hud/setup/FactionPicker.css': {
    query: '(min-width: 780px) and (max-height: 479.98px)',
    why: 'a wide phone has room for the card text beside the cards',
  },
  'live/hud/LiveHud.css': {
    query: '(max-height: 479.98px)',
    why: 'the Star order menu takes two columns on a low screen, which a narrow, tall one has no room for',
  },
}

describe('the phone breakpoint', () => {
  it('is the same in every stylesheet and in the code', () => {
    const other: string[] = []
    let phoneBlocks = 0
    for (const { file, css } of allStylesheets()) {
      for (const [, query] of css.matchAll(/@media\s*([^{]*(?:width|height)[^{]*?)\s*\{/g)) {
        if (query === PHONE_MEDIA_QUERY) phoneBlocks++
        else if (query !== OWN_BREAKPOINTS[file]?.query) other.push(`${file}: ${query}`)
      }
    }
    expect(phoneBlocks).toBeGreaterThan(10)
    expect(other).toEqual([])
  })

  it('the query string is built from the constants, so editing one edits the other', () => {
    expect(PHONE_MEDIA_QUERY).toContain(`${PHONE_MAX_WIDTH_PX}px`)
    expect(PHONE_MEDIA_QUERY).toContain(`${PHONE_MAX_HEIGHT_PX}px`)
  })
})

describe('isPhoneSizedViewport — the orientations it must catch, and what it must not', () => {
  it.each([
    ['iPhone 15 Pro portrait', 393, 852],
    ['iPhone 15 Pro landscape', 852, 393],
    ['a small Android portrait', 360, 740],
    ['the same rotated', 740, 360],
  ])('%s is phone-sized', (_label, w, h) => {
    expect(isPhoneSizedViewport(w, h)).toBe(true)
  })

  it.each([
    ['a 900x600 desktop window', 900, 600],
    ['1280x720, the --ui-scale reference', 1280, 720],
    ['1920x1080', 1920, 1080],
    ['an iPad portrait', 820, 1180],
    ['an iPad landscape', 1180, 820],
  ])('%s is NOT phone-sized', (_label, w, h) => {
    expect(isPhoneSizedViewport(w, h)).toBe(false)
  })

  it('is inclusive-exclusive exactly as the CSS is — 768 and 480 are not phone-sized', () => {
    // The `.98` is the whole reason these two rows exist: `max-width: 768px` WOULD match a 768px
    // viewport, and a boundary that disagrees with the stylesheet by one pixel is the same class of
    // bug as disagreeing by a hundred.
    expect(isPhoneSizedViewport(768, 1024)).toBe(false)
    expect(isPhoneSizedViewport(1024, 480)).toBe(false)
    expect(isPhoneSizedViewport(767, 1024)).toBe(true)
    expect(isPhoneSizedViewport(1024, 479)).toBe(true)
  })
})
