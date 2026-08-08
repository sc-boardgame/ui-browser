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
 * `.console-connect`, NOT touched by this task's follow-up #2 — see below) is known to render taller
 * than the same CSS does on desktop. This file has two honest instruments, not a "prove the fix
 * works" one:
 *
 *  1. CSS-TEXT assertions (grep-shaped, the `dnd/touchAction.test.ts` idiom) pin the concrete
 *     dimension edits themselves, so a later change cannot silently regress them.
 *  2. A pure-arithmetic model of ONLY the three chrome pieces this follow-up touched — mirroring
 *     `modalWidths.test.ts`'s "one JS function per CSS formula" idiom, with the same assumptions
 *     spelled out (line-height "normal" ~1.2 for the monospace stack where unset; standard
 *     content-box UA sizing for the close button; the pre-fix numbers were reported alongside this
 *     fix, not re-derived here) — proving only that the AFTER model is smaller than the BEFORE one it
 *     replaces, and that it no longer depends on `--ui-scale` at all (every dimension this follow-up
 *     touched is now flat px, matching `--console-tabbar-h`'s and the width floor's own established
 *     "console chrome is fixed-px, not scaled" convention — see index.css's `--console-panel-w`
 *     comment). It does NOT prove the real device now shows more of the log/actions content — only a
 *     phone can prove that (hazard H12, same as every other geometry test in this codebase).
 *
 * `.console-connect` (ConnectBar's 3-row persistent chrome — URL/token row, hint row, seat/hotseat/
 * indicator row) is the single largest remaining chrome contributor by this same arithmetic (~80px
 * at 852x393, more than the three items this file pins combined) and was explicitly OUT of scope for
 * this follow-up (the maintainer's ask named the title row/statusline/tab bar only) — flagged here,
 * not fixed, per the task's "report what's wrong rather than working around it silently" instruction.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const CSS_PATH = resolve(HERE, 'ConsolePanel.css')

function css(): string {
  return readFileSync(CSS_PATH, 'utf8')
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '')
}

function ruleBody(fileText: string, selector: string): string {
  const body = stripComments(fileText)
  const escaped = selector.replace(/[.#]/g, '\\$&')
  const match = body.match(new RegExp(`${escaped}(?![\\w-])[^{]*\\{([^}]*)\\}`))
  expect(match, `selector "${selector}" not found in ConsolePanel.css`).toBeTruthy()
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

  it('.console-panel__close: 18px, down from 20px — font-size (the glyph) stays 16px', () => {
    const body = ruleBody(css(), '.console-panel__close')
    expect(body).toMatch(/width:\s*18px\s*;/)
    expect(body).toMatch(/height:\s*18px\s*;/)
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
