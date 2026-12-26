/**
 * modalWidths.test.ts.
 *
 * The fix's shape: `min(<desktop cap>, max(<content minimum>, <proportional>), 92vw)` (or, for
 * `--modal-w`, which never had a separate desktop cap to begin with, `min(92vw, max(<content
 * minimum>, <proportional>))`).
 *
 * **The `@1920`/`@1280` columns are the regression guard: every one of these four tokens must
 * resolve to EXACTLY its pre-iteration-13 value at both desktop viewports.**
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { computeUiScale } from '../../state/uiScale'

// ── The four formulas, mirrored from src/index.css / ConfirmModal.tsx ─────────────────────────

/**
 * `--console-panel-w: min(480px, max(320px, 34vw), 92vw)`
 *
 * Scaling it (as `--modal-w`'s floor is scaled) was tried and reverted: the console's chrome is
 * fixed-px and CLIPS rather than reflowing, so a 160px frame at `--ui-scale: 0.5` only cut more
 * off.
 */
function consolePanelW(vw: number): number {
  return Math.min(480, Math.max(320, 0.34 * vw), 0.92 * vw)
}

/**
 * `--console-panel-h: min(620px, max(calc(280px * var(--ui-scale)), 70vh), 88dvh, calc(100dvh -
 * --topbar-h - --safe-top - --hud-gap - --hud-safe-bottom))`
 * - the floor scales (a minimum HEIGHT, unlike the width floor, has no fixed-px content behind
 *   it);
 * - the fourth term exists at all.
 */
function consolePanelH(vh: number, dvh: number, uiScale: number, barClearance: number): number {
  return Math.min(620, Math.max(280 * uiScale, 0.7 * vh), 0.88 * dvh, barClearance)
}

/** ConfirmModal's placement width: `min(440px, max(300px, 34vw), 92vw)` */
function confirmModalW(vw: number): number {
  return Math.min(440, Math.max(300, 0.34 * vw), 0.92 * vw)
}

/** `--modal-w: min(92vw, max(calc(258px * var(--ui-scale)), 25vw))` */
function modalW(vw: number, uiScale: number): number {
  return Math.min(0.92 * vw, Math.max(258 * uiScale, 0.25 * vw))
}

/**
 * `--modal-h: calc(100dvh - var(--modal-inset) - var(--hud-safe-bottom))` — `dvh`, not `vh`:
 * this is a fill to the true bottom edge, the same category `#app-root`'s own `100dvh` height
 * is, not a proportion like `--bottom-h`/`--topbar-h`.
 */
function modalH(vh: number, modalInset: number, hudSafeBottom: number): number {
  return vh - modalInset - hudSafeBottom
}

// ── §6.1's table, verbatim ─────────────────────────────────────────────────────────────────────

describe('03 §6.1 table — --console-panel-w: min(480px, max(320px, 34vw), 92vw)', () => {
  it('@1920 resolves to 480 — byte-identical to the pre-fix min(480px, 34vw) (regression guard)', () => {
    expect(consolePanelW(1920)).toBeCloseTo(480, 5)
  })
  it('@1280 resolves to 435.2 — byte-identical to the pre-fix min(480px, 34vw) (regression guard)', () => {
    expect(consolePanelW(1280)).toBeCloseTo(435.2, 5)
  })
  it('@393 resolves to 320 — the content floor, deliberately NOT scaled (see the block below)', () => {
    expect(consolePanelW(393)).toBeCloseTo(320, 5)
  })
})

describe('03 §6.1 table — --console-panel-h, with the bar-clearance term', () => {
  const h = (w: number, vh: number) => {
    const c = chrome(w, vh, vh)
    return consolePanelH(vh, vh, c.scale, c.barClearance)
  }

  it('@1920 (h=1080) resolves to 620 — byte-identical to the pre-fix min(70vh, 620px)', () => {
    expect(h(1920, 1080)).toBeCloseTo(620, 5)
  })
  it('@1280 (h=720) resolves to 504 — byte-identical to the pre-fix min(70vh, 620px)', () => {
    expect(h(1280, 720)).toBeCloseTo(504, 5)
  })
  it('@393 (h=852) resolves to 596.4 — 70vh wins the max() on a tall phone, floor or no floor', () => {
    expect(h(393, 852)).toBeCloseTo(596.4, 5)
  })
  it('@740×360 resolves to 252 (70vh), not the unscaled 280px floor that overflowed the bottom bar', () => {
    expect(h(740, 360)).toBeCloseTo(252, 5)
  })
})

