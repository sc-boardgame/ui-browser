/**
 * consolePanelHeaderChrome.test.ts — live device defect follow-up #2 (maintainer ruling, after
 * follow-up #1 landed in 398579f): *"the 'header' of the console is just too big."* At 852x393 the
 * panel resolves to ~275px tall (`modalWidths.test.ts`'s `PANEL_FIT` table). `.console-panel__header`,
 * `.console-panel__statusline`, and `.console-tabbar` are all `flex: 0 0 auto` in `ConsolePanel.css`
 * — they never shrink — so their combined built height comes straight out of `.console-tabpanes`'
 * share (the one `flex: 1 1 auto; min-height: 0` item) before the tab pane sees anything.
 *
 * ⚠️ HONESTY, same class as `dnd/touchAction.test.ts` and `hud/common/modalWidths.test.ts`'s own
 * notes: jsdom resolves no `calc()`/`min()`/`max()` and performs no real layout — a `getComputedStyle`
 * read here would report nothing useful, and even a real desktop-Chrome render would not stand in for
 * the reporting device (a real iPhone), whose native form-control chrome (in `ConnectBar.css`'s
 * `.console-connect`, tightened by follow-up #3 below) is known to render taller than the same CSS
 * does on desktop. This file has two honest instruments, not a "prove the fix works" one:
 *
 *  1. CSS-TEXT assertions (grep-shaped, the `dnd/touchAction.test.ts` idiom) pin the concrete
 *     dimension edits themselves, so a later change cannot silently regress them.
 *  2. A pure-arithmetic model of ONLY the chrome pieces each follow-up touched — mirroring
 *     `modalWidths.test.ts`'s "one JS function per CSS formula" idiom, with the same assumptions
 *     spelled out (line-height "normal" ~1.2 for the monospace stack where unset; standard
 *     content-box UA sizing where a follow-up hasn't normalized it yet; the pre-fix numbers were
 *     reported alongside each fix, not re-derived here) — proving only that the AFTER model is
 *     smaller than the BEFORE one it replaces, and that it no longer depends on `--ui-scale` at all
 *     (every dimension these follow-ups touched is now flat px, matching `--console-tabbar-h`'s and
 *     the width floor's own established "console chrome is fixed-px, not scaled" convention — see
 *     index.css's `--console-panel-w` comment). It does NOT prove the real device now shows more of
 *     the log/actions content — only a phone can prove that (hazard H12, same as every other
 *     geometry test in this codebase, and the same instrument limit noted in `ConnectBar.css`'s own
 *     follow-up #3 comments: a headless browser could not be installed here either — the proxy
 *     blocks the Chromium download — so box-model arithmetic is the best instrument available, not
 *     a stand-in for a measured pixel).
 *
 * `.console-connect` (ConnectBar's 3-row persistent chrome — URL/token row, hint row, seat/hotseat/
 * indicator row) was flagged as the single largest remaining chrome contributor when follow-up #2
 * landed (~80-89px depending on viewport, by this same arithmetic — more than the three items pinned
 * above, combined) and was explicitly out of scope for that pass. Follow-up #3 below is that fix:
 * normalizing its native control heights (the iOS-inflation risk follow-up #2 flagged unfixed) plus
 * tightening its own padding/gap/hint line-height.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const CSS_PATH = resolve(HERE, 'ConsolePanel.css')
const CONNECT_CSS_PATH = resolve(HERE, 'ConnectBar.css')

function css(): string {
  return readFileSync(CSS_PATH, 'utf8')
}

function connectCss(): string {
  return readFileSync(CONNECT_CSS_PATH, 'utf8')
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '')
}

function ruleBody(fileText: string, selector: string): string {
  const body = stripComments(fileText)
  // Escapes every regex metacharacter the selectors used in this file can contain — plain class
  // selectors ('.console-panel') only ever hit the `.`/`#` case, but follow-up #3's attribute
  // selector (`input[type='checkbox']`) needs brackets/quotes escaped too, or they're read as
  // regex syntax instead of literal CSS.
  const escaped = selector.replace(/[.#[\]'"()*+?^$|\\]/g, '\\$&')
  const match = body.match(new RegExp(`${escaped}(?![\\w-])[^{]*\\{([^}]*)\\}`))
  expect(match, `selector "${selector}" not found in the CSS file`).toBeTruthy()
  return match?.[1] ?? ''
}

describe('live device defect follow-up #2 — header/statusline/tabbar dimensions were tightened', () => {
  it('.console-panel shadows --console-tabbar-h to 22px (the shared :root token in index.css is NOT owned by this file)', () => {
    const body = ruleBody(css(), '.console-panel')
    expect(body).toMatch(/--console-tabbar-h:\s*22px\s*;/)
  })

  it('.console-panel__header: vertical padding flattened to 2px', () => {
    const body = ruleBody(css(), '.console-panel__header')
    expect(body).toMatch(/padding:\s*2px\s+var\(--space-2\)\s*;/)
  })

  it('.console-panel__close: 18px under a MOUSE, down from 20px — font-size (the glyph) stays 16px', () => {
    // The dimension is now `var(--console-close-size, 18px)`: 18px is the FALLBACK, and nothing
    // sets the variable outside the `pointer: coarse` block, so a mouse still resolves exactly the
    // number this follow-up tuned. The touch branch has its own block at the end of this file.
    const body = ruleBody(css(), '.console-panel__close')
    expect(body).toMatch(/width:\s*var\(--console-close-size,\s*18px\)\s*;/)
    expect(body).toMatch(/height:\s*var\(--console-close-size,\s*18px\)\s*;/)
    expect(body).toMatch(/font-size:\s*16px\s*;/)
  })

  it('.console-panel__statusline: padding 1px, explicit tight line-height — font-size stays 12px', () => {
    const body = ruleBody(css(), '.console-panel__statusline')
    expect(body).toMatch(/padding:\s*1px\s+var\(--space-2\)\s*;/)
    expect(body).toMatch(/line-height:\s*1\s*;/)
    expect(body).toMatch(/font-size:\s*12px\s*;/)
  })

  it('.console-tabbar: vertical padding flattened to 2px (paired with the --console-tabbar-h shadow above)', () => {
    const body = ruleBody(css(), '.console-tabbar')
    expect(body).toMatch(/padding:\s*2px\s+var\(--space-2\)\s*;/)
  })

  it('.console-tabbar__tab: padding 2px vertical, explicit tight line-height — font-size stays 12px', () => {
    const body = ruleBody(css(), '.console-tabbar__tab')
    expect(body).toMatch(/padding:\s*2px\s+10px\s*;/)
    expect(body).toMatch(/line-height:\s*1\s*;/)
    expect(body).toMatch(/font-size:\s*12px\s*;/)
  })
})

// ── Pure-arithmetic model — see this file's header for what it does and does not prove ───────────

/** BEFORE this follow-up: header padding `var(--space-1)` (scaled) + a 20px+2px-border close
 *  button; statusline padding 2px (already flat) + font-size*1.2 "normal" line-height; tab button
 *  padding 3px vertical + font-size*1.2 line-height + 2px border, tabbar's own `var(--space-1)`
 *  padding, floored at the old `--console-tabbar-h: 26px`. */
