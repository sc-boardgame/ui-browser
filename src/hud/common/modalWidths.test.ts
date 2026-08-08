/**
 * modalWidths.test.ts — Iteration 13, M10 (docs/agents/tasks/iteration13/03-scaling-and-fit.md
 * §6.1, pinned per docs/agents/tasks/iteration13/05-testing.md §3.5).
 *
 * The bug: `min(fixed, proportional)` is a DESKTOP cap (stops a panel getting silly-wide on a 4K
 * screen). On a phone the proportional term is the SMALLER one, so the "cap" silently becomes a
 * floor-less shrink — `min(480px, 34vw)` gives 133px at a 393px viewport. The fix's shape:
 * `min(<desktop cap>, max(<content minimum>, <proportional>), 92vw)` (or, for `--modal-w`, which
 * never had a separate desktop cap to begin with, `min(92vw, max(<content minimum>, <proportional>))`).
 *
 * This file is PURE arithmetic — no jsdom `getComputedStyle` (jsdom does not resolve `calc()`/
 * `min()`/`max()`/`vw` at all) — mirroring each CSS formula as a JS function, one per token, kept
 * BYTE-FOR-BYTE in sync with the literal `src/index.css` / `ConfirmModal.tsx` declarations by the
 * "grep the source" assertions at the bottom of each describe block. `computeUiScale` is imported
 * from M1's `state/uiScale.ts` (not re-derived) so a change to the scale curve is felt here too.
 *
 * **The `@1920`/`@1280` columns are the regression guard (hazard H8, `04-milestones.md` §5): every
 * one of these four tokens must resolve to EXACTLY its pre-iteration-13 value at both desktop
 * viewports.** `@393` is asserted too, but see the note on `--modal-w` below — the actual resolved
 * value, arithmetically, is 129px, not the 361px `03` §6.1's table states; that table cell looks
 * like a transcription slip (see this file's last describe block, and the M10 report).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { computeUiScale } from '../../state/uiScale'

// ── The four formulas, mirrored from src/index.css / ConfirmModal.tsx ─────────────────────────

/** `--console-panel-w: min(480px, max(320px, 34vw), 92vw)` */
function consolePanelW(vw: number): number {
  return Math.min(480, Math.max(320, 0.34 * vw), 0.92 * vw)
}

/** `--console-panel-h: min(620px, max(280px, 70vh), 88dvh)` — `dvh` == `vh` for a fixed jsdom-less
 *  arithmetic viewport height (no dynamic browser chrome to model here). */
function consolePanelH(vh: number): number {
  return Math.min(620, Math.max(280, 0.7 * vh), 0.88 * vh)
}

/** ConfirmModal's placement width: `min(440px, max(300px, 34vw), 92vw)` */
function confirmModalW(vw: number): number {
  return Math.min(440, Math.max(300, 0.34 * vw), 0.92 * vw)
}

/** `--modal-w: min(92vw, max(calc(258px * var(--ui-scale)), 25vw))` */
function modalW(vw: number, uiScale: number): number {
  return Math.min(0.92 * vw, Math.max(258 * uiScale, 0.25 * vw))
}

/** `--modal-h: calc(100dvh - var(--modal-inset) - var(--hud-safe-bottom))` — `dvh`, not `vh`
 *  (doc `02` §1.2's fill-vs-proportion rule): this is a fill to the true bottom edge, the same
 *  category `#app-root`'s own `100dvh` height is, not a proportion like `--bottom-h`/`--topbar-h`
 *  (hazard H6). `hudSafeBottom`/`modalInset` are passed in rather than re-derived so this stays a
 *  pure function of its own inputs, mirroring `--hud-safe-bottom`'s own `calc(--bottom-h + 8px)`.
 *  `dvh` == `vh` for a fixed jsdom-less arithmetic viewport height (no dynamic browser chrome to
 *  model here) — same simplification `consolePanelH` above already makes. */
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
  it('@393 resolves to 320 — the new content floor, not the old floor-less 133.6px shrink', () => {
    expect(consolePanelW(393)).toBeCloseTo(320, 5)
  })
})