// ── Which floors scale, and which deliberately do not ──
// Three floors, three answers, one deciding question — "do this surface's contents scale, or do
// they clip?" — not "does it look like the token next to it?". Recorded as assertions because
// the symmetry argument is genuinely tempting and was made once already:
//   --modal-w        floor SCALES   — the resource modal's contents scale (`scaledPx`, `--space-*`)

describe('the three content floors — two scale, one deliberately does not', () => {
  it('src/index.css states each floor in the form its own surface requires', () => {
    const css = readFileSync(`${srcRoot}/src/index.css`, 'utf8')
    expect(css).toContain('max(320px, 34vw)') // --console-panel-w — bare, on purpose
    expect(css).toContain('max(calc(280px * var(--ui-scale)), 70vh)') // --console-panel-h
    expect(css).toContain('max(calc(258px * var(--ui-scale)), 25vw)') // --modal-w
  })

  it('src/index.css records WHY the width floor is exempt, so the symmetry argument cannot be re-made silently', () => {
    const css = readFileSync(`${srcRoot}/src/index.css`, 'utf8')
    expect(css).toMatch(
      /BARE px, DELIBERATELY[\s\S]{0,2000}--console-panel-w: min\(480px, max\(320px, 34vw\), 92vw\);/,
    )
  })

  it('scaling a floor is a no-op at --ui-scale 1 — the whole desktop-identity argument (H8)', () => {
    for (const [w, vh] of [
      [1920, 1080],
      [1280, 720],
    ] as const) {
      const c = chrome(w, vh, vh)
      expect(c.scale).toBe(1)
      // The pre-fix formulas, with their bare-px floors, spelled out literally:
      expect(consolePanelW(w)).toBeCloseTo(Math.min(480, Math.max(320, 0.34 * w), 0.92 * w), 10)
      expect(consolePanelH(vh, vh, c.scale, c.barClearance)).toBeCloseTo(
        Math.min(620, Math.max(280, 0.7 * vh), 0.88 * vh),
        10,
      )
    }
  })

  it('the bar-clearance term cannot bind at either desktop viewport — it is inert there (H8)', () => {
    // 1280×720: 720 − 43.2 − 8 − 128 = 540.8, above the 504 the other terms select.
    // 1920×1080: 1080 − 56 − 8 − 186.2 = 829.8, above 620.
    expect(chrome(1280, 720, 720).barClearance).toBeCloseTo(540.8, 5)
    expect(chrome(1920, 1080, 1080).barClearance).toBeCloseTo(829.8, 5)
    expect(chrome(1280, 720, 720).barClearance).toBeGreaterThan(504)
    expect(chrome(1920, 1080, 1080).barClearance).toBeGreaterThan(620)
  })
})

// ── Does the panel actually FIT? Both axes, six viewports ──
// This block pins the second.
//
// The surface it must clear at the bottom is the bottom bar's TOP edge, `100dvh - --bottom-h -
// --safe-bottom` (BottomBar is bottom-anchored inside `#app-root`, which is `100dvh` tall).

const clamp = (min: number, v: number, max: number) => Math.min(Math.max(v, min), max)

/**
 * Mirrors `src/index.css`'s `--topbar-h`/`--bottom-h`/`--hud-gap`/`--hud-safe-bottom` and the
 * fourth `min` term of `--console-panel-h` (the same shape `state/tokenBudget.test.ts` mirrors —
 * kept local rather than imported for the reason that file states: these are CSS declarations,
 * not exported TS).
 */
function chrome(w: number, vh: number, dvh: number) {
  const s = computeUiScale(w, vh)
  const gap = 8 * s
  const topbar = clamp(40 * s, vh * 0.06, 56 * s)
  const bottom = clamp(120 * s, vh * 0.165, 200 * s)
  const hudSafeBottom = bottom + 8 // --hud-safe-bottom: calc(--bottom-h + --safe-bottom + 8px)
  return {
    scale: s,
    gap,
    topbar,
    bottom,
    hudSafeBottom,
    barClearance: dvh - topbar - gap - hudSafeBottom,
  }
}