function headerTrioBefore(scale: number): number {
  const space1 = 4 * scale
  const header = space1 * 2 + (20 + 2)
  const statusline = 2 * 2 + 12 * 1.2
  const tabBtn = 3 * 2 + 12 * 1.2 + 2
  const tabbar = Math.max(26, tabBtn + space1 * 2)
  return header + statusline + tabbar
}

/** AFTER: every dimension this follow-up touched is flat px — no `--ui-scale` term survives, unlike
 *  the BEFORE model above (which does still take `scale`, for comparison at the same viewport). */
function headerTrioAfter(): number {
  const header = 2 * 2 + (18 + 2)
  const statusline = 1 * 2 + 12 * 1
  const tabBtn = 2 * 2 + 12 * 1 + 2
  const tabbar = Math.max(22, tabBtn + 2 * 2)
  return header + statusline + tabbar
}

describe('header-trio arithmetic model (pure — see file header for assumptions and limits)', () => {
  it('AFTER is a flat 60px, independent of --ui-scale', () => {
    expect(headerTrioAfter()).toBeCloseTo(60, 5)
  })

  it('AFTER is smaller than BEFORE at mobile scale (852x393, scale ~= 0.5458)', () => {
    const mobileScale = Math.min(852 / 1280, 393 / 720) // computeUiScale, unfloored (both > 0.5 here)
    const before = headerTrioBefore(mobileScale)
    const after = headerTrioAfter()
    expect(before).toBeCloseTo(71.53, 1)
    expect(after).toBeLessThan(before)
    // As a share of the ~275.1px panel height at this viewport (PANEL_FIT in modalWidths.test.ts).
    const panelH = 275.1
    expect((100 * after) / panelH).toBeLessThan((100 * before) / panelH)
  })

  it('AFTER is smaller than BEFORE at desktop scale (1280x720, scale = 1) — desktop panel geometry itself is untouched (hazard H8)', () => {
    const before = headerTrioBefore(1)
    const after = headerTrioAfter()
    expect(before).toBeCloseTo(78.8, 1)
    expect(after).toBeLessThan(before)
  })
})

