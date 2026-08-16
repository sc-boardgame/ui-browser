/**
 * phoneCompaction.test.ts — Iteration 14, M1c (docs/agents/tasks/iteration14/02-architecture.md
 * §5, "The phone" — the deliverable that spans FactionPanel.css/InventoryButton.css/BottomHud.tsx
 * but appeared in no milestone's owned-file list).
 *
 * §5's block originally did TWO things; this file now covers ONE and a half of them:
 *
 *   1. `InventoryButton.css` hides its one pure-text term (`.hud-inventory-button__label`) under
 *      `PHONE_MEDIA_QUERY`, verbatim (hazard H6 — `phoneViewport.test.ts` also enforces this at the
 *      sweep level).
 *
 *      [Live feedback, iteration 14 follow-up] `FactionPanel.css`'s matching rule (hiding
 *      `.hud-faction-panel__name`) is GONE, not merely untested — `FactionPanel` no longer renders
 *      inside the bottom HUD's left cluster at all (it moved to its own fixed position, out of the
 *      map viewport entirely — see `FactionPanel.tsx`/`FactionPanel.css`'s own headers), so it no
 *      longer shares that cluster's width budget and no longer needs to compact for it. The
 *      describe block that used to pin this rule is removed in the same commit, together with this
 *      file's own dropped `hud/bottom/FactionPanel.css` entry from `phoneViewport.test.ts`'s
 *      `PHONE_STYLESHEETS` list.
 *
 *      [Live feedback, iteration 14 follow-up #2 — mobile, *"the inventory button is very small,
 *      does not have text and is barely visible"*] The button's own box no longer just "stays
 *      visible" unchanged, either — that was the actual bug report. Re-examined with the width
 *      arithmetic (`InventoryButton.css`'s own header for the numbers): the label still genuinely
 *      does not fit at the narrowest phone reference viewport, so it stays hidden, but the button
 *      itself now grows to a literal ~44×44 CSS px touch target with a stronger rest-state
 *      background, and a small decorative icon glyph replaces the hidden label so the box is not
 *      empty. This file's describe blocks below are extended, not replaced, to cover that.
 *
 *   2. The centre cluster is raised onto its own full-width row. That is a TypeScript decision now
 *      (`centreClusterInsets.ts`), not a CSS one — see that module's header for why, and
 *      `BottomHud.centreInsets.test.ts`'s "the RESOLVED/APPLIED position" describe block for the
 *      test that proves it (hazard H6, the inline-style-vs-CSS-rule override trap). Unaffected by
 *      the FactionPanel move — this item was always about the CENTRE cluster's own available
 *      width, a separate concern from the left cluster's internal budget.
 *
 * Same idiom as `BottomBar.test.ts`/`hoverMediaQuery.test.ts`: `vite.config.ts` never processes
 * `.css` imports for the test build, so these assertions read the shipped CSS/TSX text directly
 * rather than relying on a `getComputedStyle` jsdom cannot produce.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PHONE_MEDIA_QUERY } from '../common/phoneViewport'

const BOTTOM_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/bottom

function readOwned(filename: string): string {
  return readFileSync(resolve(BOTTOM_DIR, filename), 'utf8')
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** A selector's own rule body, comment-stripped, first match in the given text. */
function ruleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.#]/g, '\\$&')
  const match = stripComments(css).match(new RegExp(`${escaped}(?![\\w-])[^{]*\\{([^}]*)\\}`))
  expect(match, `selector "${selector}" not found`).toBeTruthy()
  return match?.[1] ?? ''
}

/** The brace-nesting-aware body of the FIRST `@media` block whose query text contains
 *  `mediaQuery` — reused for both files below, each of which carries exactly one phone block. */
function mediaBlockBody(css: string, mediaQuery: string): string {
  const stripped = stripComments(css)
  const queryIdx = stripped.indexOf(mediaQuery)
  expect(queryIdx, `media query "${mediaQuery}" not found`).toBeGreaterThan(-1)
  const openIdx = stripped.indexOf('{', queryIdx)
  let depth = 0
  let i = openIdx
  for (; i < stripped.length; i++) {
    if (stripped[i] === '{') depth++
    else if (stripped[i] === '}') {
      depth--
      if (depth === 0) break
    }
  }
  return stripped.slice(openIdx + 1, i)
}

// [Live feedback, iteration 14 follow-up] The `'FactionPanel.css — leader name: visible at
// desktop, hidden at phone (M1c)'` describe block that used to live here is REMOVED, not merely
// disabled — `FactionPanel.css` no longer carries a `PHONE_MEDIA_QUERY` block at all (see that
// file's own header for the full reasoning: the panel moved out of the left cluster's shared width
// budget entirely, and comfortably fits its own dedicated `--rail-w` column and `--bottom-h` band
// at both phone reference viewports without compacting). Asserting `PHONE_MEDIA_QUERY` absence here
// would duplicate `phoneViewport.test.ts`'s own sweep (which now excludes this file from
// `PHONE_STYLESHEETS` and independently asserts NO stylesheet outside that list carries a
// width/height breakpoint) — that is the one test that should fail if this rule is ever silently
// reintroduced, not this file.