function panelBox(w: number, vh: number, dvh: number) {
  const c = chrome(w, vh, dvh)
  const width = consolePanelW(w)
  const height = consolePanelH(vh, dvh, c.scale, c.barClearance)
  return {
    left: w - c.gap - width,
    right: w - c.gap,
    top: c.topbar + c.gap,
    bottom: c.topbar + c.gap + height,
    barTop: dvh - c.bottom,
    width,
    height,
  }
}

/**
 * The four reference viewports of `04-milestones.md` §2, plus the two Android sizes from the
 * device report. `height`/`bottom` are the no-address-bar (`dvh` == `vh`) column.
 */
const PANEL_FIT: Array<{
  label: string
  w: number
  h: number
  width: number
  height: number
  bottom: number
  barTop: number
}> = [
  {
    label: '393×852 phone portrait',
    w: 393,
    h: 852,
    width: 320,
    height: 596.4,
    bottom: 628.4,
    barTop: 752,
  },
  {
    label: '852×393 phone landscape',
    w: 852,
    h: 393,
    width: 320,
    height: 275.1,
    bottom: 303.05,
    barTop: 327.5,
  },
  {
    label: '820×1180 tablet portrait',
    w: 820,
    h: 1180,
    width: 320,
    height: 620,
    bottom: 661,
    barTop: 1051.875,
  },
  {
    label: '1280×720 desktop minimum',
    w: 1280,
    h: 720,
    width: 435.2,
    height: 504,
    bottom: 555.2,
    barTop: 600,
  },
  {
    label: '360×740 android portrait',
    w: 360,
    h: 740,
    width: 320,
    height: 518,
    bottom: 550,
    barTop: 640,
  },
  {
    label: '740×360 android landscape',
    w: 740,
    h: 360,
    width: 320,
    height: 252,
    bottom: 277.6,
    barTop: 300,
  },
]

/** A mobile browser with its address bar showing: the visible (`dvh`) viewport is ~14% shorter than
 *  the large (`vh`) one that `70vh`/`--bottom-h`/`--topbar-h` are proportions of. Applied to the
 *  four MOBILE rows only — a desktop window has no dynamic viewport, so `dvh` == `vh` there and
 *  pretending otherwise would assert a fiction. */
const ADDRESS_BAR_DVH = 0.86