// ── Follow-up #3 (this task): .console-connect (ConnectBar) ───────────────────────────────────────
//
// [live device defect follow-up #3, maintainer ruling] Same defect, same device report: ConnectBar
// was flagged but explicitly left untouched at the end of follow-up #2 above. This section pins its
// own CSS-text edits and extends the arithmetic model to it — see the file header for what the
// arithmetic instrument does and does not prove (no headless browser could be installed here either;
// this is box-model arithmetic, not a measured pixel).

describe('live device defect follow-up #3 — .console-connect (ConnectBar) dimensions were tightened', () => {
  it('.console-connect: gap 2px, vertical padding flattened to 2px (horizontal stays --space-2)', () => {
    const body = ruleBody(connectCss(), '.console-connect')
    expect(body).toMatch(/gap:\s*2px\s*;/)
    expect(body).toMatch(/padding:\s*2px\s+var\(--space-2\)\s*;/)
  })

  it('.console-connect__row input/select/button: box-sizing border-box, flat 20px height, line-height 1 — font-size stays 11px', () => {
    const body = ruleBody(connectCss(), '.console-connect__row input')
    expect(body).toMatch(/box-sizing:\s*border-box\s*;/)
    expect(body).toMatch(/height:\s*20px\s*;/)
    expect(body).toMatch(/line-height:\s*1\s*;/)
    expect(body).toMatch(/font-size:\s*11px\s*;/)
  })

  it("checkboxes are sized to their native ~13px footprint, not the 20px text-control height", () => {
    const body = ruleBody(connectCss(), ".console-connect__row input[type='checkbox']")
    expect(body).toMatch(/width:\s*13px\s*;/)
    expect(body).toMatch(/height:\s*13px\s*;/)
  })

  it('.console-connect__hotseat/__maplive/__indicator: explicit line-height 1 (single-line labels)', () => {
    const rowBody = ruleBody(connectCss(), '.console-connect__hotseat')
    expect(rowBody).toMatch(/line-height:\s*1\s*;/)
    const indicatorBody = ruleBody(connectCss(), '.console-connect__indicator')
    expect(indicatorBody).toMatch(/line-height:\s*1\s*;/)
  })

  it('.console-connect__hint: line-height tightened to 1.15 (prose, not flattened to 1 like the single-line rows) — font-size stays 10px', () => {
    const body = ruleBody(connectCss(), '.console-connect__hint')
    expect(body).toMatch(/line-height:\s*1\.15\s*;/)
    expect(body).toMatch(/font-size:\s*10px\s*;/)
  })
})

/** BEFORE this follow-up: outer padding `var(--space-2)` on all sides (scaled) + a flat 4px gap
 *  (x2, between the 3 rows); row1/row2 dominated by the generic input/select/button rule's 2px
 *  padding + 1px border + the font stack's default "normal" ~1.2 line-height at 11px (unset, same
 *  assumption as `headerTrioBefore` above); the hint wraps to 2 lines at every panel width this app
 *  supports (89 chars at ~0.6em/char for a monospace 10px stack is ~534px of min-content run, past
 *  even the 480px flat desktop cap on `--console-panel-w` — index.css) at its old line-height 1.3;
 *  plus the bar's own 1px border-bottom. */
function connectBarBefore(scale: number): number {
  const space2 = 8 * scale
  const padding = 2 * space2
  const gap = 4 * 2
  const row = 2 * 2 + 2 * 1 + 11 * 1.2
  const hint = 2 * (10 * 1.3)
  const border = 1
  return padding + gap + row + hint + row + border
}

/** AFTER: every dimension this follow-up touched is flat px, same "no --ui-scale term survives"
 *  shape as `headerTrioAfter` above. The row height is now the explicit, normalized 20px rather than
 *  font-metric-derived — see ConnectBar.css's comment for why that is the fix, not a coincidence. */
function connectBarAfter(): number {
  const padding = 2 * 2
  const gap = 2 * 2
  const row = 20
  const hint = 2 * (10 * 1.15)
  const border = 1
  return padding + gap + row + hint + row + border
}