describe('InventoryButton.css — "Inventory" label: visible at desktop, hidden at phone (M1c)', () => {
  const css = readOwned('InventoryButton.css')
  const outsideMedia = stripComments(css).slice(0, stripComments(css).indexOf('@media'))

  it('the base .hud-inventory-button rule (outside any @media) has no display: none', () => {
    const rule = ruleBody(outsideMedia, '.hud-inventory-button')
    expect(rule).not.toMatch(/display:\s*none/)
  })

  it('carries PHONE_MEDIA_QUERY verbatim (hazard H6) and hides .hud-inventory-button__label inside it', () => {
    expect(css).toContain(PHONE_MEDIA_QUERY)
    const body = mediaBlockBody(css, PHONE_MEDIA_QUERY)
    expect(ruleBody(body, '.hud-inventory-button__label')).toMatch(/display:\s*none;/)
  })

  it('the phone block does not hide the button itself — only its label is dropped, the tap target stays (and grows — see below)', () => {
    const body = mediaBlockBody(css, PHONE_MEDIA_QUERY)
    const rule = ruleBody(body, '.hud-inventory-button')
    expect(rule).not.toMatch(/display:\s*none/)
  })

  it('the existing @media (hover: hover) block is untouched — no new width-gated hover rule (hazard H7)', () => {
    expect(stripComments(css)).toMatch(/@media \(hover: hover\) \{\s*\.hud-inventory-button:hover/)
  })

  // [Live feedback, iteration 14 follow-up #2 — mobile] The button itself grows on phone, rather
  // than merely losing its label and doing nothing else.
  it('the phone block gives the button a ~44x44 CSS px touch target — the usual mobile minimum-tappable-size guidance — as a LITERAL, not a `calc(Npx * var(--ui-scale))` term (it must not shrink away at phone scale)', () => {
    const body = mediaBlockBody(css, PHONE_MEDIA_QUERY)
    const rule = ruleBody(body, '.hud-inventory-button')
    expect(rule).toMatch(/min-width:\s*44px;/)
    expect(rule).toMatch(/min-height:\s*44px;/)
    expect(rule).not.toMatch(/min-width:\s*calc\(/)
    expect(rule).not.toMatch(/min-height:\s*calc\(/)
  })

  it('the phone block raises the REST-state background (not only :hover, which touch does not have) so the button reads as a control without relying on a state touch can never enter', () => {
    const body = mediaBlockBody(css, PHONE_MEDIA_QUERY)
    const rule = ruleBody(body, '.hud-inventory-button')
    expect(rule).toMatch(/background:\s*rgba\(58, 208, 176, 0\.28\);/)
    // Strictly stronger than the desktop rest-state alpha (0.14) and the desktop :hover alpha
    // (0.24) both — a phone tap should look at least as "pressed" as a desktop hover, at rest.
  })

  it('the phone block shows a decorative icon glyph in place of the hidden label — the empty-box complaint ("does not have text and is barely visible") is not answered by size alone', () => {
    const body = mediaBlockBody(css, PHONE_MEDIA_QUERY)
    const rule = ruleBody(body, '.hud-inventory-button__icon')
    expect(rule).toMatch(/display:\s*block;/)
  })

  it('the icon is display:none outside the phone branch — desktop identity (hazard H8): nothing about the icon renders above 767.98px/479.98px', () => {
    expect(ruleBody(outsideMedia, '.hud-inventory-button__icon')).toMatch(/display:\s*none;/)
  })
})

describe('InventoryButton.tsx — the "Inventory" text is wrapped so it alone can be hidden', () => {
  const tsx = readFileSync(resolve(BOTTOM_DIR, 'InventoryButton.tsx'), 'utf8')

  it('wraps the label in <span className="hud-inventory-button__label">Inventory</span>', () => {
    expect(tsx).toMatch(/<span className="hud-inventory-button__label">Inventory<\/span>/)
  })

  it('the title/aria-label sentence is untouched — byte-identical to the pre-M1c copy (hazard H8)', () => {
    expect(tsx).toContain(
      "const INVENTORY_BUTTON_LABEL = 'Open the Inventory — browse Units, Buildings & Modules, and Technology'",
    )
  })

  // [Live feedback, iteration 14 follow-up #2 — mobile]
  it('renders a decorative <span className="hud-inventory-button__icon" aria-hidden="true" /> — the phone-branch replacement for the hidden label', () => {
    expect(tsx).toMatch(/<span className="hud-inventory-button__icon" aria-hidden="true"\s*\/>/)
  })

  it('the icon carries aria-hidden — the button title/aria-label sentence is still the ONE accessible name, not duplicated or replaced', () => {
    const iconMatch = tsx.match(/<span className="hud-inventory-button__icon"[^/]*\/>/)
    expect(iconMatch, 'icon span not found').toBeTruthy()
    expect(iconMatch?.[0]).toContain('aria-hidden="true"')
  })
})

// [Iteration 16] Was `'FactionPanel.tsx — badge and name both still render unconditionally'`.
// `FactionPanel` is deleted; the bottom-left player identity is now `LocalPlayerCard.tsx`, a store
// lookup wrapping `hud/left/PlayerCard.tsx`. The PROPERTY this block guards is unchanged and still
// worth guarding: nothing in the bottom-left is hidden by a React condition, so a phone rule (or
// the absence of one) in CSS is the whole story. The one real React condition — "no local player in
// `players` yet" — is a pre-seed/no-seat state, not a viewport state, and was equally true of
// `FactionPanel`.
describe('LocalPlayerCard.tsx — the bottom-left player card renders unconditionally, viewport-wise', () => {
  const tsx = readFileSync(resolve(BOTTOM_DIR, 'LocalPlayerCard.tsx'), 'utf8')

  it('renders <PlayerCard variant="local" /> with no viewport/media condition of its own', () => {
    expect(tsx).toMatch(/<PlayerCard\b[^>]*variant="local"/)
    expect(tsx).not.toMatch(/matchMedia|innerWidth|innerHeight|PHONE_MEDIA_QUERY|isPhoneViewport/)
  })

  it("its only early return is the 'no local player seated yet' one — not a size check", () => {
    expect(tsx).toMatch(/if \(!local\) return null/)
  })
})