describe('the console panel fits — both axes, at every reference viewport', () => {
  it.each(PANEL_FIT.map((v) => [v.label, v] as const))('%s', (_label, v) => {
    const box = panelBox(v.w, v.h, v.h)
    expect(box.width).toBeCloseTo(v.width, 2)
    expect(box.height).toBeCloseTo(v.height, 2)
    expect(box.bottom).toBeCloseTo(v.bottom, 2)
    expect(box.barTop).toBeCloseTo(v.barTop, 2)

    // Horizontal: the whole panel is inside the viewport, gap included on the right.
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(v.w)
    // Vertical: the bottom edge clears the bottom bar's top edge.
    expect(box.bottom).toBeLessThanOrEqual(box.barTop)
  })

  it.each(PANEL_FIT.filter((v) => v.w < 1000).map((v) => [v.label, v] as const))(
    '%s — with the address bar showing (dvh = 0.86 × vh)',
    (_label, v) => {
      const box = panelBox(v.w, v.h, v.h * ADDRESS_BAR_DVH)
      expect(box.left).toBeGreaterThanOrEqual(0)
      expect(box.right).toBeLessThanOrEqual(v.w)
      expect(box.bottom).toBeLessThanOrEqual(box.barTop)
      // The clearance term is a FILL to `--hud-safe-bottom`, whose own `+ 8px` breathing gap is
      // what the panel then keeps: whenever that term binds, the clearance is exactly 8px.
      expect(box.barTop - box.bottom).toBeGreaterThanOrEqual(8 - 1e-9)
    },
  )

  it('the pre-fix expression really did go through the bar — 5.6px dry, 48.45px with an address bar', () => {
    // Both halves of the device report, reconstructed rather than merely absent.
    const beforeH = (vh: number, dvh: number) => Math.min(620, Math.max(280, 0.7 * vh), 0.88 * dvh)

    const dry = chrome(740, 360, 360)
    expect(beforeH(360, 360)).toBeCloseTo(280, 5) // the floor won the max(): 280 > 70vh = 252
    expect(dry.topbar + dry.gap + beforeH(360, 360) - (360 - dry.bottom)).toBeCloseTo(5.6, 5)

    const wet = chrome(740, 360, 360 * ADDRESS_BAR_DVH)
    expect(
      wet.topbar +
        wet.gap +
        beforeH(360, 360 * ADDRESS_BAR_DVH) -
        (360 * ADDRESS_BAR_DVH - wet.bottom),
    ).toBeCloseTo(48.45, 1)

    const p = chrome(360, 740, 740 * ADDRESS_BAR_DVH)
    expect(p.topbar + p.gap + beforeH(740, 740) - (740 - p.bottom)).toBeLessThan(0) // fits dry
    expect(
      p.topbar + p.gap + beforeH(740, 740 * ADDRESS_BAR_DVH) - (740 * ADDRESS_BAR_DVH - p.bottom),
    ).toBeCloseTo(13.6, 1)
  })

  it('a 320px-wide device never overflowed horizontally — 92vw already capped it (294.4px)', () => {
    // Recorded because the defect report listed this as a fourth overflowing case. It is not one:
    // `min(480px, max(320px, 34vw), 92vw)` selects the 92vw term at 320px wide, so the panel was
    // 294.4px + a 4px gap = 298.4 of 320 both before and after.
    expect(consolePanelW(320)).toBeCloseTo(294.4, 5)
    expect(consolePanelW(320) + 8 * computeUiScale(320, 568)).toBeLessThanOrEqual(320)
  })

  it("mirrors ConsolePanel.css's actual placement — top/right/width/height, safe insets included", () => {
    const css = readFileSync(`${srcRoot}/src/console/ConsolePanel.css`, 'utf8')
    expect(css).toContain('top: calc(var(--topbar-h) + var(--safe-top) + var(--hud-gap));')
    expect(css).toContain('right: calc(var(--hud-gap) + var(--safe-right));')
    expect(css).toContain('width: var(--console-panel-w);')
    expect(css).toContain('height: var(--console-panel-h);')
  })

  it('--console-panel-h subtracts the same --safe-top that .console-panel adds — one contract, both edges', () => {
    // If the top gained a notch inset and the height did not lose it, the panel would simply walk
    // down the screen by the height of the notch and re-break the bottom edge on exactly the
    // devices the inset was added for.
    const css = readFileSync(`${srcRoot}/src/index.css`, 'utf8').replace(/\s+/g, ' ')
    expect(css).toContain(
      'calc(100dvh - var(--topbar-h) - var(--safe-top) - var(--hud-gap) - var(--hud-safe-bottom))',
    )
  })
})

describe('03 §6.1 table — ConfirmModal width: min(440px, max(300px, 34vw), 92vw)', () => {
  it('@1920 resolves to 440 — byte-identical to the pre-fix min(440px, 34vw)', () => {
    expect(confirmModalW(1920)).toBeCloseTo(440, 5)
  })
  it('@1280 resolves to 435.2 — byte-identical to the pre-fix min(440px, 34vw)', () => {
    expect(confirmModalW(1280)).toBeCloseTo(435.2, 5)
  })
  it('@393 resolves to 300 — the new content floor, not the old floor-less 133.6px shrink', () => {
    expect(confirmModalW(393)).toBeCloseTo(300, 5)
  })
})