describe('.console-connect arithmetic model (pure — see file header for assumptions and limits)', () => {
  it('AFTER is a flat 72px, independent of --ui-scale', () => {
    expect(connectBarAfter()).toBeCloseTo(72, 5)
  })

  it('AFTER is smaller than BEFORE at mobile scale (852x393, scale ~= 0.5458) and improves its share of the ~275.1px panel', () => {
    const mobileScale = Math.min(852 / 1280, 393 / 720) // computeUiScale, unfloored (both > 0.5 here)
    const before = connectBarBefore(mobileScale)
    const after = connectBarAfter()
    expect(before).toBeCloseTo(82.13, 1)
    expect(after).toBeLessThan(before)
    const panelH = 275.1
    expect((100 * after) / panelH).toBeLessThan((100 * before) / panelH)
  })

  it('AFTER is smaller than BEFORE at desktop scale (1280x720, scale = 1) — desktop panel geometry itself is untouched (hazard H8)', () => {
    const before = connectBarBefore(1)
    const after = connectBarAfter()
    expect(before).toBeCloseTo(89.4, 1)
    expect(after).toBeLessThan(before)
  })

  it('together with the header-trio AFTER model, .console-tabpanes gains a larger share of the panel at both viewports', () => {
    const headerTrio = headerTrioAfter() // flat 60px, from the describe block above
    const connectAfter = connectBarAfter()
    const connectBeforeMobile = connectBarBefore(Math.min(852 / 1280, 393 / 720))
    const connectBeforeDesktop = connectBarBefore(1)

    const mobilePanel = 275.1
    const desktopPanel = 504 // PANEL_FIT's "1280×720 desktop minimum" row, modalWidths.test.ts

    const tabpanesBeforeMobile = mobilePanel - (headerTrio + connectBeforeMobile)
    const tabpanesAfterMobile = mobilePanel - (headerTrio + connectAfter)
    expect(tabpanesAfterMobile).toBeGreaterThan(tabpanesBeforeMobile)

    const tabpanesBeforeDesktop = desktopPanel - (headerTrio + connectBeforeDesktop)
    const tabpanesAfterDesktop = desktopPanel - (headerTrio + connectAfter)
    expect(tabpanesAfterDesktop).toBeGreaterThan(tabpanesBeforeDesktop)
  })
})

// ── the touch target — a SEPARATE defect from the one this file was created for ─────────────────
//
// [live device defect] *"on mobile the x button in the top right of the console is sometimes not
// clickable / takes many tries for it to actually close. Maybe some overlay issue with the menu?"*
//
// Measured at 852x393 in headless Chromium with the panel open: the button resolves to an 18x18 box
// at (830, 2) — 2px from the viewport's top edge, 4px from its right — and `elementFromPoint`
// returns the button across that whole box and nothing else across any of it. So it is not an
// overlay, and it cannot be the menu: `TopBar.css` hides the menu button outright while this panel
// is open (index.css's `--menu-reserve-w` note states that contract; `hud/common/
// menuCornerReserve.test.ts` pins it), and both toast layers are `pointer-events: none`.
//
// It is the size. These rows pin the fix and, more importantly, pin that it did NOT come at the
// desktop chrome's expense — the whole point of follow-up #2 above, which this must not undo.
describe('the close button is a real touch target under a finger, and unchanged under a mouse', () => {
  /** The `@media (pointer: coarse)` block's own text. */
  function coarseBlock(): string {
    const text = css()
    const at = text.indexOf('@media (pointer: coarse)')
    expect(at, 'no `@media (pointer: coarse)` block in ConsolePanel.css').toBeGreaterThanOrEqual(0)
    // The block nests one level, so match to the closing brace of the LAST rule inside it.
    const end = text.indexOf('\n}', at)
    return text.slice(at, end)
  }

  it('is gated on the CAPABILITY, never on a viewport breakpoint', () => {
    // A breakpoint would give a touchscreen laptop the mouse target and a large-screen phone the
    // wrong one; `pointer: coarse` is the thing the defect is actually about. Same reasoning as
    // `hud/common/dnd/useHoldToDragPress.ts`'s `pointerType` gate.
    expect(coarseBlock()).toContain('.console-panel__close')
  })

  it('a finger gets at least 32px of painted button', () => {
    const declared = coarseBlock().match(/--console-close-size:\s*(\d+)px/)?.[1]
    expect(declared, 'the coarse-pointer block sets no --console-close-size').toBeTruthy()
    expect(Number(declared)).toBeGreaterThanOrEqual(32)
  })

  it('…and at least 44px of HIT area, widened sideways only', () => {
    // Vertically there is nowhere to go: 2px to the viewport edge above, and ConnectBar's own
    // Connect button sits directly below at y 25..45 — expanding down would eat a control rather
    // than empty chrome. `inset: 0 -Npx` is that constraint written down.
    const block = coarseBlock()
    const size = Number(block.match(/--console-close-size:\s*(\d+)px/)?.[1] ?? 0)
    const inset = block.match(/inset:\s*0\s+-(\d+)px\s*;/)
    expect(inset, 'the ::after hit-area expander is gone, or is no longer horizontal-only').toBeTruthy()
    expect(size + 2 * Number(inset![1])).toBeGreaterThanOrEqual(44)
  })

  it('nothing outside that block resizes the button — the desktop header keeps its tuned height', () => {
    // The regression this guards is silent: a bare `width: 32px` on `.console-panel__close` would
    // pass every row above while putting 14px back into the header on every desktop, undoing the
    // maintainer ruling this whole file exists for.
    const base = ruleBody(css(), '.console-panel__close')
    expect(base).not.toMatch(/width:\s*\d+px\s*;/)
    expect(base).not.toMatch(/height:\s*\d+px\s*;/)
  })
})
