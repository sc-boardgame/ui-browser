import { describe, expect, it } from 'vitest'
import { inPlayEnlargedRect, promptEnlargedRect, stagingBelowEnlargedRect } from './cardEnlargeAnchor'
import { inventoryLeftEdgePx, stagingRectPx } from '../build/buildLayout'
import { computeUiScale } from '../../state/uiScale'
import { CARD_ASPECT } from './cardGeometry'

/**
 * The `'stagingBelow'` anchor (reported live: hovering a technology tile threw the enlarged card
 * up over the Inventory panel it was hovered in). The claims worth pinning are RELATIONAL — it sits
 * left of the Inventory panel, below Staging, above the bottom bar — not any particular pixel, so
 * re-tuning `buildLayout.ts`'s panel geometry can't quietly reintroduce the overlap.
 */
describe('stagingBelowEnlargedRect', () => {
  const VIEWPORTS: [number, number][] = [
    [1920, 1080],
    [1440, 900],
    [2560, 1440],
    [1280, 720],
  ]

  it('sits BELOW the Staging panel, never over it', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      expect(rect.top, `${w}x${h}`).toBeGreaterThanOrEqual(stagingRectPx(w, h).bottom)
    }
  })

  it('sits LEFT of the Inventory panel — the one it used to cover', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      expect(rect.left + rect.width, `${w}x${h}`).toBeLessThanOrEqual(inventoryLeftEdgePx(w))
    }
  })

  it('starts at the Staging column`s own left edge — "further to the left", as asked', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      const staging = stagingRectPx(w, h)
      expect(rect.left, `${w}x${h}`).toBeGreaterThanOrEqual(staging.left)
      // Hugs that edge rather than floating mid-band.
      expect(rect.left - staging.left, `${w}x${h}`).toBeLessThan(20)
    }
  })

  it('stays inside the free band vertically — clear of the bottom bar', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      // `mapDropBandPx`'s bottom IS the bottom bar's top edge; the card must not cross it.
      expect(rect.top + rect.height, `${w}x${h}`).toBeLessThanOrEqual(h)
    }
  })

  it('keeps the card`s printed aspect ratio', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      expect(rect.height / rect.width, `${w}x${h}`).toBeCloseTo(CARD_ASPECT, 6)
    }
  })

  it('is PROMINENT — comfortably bigger than the preview-anchored 340px cap', () => {
    for (const [w, h] of VIEWPORTS) {
      expect(stagingBelowEnlargedRect(w, h).width, `${w}x${h}`).toBeGreaterThan(200)
    }
    // On a normal desktop the band gives it more than the old cap could ever offer.
    expect(stagingBelowEnlargedRect(1920, 1080).width).toBeGreaterThan(340)
  })

  it('never degenerates on an absurdly short window — clamps rather than collapsing', () => {
    // ⚠ 1280x300 now takes the PHONE branch (300 <= PHONE_MAX_HEIGHT_PX), so this row no longer
    // exercises the band arithmetic it was written for. Kept anyway, and deliberately: the claim is
    // "no viewport makes this return something degenerate", which is true of both branches and is
    // exactly the kind of thing a branch added later can break. The band's own short-window
    // behaviour is covered by the 1280x720 entry in VIEWPORTS above.
    const rect = stagingBelowEnlargedRect(1280, 300)
    expect(rect.width).toBeGreaterThanOrEqual(200)
    expect(Number.isFinite(rect.top)).toBe(true)
  })
})

/**
 * The phone branch (maintainer, live device): *"when long pressing a technology card in the
 * inventory ui, it appears under the staging area. For mobile devices, we need the technology card
 * to appear over the staging area (at the top of the screen)."*
 *
 * The desktop claims above are all RELATIONAL against the build layout's panels. These are too, and
 * against the same panels — the relation is simply inverted: the card must now be ON the Staging
 * panel rather than clear of it. Asserted against `stagingRectPx` rather than against pixel
 * literals, for the same reason the desktop block gives: re-tuning `STAGING_PLACEMENT` must not be
 * able to quietly undo this.
 */