describe('03 §6.1 table — --modal-w: min(92vw, max(calc(258px * var(--ui-scale)), 25vw))', () => {
  it('--ui-scale is 1 at both desktop reference viewports (H8 precondition)', () => {
    expect(computeUiScale(1920, 1080)).toBe(1)
    expect(computeUiScale(1280, 720)).toBe(1)
  })

  it('@1920 resolves to 480 — byte-identical to the pre-fix flat 25vw', () => {
    expect(modalW(1920, computeUiScale(1920, 1080))).toBeCloseTo(480, 5)
  })
  it('@1280 resolves to 320 — byte-identical to the pre-fix flat 25vw', () => {
    expect(modalW(1280, computeUiScale(1280, 720))).toBeCloseTo(320, 5)
  })

  // ── @393×852 ──
  // `computeUiScale(393, 852)` is 0.5 (state/uiScale.test.ts pins this same value). At that
  // scale: `max(258 * 0.5, 25vw) = max(129, 98.25) = 129`; `min(92vw, 129) = min(361.56, 129) =
  // 129`.
  it('--ui-scale is 0.5 at 393×852 (the phone reference viewport)', () => {
    expect(computeUiScale(393, 852)).toBe(0.5)
  })
  it("@393 resolves to 129, matching 03 §6.1's (corrected) table cell", () => {
    expect(modalW(393, computeUiScale(393, 852))).toBeCloseTo(129, 5)
  })
  it('@393 is still a real improvement over the pre-fix flat 25vw (98.25px, effectively unusable)', () => {
    const before = 0.25 * 393
    expect(modalW(393, computeUiScale(393, 852))).toBeGreaterThan(before)
  })
})

describe('02 §1.2 fill-vs-proportion rule — --modal-h takes dvh, not vh (hazard H6)', () => {
  // A fill to the true bottom edge (viewport height minus a fixed inset minus the bar-clearance
  // token) is the same category `#app-root`'s own `100dvh` height is, NOT a proportion like
  // `--bottom-h`/`--topbar-h`.
  it('resolves sanely at a representative viewport (arithmetic sanity, not a table pin — 02 §1.2 has none)', () => {
    // 720 (viewport h) - 16 (--modal-inset) - 128 (--hud-safe-bottom at 1280×720: bottom-h 120 + 8)
    expect(modalH(720, 16, 128)).toBe(576)
  })

  it('src/index.css declares --modal-h with 100dvh, not 100vh', () => {
    const css = readFileSync(`${srcRoot}/src/index.css`, 'utf8')
    expect(css).toContain('--modal-h: calc(100dvh - var(--modal-inset) - var(--hud-safe-bottom));')
  })

  it('no bare 100vh remains anywhere in --modal-*/--console-panel-* (the two groups M10 owns)', () => {
    const css = readFileSync(`${srcRoot}/src/index.css`, 'utf8')
    // The two groups run from `--modal-inset` through `--console-tabbar-h` — everything in
    // between is scanned, comments included, so a stray literal anywhere in the group (not just
    // inside a declaration this file already knows the name of) would still fail this.
    const start = css.indexOf('--modal-inset:')
    const end = css.indexOf('--console-tabbar-h:')
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    const group = css.slice(start, css.indexOf(';', end) + 1)
    expect(group).not.toMatch(/\b100vh\b/)
    // Nothing else in either group is a fill-to-bottom `vh`.
  })
})

// ── Keep this file's mirrored formulas honest against the real source ─────────────────────────

const srcRoot = fileURLToPath(new URL('../../..', import.meta.url))

describe('source of truth — the mirrored formulas above match the literal CSS/TSX declarations', () => {
  it('src/index.css declares --console-panel-w and --console-panel-h exactly as mirrored', () => {
    const css = readFileSync(`${srcRoot}/src/index.css`, 'utf8')
    expect(css).toContain('--console-panel-w: min(480px, max(320px, 34vw), 92vw);')
    // `--console-panel-h` is four terms and is authored across several lines, so it is matched
    // whitespace-insensitively rather than as one literal string.
    expect(css.replace(/\s+/g, ' ')).toContain(
      '--console-panel-h: min( 620px, max(calc(280px * var(--ui-scale)), 70vh), 88dvh, ' +
        'calc(100dvh - var(--topbar-h) - var(--safe-top) - var(--hud-gap) - var(--hud-safe-bottom)) );',
    )
  })

  it('src/index.css declares --modal-w exactly as mirrored', () => {
    const css = readFileSync(`${srcRoot}/src/index.css`, 'utf8')
    expect(css).toContain('--modal-w: min(92vw, max(calc(258px * var(--ui-scale)), 25vw));')
  })

  it('ConfirmModal.tsx declares its placement width exactly as mirrored', () => {
    const tsx = readFileSync(`${srcRoot}/src/hud/common/ConfirmModal.tsx`, 'utf8')
    expect(tsx).toContain("width: 'min(440px, max(300px, 34vw), 92vw)',")
  })
})
