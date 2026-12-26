/** Inventory tiles once looked "stretched vertically and thin horizontally" on phones: the columns
 *  shrank with the UI scale and the art did not. Columns now also have a readable minimum width. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeUiScale, scaledPx } from '../../state/uiScale'
import { CARD_ASPECT } from '../common/cardGeometry'
import { cssRule, readCss } from '../common/cssTestkit'

const css = readCss('./BuildOverlay.css', import.meta.url)

const VIEWPORTS = [
  [667, 375],
  [844, 390],
  [1024, 768],
  [1280, 720],
  [1920, 1080],
] as const

function track(selector: string) {
  const m = /minmax\(max\((\d+)px, calc\((\d+)px \* var\(--ui-scale\)\)\), 1fr\)/.exec(cssRule(css, selector))
  if (!m) throw new Error(`${selector}: no scaled track with a minimum`)
  return (scale: number) => Math.max(Number(m[1]), Number(m[2]) * scale)
}

function artHeight(selector: string) {
  const m = /height:\s*calc\((\d+)px \* var\(--ui-scale\)\)/.exec(cssRule(css, selector))
  if (!m) throw new Error(`${selector}: no scaled height`)
  return (scale: number) => Number(m[1]) * scale
}

describe('Inventory tiles keep a wide shape at every size', () => {
  it.each([
    ['unit', '.build-modal__unit-grid', '.build-model-tile__canvas'],
    ['building', '.build-modal__unit-grid--buildings', '.build-model-tile--building .build-model-tile__canvas'],
  ])('%s art is wider than tall', (_name, grid, art) => {
    for (const [w, h] of VIEWPORTS) {
      const scale = computeUiScale(w, h)
      expect(track(grid)(scale) / artHeight(art)(scale), `${w}x${h}`).toBeGreaterThan(1)
    }
  })

  it('columns stay wide enough for a unit name on a phone', () => {
    expect(track('.build-modal__unit-grid')(0.5)).toBe(66)
    expect(track('.build-modal__unit-grid--buildings')(0.5)).toBe(104)
    expect(track('.build-modal__unit-grid--cards')(0.5)).toBe(82)
  })

  it('workers and transports use the same columns as the units below them', () => {
    expect(track('.build-modal__flat')(1)).toBe(track('.build-modal__unit-grid')(1))
  })
})

describe('technology tiles hold a card', () => {
  const source = readFileSync(new URL('./TechnologyTile.tsx', import.meta.url), 'utf8')
  const cardWidth = Number(/const TECHNOLOGY_CARD_WIDTH = (\d+)/.exec(source)?.[1])

  it('scales the card so it never overhangs its column', () => {
    expect(source).toMatch(/width=\{scaledPx\(TECHNOLOGY_CARD_WIDTH, uiScale\)\}/)
    for (const [w, h] of VIEWPORTS) {
      const scale = computeUiScale(w, h)
      expect(scaledPx(cardWidth, scale), `${w}x${h}`).toBeLessThanOrEqual(
        track('.build-modal__unit-grid--cards')(scale),
      )
    }
  })

  it('the placeholder without a card is card shaped', () => {
    const body = cssRule(css, '.build-technology-tile__no-card')
    expect(body).toMatch(/width:\s*calc\(92px \* var\(--ui-scale\)\)/)
    const [, w, h] = /aspect-ratio:\s*(\d+) \/ (\d+)/.exec(body)!
    expect(Math.abs(Number(h) / Number(w) - CARD_ASPECT)).toBeLessThan(0.2)
  })
})