describe('03 §6.1 table — --console-panel-h: min(620px, max(280px, 70vh), 88dvh)', () => {
  it('@1920 (h=1080) resolves to 620 — byte-identical to the pre-fix min(70vh, 620px)', () => {
    expect(consolePanelH(1080)).toBeCloseTo(620, 5)
  })
  it('@1280 (h=720) resolves to 504 — byte-identical to the pre-fix min(70vh, 620px)', () => {
    expect(consolePanelH(720)).toBeCloseTo(504, 5)
  })
  it('@393 (h=852) resolves to 596.4 — the new content floor at a tall phone', () => {
    expect(consolePanelH(852)).toBeCloseTo(596.4, 5)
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

  // ── @393×852 ─────────────────────────────────────────────────────────────────────────────────
  //
  // `computeUiScale(393, 852)` is 0.5 (state/uiScale.test.ts pins this same value). At that
  // scale: `max(258 * 0.5, 25vw) = max(129, 98.25) = 129`; `min(92vw, 129) = min(361.56, 129) =
  // 129`. `03` §6.1's table originally stated `361` here (exactly `92vw` — the outer clamp
  // recorded instead of the expression evaluated); corrected in the doc, during M10, to `129` —
  // see that file's "Correction, made during M10" note directly under the table. This test was
  // written against the arithmetic first and needed no change once the doc caught up.
  it('--ui-scale is 0.5 at 393×852 (the phone reference viewport)', () => {
    expect(computeUiScale(393, 852)).toBe(0.5)
  })
  it('@393 resolves to 129, matching 03 §6.1\'s (corrected) table cell', () => {
    expect(modalW(393, computeUiScale(393, 852))).toBeCloseTo(129, 5)
  })
  it('@393 is still a real improvement over the pre-fix flat 25vw (98.25px, effectively unusable)', () => {
    const before = 0.25 * 393
    expect(modalW(393, computeUiScale(393, 852))).toBeGreaterThan(before)
  })
})

describe('02 §1.2 fill-vs-proportion rule — --modal-h takes dvh, not vh (hazard H6)', () => {
  // A fill to the true bottom edge (viewport height minus a fixed inset minus the bar-clearance
  // token) is the same category `#app-root`'s own `100dvh` height is (doc 02 §1.2), NOT a
  // proportion like `--bottom-h`/`--topbar-h` (which stay `vh` — re-deriving those mid-drag would
  // reproject a drag's own hit test, hazard H6). This gap fell between M1 (which owned the `dvh`
  // sweep) and M10 (whose §6.1 spec only listed `--modal-w`) — closed here.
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
    // The two groups run from `--modal-inset` through `--console-tabbar-h` (the last M10-owned
    // declaration before `:root`'s closing brace) — everything in between is scanned, comments
    // included, so a stray literal anywhere in the group (not just inside a declaration this file
    // already knows the name of) would still fail this.
    const start = css.indexOf('--modal-inset:')
    const end = css.indexOf('--console-tabbar-h:')
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    const group = css.slice(start, css.indexOf(';', end) + 1)
    expect(group).not.toMatch(/\b100vh\b/)
    // Scanned by hand too (report): --modal-w/--console-panel-w are `vw`, not `vh`, so they were
    // never candidates; --console-panel-h was already fixed by this milestone's earlier commit;
    // --modal-inset/--console-font/--console-tabbar-h are fixed px/font-family, not viewport units
    // at all. --modal-h was the one gap. Nothing else in either group is a fill-to-bottom `vh`.
  })
})

// ── Keep this file's mirrored formulas honest against the real source ─────────────────────────

const srcRoot = fileURLToPath(new URL('../../..', import.meta.url))

describe('source of truth — the mirrored formulas above match the literal CSS/TSX declarations', () => {
  it('src/index.css declares --console-panel-w and --console-panel-h exactly as mirrored', () => {
    const css = readFileSync(`${srcRoot}/src/index.css`, 'utf8')
    expect(css).toContain('--console-panel-w: min(480px, max(320px, 34vw), 92vw);')
    expect(css).toContain('--console-panel-h: min(620px, max(280px, 70vh), 88dvh);')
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