describe('stagingBelowEnlargedRect — phone-sized viewports put the card OVER the Staging panel', () => {
  const PHONES: [number, number, string][] = [
    [393, 852, 'iPhone 15 Pro portrait'],
    [852, 393, 'iPhone 15 Pro landscape'],
    [360, 740, 'small Android portrait'],
  ]

  it.each(PHONES)('%s x %s (%s): the card is pinned to the TOP of the viewport', (w, h) => {
    // Stated against the VIEWPORT, not against Staging's own top edge. An earlier draft asserted
    // `rect.top < staging.top` and failed by 2px in landscape — Staging's `2.5vh` is 9.8px on a
    // 393px-tall screen, below this rect's 12px margin. That 2px is an artifact of a proportional
    // panel inset on a short viewport and has nothing to do with the report; "at the top of the
    // screen" is the requirement, and the overlap below is what makes it cover Staging.
    const rect = stagingBelowEnlargedRect(w, h)
    expect(rect.top).toBeLessThanOrEqual(16)
    expect(rect.top).toBeGreaterThanOrEqual(0)
  })

  it.each(PHONES)('%s x %s (%s): it OVERLAPS Staging vertically — the whole point of the report', (w, h) => {
    const rect = stagingBelowEnlargedRect(w, h)
    const staging = stagingRectPx(w, h)
    // Not merely "starts higher": it must actually cover the panel, or it is just a smaller version
    // of the same complaint.
    expect(rect.top + rect.height).toBeGreaterThan(staging.top)
  })

  it.each(PHONES)('%s x %s (%s): it is pinned LEFT, not centred', (w, h) => {
    // > **CORRECTION (maintainer follow-up: "it now opens in the middle of the screen — move it
    // > further to the left").** This row asserted centring. Left-pinning also makes the two
    // > branches agree — the desktop rect sits at the band's own left edge, from the original
    // > "prominently displayed further to the left" report — so the anchor now has one horizontal
    // > rule instead of two.
    const rect = stagingBelowEnlargedRect(w, h)
    expect(rect.left).toBeGreaterThanOrEqual(0)
    // Hard against the margin, and nowhere near centre. Asserted as both, so a future change that
    // drifts it rightwards without fully re-centring it still fails.
    expect(rect.left).toBeLessThanOrEqual(16)
    expect(rect.left).toBeLessThan((w - rect.width) / 2)
  })

  it.each(PHONES)('%s x %s (%s): it keeps the printed aspect and stays readable', (w, h) => {
    const rect = stagingBelowEnlargedRect(w, h)
    expect(rect.height / rect.width).toBeCloseTo(CARD_ASPECT, 6)
    expect(rect.width).toBeGreaterThanOrEqual(200)
  })

  it('does not take the whole screen — a transient preview must not become the app', () => {
    // The one thing a "make it bigger" fix can get wrong in the other direction.
    const rect = stagingBelowEnlargedRect(393, 852)
    expect(rect.top + rect.height).toBeLessThan(852)
  })

  it('the DESKTOP branch is untouched — same viewport, one pixel wider, and the band is back', () => {
    // The boundary asserted end-to-end rather than only in `isPhoneSizedViewport`: at 768x1024 this
    // must be the band rect (below Staging), and at 767x1024 the phone rect (above it).
    const desktop = stagingBelowEnlargedRect(768, 1024)
    const phone = stagingBelowEnlargedRect(767, 1024)
    expect(desktop.top).toBeGreaterThan(stagingRectPx(768, 1024).top)
    expect(phone.top).toBeLessThan(stagingRectPx(767, 1024).top)
  })
})

/**
 * `promptEnlargedRect` — the `'prompt'` anchor (iteration 14, M8, docs
 * .../iteration14/05-prominent-display-and-touch.md §2.2). Unlike `'stagingBelow'` above, this
 * anchor takes NO card-specific input at all (no preview rect, no card id) — that is the whole
 * fix for *"clicking the card opens it in a prominent display… this prominent display position
 * should be fixed, currently it is slightly relative to the cards position in the hand"*. Numbers
 * are PORTED from `verify-geometry.mjs`'s `promptEnlargedRect` section, not re-derived — hazard H9
 * is exactly the trap a hand-computed table falls into at a non-1 `--ui-scale`.
 *
 * [Iteration 14, live feedback: *"Make the prominent view of cards appear on the right side of the
 * screen, not in the center."*] The rects below are the RIGHT-anchored ones (`left` is now
 * `vw - width - 8 * scale`, i.e. `--hud-gap`-equivalent clear of the right edge — the same inset
 * `BottomHud.css`'s `.hud-bottom-hud__cluster--right` uses); the SIZE of each rect (`width`/
 * `height`) is unchanged from the centred version — only where it sits moved.
 */
