/**
 * cardSrcSet.test.ts — the `srcset`/`sizes` pair, and the rule that nothing else picks.
 *
 * Pure string arithmetic, so it is testable exactly. What it cannot test is the browser's choice —
 * `srcset` resolution is the user agent's, and jsdom implements none of it. So the rows below pin
 * the two things this app is actually responsible for: that the candidate list names files
 * `scripts/prep-derivatives.mjs` really generates (shared table, so they cannot drift), and that a
 * non-card image gets NO attributes rather than a guessed set pointing at variants that were never
 * written.
 */
import { describe, expect, it } from 'vitest'
import { cardImageSizing, sizesFor, srcSetFor } from './cardSrcSet'
import { CARD_PRIMARY_WIDTH, CARD_WIDTHS } from '../../assets/assetBudgets'

const CARD = '/assets/cards/combat/arcturusmengsk/19.jpg'

describe('srcSetFor', () => {
  it('offers every generated width, with the primary keeping its own filename', () => {
    expect(srcSetFor(CARD)).toBe(
      '/assets/cards/combat/arcturusmengsk/19@256w.jpg 256w, ' +
        '/assets/cards/combat/arcturusmengsk/19@512w.jpg 512w, ' +
        '/assets/cards/combat/arcturusmengsk/19.jpg 1024w',
    )
  })

  it('names one candidate per generated width, and no others', () => {
    const candidates = srcSetFor(CARD)!.split(', ')
    expect(candidates).toHaveLength(CARD_WIDTHS.length)
    expect(candidates.map((c) => Number(c.split(' ')[1]!.replace('w', '')))).toEqual([
      ...CARD_WIDTHS,
    ])
  })

  it('always offers the largest — a srcset is a set of options, never a downgrade', () => {
    // This is what keeps the desktop enlarged view at full quality while a phone's hand costs
    // kilobytes: the primary is always a candidate, so a device that can show more asks for more.
    expect(srcSetFor(CARD)).toContain(`${CARD} ${CARD_PRIMARY_WIDTH}w`)
  })

  it.each([
    ['a card back', '/assets/cards/back/tassadar.jpg'],
    ['a technology card', '/assets/cards/technology/tassadar/x.jpg'],
    ['a leadership card', '/assets/cards/leadership/tassadar/back-1.jpg'],
    ['a resource card', '/assets/resources/cards/x.jpg'],
  ])('%s gets a srcset', (_label, src) => {
    expect(srcSetFor(src)).toBeDefined()
  })

  it.each([
    ['a planet marker', '/assets/planets/p1.jpg'],
    ['an order marker', '/assets/markers/orders/tassadar/build.jpg'],
    ['a data URI', 'data:image/png;base64,AAAA'],
    ['an absolute external URL', 'https://example.test/card.jpg'],
    ['an app-relative non-asset path', '/icon-192.png'],
    ['the empty string', ''],
  ])('%s gets none — no variants were generated for it', (_label, src) => {
    expect(srcSetFor(src)).toBeUndefined()
  })
})

describe('sizesFor', () => {
  it("is the element's own rendered width, rounded, in px", () => {
    expect(sizesFor(100)).toBe('100px')
    expect(sizesFor(68.4)).toBe('68px')
  })

  it.each([0, -1, NaN, Infinity])('%s yields nothing rather than a nonsense sizes', (w) => {
    expect(sizesFor(w)).toBeUndefined()
  })
})

describe('cardImageSizing — what the components spread', () => {
  it('gives both attributes for a card with a real width', () => {
    expect(cardImageSizing(CARD, 100)).toEqual({
      srcSet: srcSetFor(CARD),
      sizes: '100px',
    })
  })

  it('gives NOTHING for a non-card, so the caller renders exactly as it did before', () => {
    // The degrade rule: an art override or placeholder outside `/assets/cards` must not end up
    // with a srcset naming files that do not exist.
    expect(cardImageSizing('/assets/planets/p1.jpg', 100)).toEqual({})
  })

  it('gives the srcset but no sizes when the width is not usable', () => {
    // Without `sizes` a browser assumes 100vw and over-fetches, which is wrong but safe; inventing
    // a width would be wrong and silent.
    expect(cardImageSizing(CARD, 0)).toEqual({ srcSet: srcSetFor(CARD) })
  })

  it('the same card at different sizes differs only in `sizes`', () => {
    const small = cardImageSizing(CARD, 68)
    const large = cardImageSizing(CARD, 480)
    expect(small.srcSet).toBe(large.srcSet)
    expect(small.sizes).toBe('68px')
    expect(large.sizes).toBe('480px')
  })
})
