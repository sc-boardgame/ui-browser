import { describe, expect, it } from 'vitest'
import { cssAtRule, cssRule, hasCssRule, readCss } from '../common/cssTestkit'
import { PHONE_MEDIA_QUERY } from '../common/phoneViewport'

const card = readCss('./PlayerCard.css', import.meta.url)
const phone = cssAtRule(card, PHONE_MEDIA_QUERY)
const rail = readCss('./LeftRail.css', import.meta.url)
const seat = readCss('../inplay/InPlay.css', import.meta.url)
const index = readCss('../../index.css', import.meta.url)

const px = (css: string, token: string) => {
  const found = css.match(new RegExp(`${token}:\\s*([\\d.]+)px;`))
  if (!found) throw new Error(`${token} has no px value`)
  return Number(found[1])
}
/** What `clamp(<a>px, <b>vw, <c>px)` gives at a viewport width. */
const clampAt = (css: string, token: string, vw: number) => {
  const found = css.match(
    new RegExp(`${token}:\\s*clamp\\(([\\d.]+)px, ([\\d.]+)vw, ([\\d.]+)px\\);`),
  )
  if (!found) throw new Error(`${token} is not a clamp`)
  const [min, share, max] = found.slice(1).map(Number)
  return Math.min(max!, Math.max(min!, (share! / 100) * vw))
}

const desktopTokens = cssRule(index, ':root')
const phoneTokens = cssAtRule(index, PHONE_MEDIA_QUERY)
const MIN_TEXT_PX = 12

describe('player card size', () => {
  it('all type is 12px or more, on the desktop and on a phone', () => {
    const root = px(cssRule(card, '.player-card'), 'font-size')
    const sizes = [...card.matchAll(/font(?:-size)?:\s*(?:\d+ )?([\d.]+)em/g)].map((m) =>
      Number(m[1]),
    )
    expect(sizes.length).toBeGreaterThan(6)
    for (const em of sizes) expect(em * root).toBeGreaterThanOrEqual(MIN_TEXT_PX)
  })

  it.each([1024, 1280, 1440, 1920])('takes less than a quarter of a %ipx screen', (vw) => {
    const width = clampAt(desktopTokens, '--rail-w', vw)
    expect(width).toBeGreaterThanOrEqual(224)
    expect(width / vw).toBeLessThan(0.25)
  })

  it.each([667, 740, 844, 932])('leaves a %ipx phone three quarters of its width', (vw) => {
    expect(clampAt(desktopTokens, '--rail-w-phone', vw) / vw).toBeLessThan(0.25)
    expect(phoneTokens).toMatch(/--rail-w:\s*var\(--rail-w-phone\)/)
  })
})

describe('on a phone the card shows less', () => {
  it('hides the buildings and modules, except in the enlarged card', () => {
    for (const part of ['buildings', 'modules']) {
      expect(cssRule(phone, `.player-card:not(.player-card--large) .player-card__${part}`)).toMatch(
        /display:\s*none/,
      )
      expect(hasCssRule(phone, `.player-card__${part}`)).toBe(false)
    }
  })

  it('never changes the enlarged card', () => {
    const selectors = [...phone.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.trim())
    for (const selector of selectors) expect(selector).toContain(':not(.player-card--large)')
  })
})

describe('the opponents on the left', () => {
  it('lets the map through between the cards', () => {
    expect(cssRule(rail, '.hud-left-rail')).toMatch(/pointer-events:\s*none/)
    expect(cssRule(rail, '.hud-left-rail')).not.toMatch(/background|border:/)
    expect(cssRule(seat, '.player-seat > .player-card')).toMatch(/pointer-events:\s*auto/)
  })

  it('scrolls when they don’t fit, by touch too, and stops above the player’s own card', () => {
    const track = cssRule(rail, '.hud-left-rail')
    expect(track).toMatch(/overflow-y:\s*auto/)
    expect(track).toMatch(/touch-action:\s*pan-y/)
    expect(track.replace(/\s+/g, ' ')).toMatch(/max-height: calc\( ?100dvh.*var\(--player-card-h\)/)
  })

  it.each([
    ['1440×900 desktop', 900, false, 5],
    ['1280×720 desktop', 720, false, 3],
    ['844×390 phone', 390, true, 5],
    ['667×375 phone', 375, true, 4],
  ])('shows them without scrolling on a %s', (_label, vh, isPhone, opponents) => {
    const gap = isPhone ? 5 : 8
    const height = px(isPhone ? phoneTokens : desktopTokens, '--player-card-h')
    expect(opponents * height + (opponents - 1) * gap).toBeLessThanOrEqual(vh - height - 3 * gap)
  })
})