describe('promptEnlargedRect', () => {
  it('reproduces §2.2`s four resolved rects', () => {
    // 1280x720, scale 1 -> 307.2 x 474, right-anchored (8px gap), top 0.
    let rect = promptEnlargedRect(1280, 720, computeUiScale(1280, 720))
    expect(rect.width).toBeCloseTo(307.2, 1)
    expect(rect.height).toBeCloseTo(474, 0)
    expect(rect.left).toBeCloseTo(964.8, 1)
    expect(rect.top).toBe(0)

    // 1920x1080, scale 1 -> 460 x 709.7, right-anchored (8px gap), top 0.
    rect = promptEnlargedRect(1920, 1080, computeUiScale(1920, 1080))
    expect(rect.width).toBeCloseTo(460, 1)
    expect(rect.height).toBeCloseTo(709.7, 0)
    expect(rect.left).toBeCloseTo(1452, 1)
    expect(rect.top).toBe(0)

    // 1280x600 — the height cap binds (`PROMPT_MAX_HEIGHT_FRACTION`), scale 0.8(3), gap 6.67px.
    rect = promptEnlargedRect(1280, 600, computeUiScale(1280, 600))
    expect(rect.width).toBeCloseTo(264.4, 1)
    expect(rect.height).toBeCloseTo(408, 0)
    expect(rect.left).toBeCloseTo(1008.9, 1)
    expect(rect.top).toBe(0)

    // 393x852 — phone-sized: delegates to `phoneTopEnlargedRect`, unchanged from `main`. Asserted
    // by equality against that function's own contract (pinned to the LEFT margin, near the top),
    // not against `stagingBelowEnlargedRect`'s phone branch — same underlying helper, but this is
    // the `'prompt'` anchor's own entry point into it.
    rect = promptEnlargedRect(393, 852, computeUiScale(393, 852))
    expect(rect.top).toBeGreaterThanOrEqual(0)
    expect(rect.top).toBeLessThanOrEqual(16)
    expect(rect.left).toBeGreaterThanOrEqual(0)
    expect(rect.left).toBeLessThanOrEqual(16)
    expect(rect.height / rect.width).toBeCloseTo(CARD_ASPECT, 6)
  })

  it('keeps the card`s printed aspect ratio on every desktop branch', () => {
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [1280, 600],
    ] as const) {
      const rect = promptEnlargedRect(w, h, computeUiScale(w, h))
      expect(rect.height / rect.width, `${w}x${h}`).toBeCloseTo(CARD_ASPECT, 6)
    }
  })

  it('never shrinks below the readability floor', () => {
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [1280, 600],
      [900, 500],
    ] as const) {
      expect(promptEnlargedRect(w, h, computeUiScale(w, h)).width, `${w}x${h}`).toBeGreaterThanOrEqual(200)
    }
  })

  it('is anchored to the RIGHT edge of the viewport, not offset by anything card-specific', () => {
    const w = 1280
    const h = 720
    const scale = computeUiScale(w, h)
    const rect = promptEnlargedRect(w, h, scale)
    expect(rect.left).toBeCloseTo(w - rect.width - 8 * scale, 6)
  })

  // [Iteration 14, live feedback: "Make the prominent view of cards appear on the right side of
  // the screen, not in the center."] Would fail if this anchor silently reverted to centring.
  it('sits right-of-centre at every desktop reference viewport', () => {
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [1280, 600],
    ] as const) {
      const rect = promptEnlargedRect(w, h, computeUiScale(w, h))
      expect(rect.left, `${w}x${h}`).toBeGreaterThan(w / 2)
      // Not just right-of-centre — hugging the right edge, the way the hand/pile cluster does.
      expect(rect.left + rect.width, `${w}x${h}`).toBeGreaterThan(w * 0.9)
    }
  })

  it('is the whole point of the milestone: PURE and DOM-free — repeated calls at a fixed viewport, standing in for 7 different hand cards, are identical', () => {
    // `promptEnlargedRect` has no per-card parameter at all, so this is close to definitional —
    // and that IS the fix: `computeEnlargedPosition` (the `'preview'` anchor this replaces for the
    // hand) took a `previewRect` that differs per card in the fan; this anchor takes none. See
    // `CardEnlargedOverlay.test.tsx`'s integration-level version of this same assertion, which
    // drives it through `<CardEnlargedOverlay anchor="prompt">` with 7 DISTINCT preview rects to
    // prove they're ignored end to end, not just that the pure function has no such parameter.
    const results = Array.from({ length: 7 }, () => promptEnlargedRect(1280, 720, 1))
    for (const rect of results) {
      expect(rect).toEqual(results[0])
    }
  })
})

describe('inPlayEnlargedRect — the in-play panels always enlarge on the right edge', () => {
  it('equals the prompt rect on a desktop', () => {
    const scale = computeUiScale(1440, 900)
    expect(inPlayEnlargedRect(1440, 900, scale)).toEqual(promptEnlargedRect(1440, 900, scale))
  })

  it('keeps the phone rect size but pins it to the right edge', () => {
    for (const [w, h] of [[844, 390], [393, 852]] as const) {
      const scale = computeUiScale(w, h)
      const prompt = promptEnlargedRect(w, h, scale)
      const rect = inPlayEnlargedRect(w, h, scale)
      expect(rect.width).toBe(prompt.width)
      expect(rect.top).toBe(prompt.top)
      expect(rect.left + rect.width).toBeLessThanOrEqual(w)
      expect(rect.left).toBeGreaterThan(w / 2 - rect.width)
    }
  })
})
