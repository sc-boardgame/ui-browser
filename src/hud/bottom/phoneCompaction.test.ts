/**
 * phoneCompaction.test.ts — Iteration 14, M1c (docs/agents/tasks/iteration14/02-architecture.md
 * §5, "The phone" — the deliverable that spans FactionPanel.css/InventoryButton.css/BottomHud.tsx
 * but appeared in no milestone's owned-file list).
 *
 * §5's block does TWO things, and this file covers the first:
 *
 *   1. `FactionPanel.css`/`InventoryButton.css` hide their one pure-text term each
 *      (`.hud-faction-panel__name`, `.hud-inventory-button__label`) under `PHONE_MEDIA_QUERY`,
 *      verbatim (hazard H6 — `phoneViewport.test.ts` also enforces this at the sweep level). The
 *      faction badge and the Inventory button's own box both stay visible at every size — nothing
 *      becomes unreachable, only the two labels are dropped.
 *
 *   2. The centre cluster is raised onto its own full-width row. That is a TypeScript decision now
 *      (`centreClusterInsets.ts`), not a CSS one — see that module's header for why, and
 *      `BottomHud.centreInsets.test.ts`'s "the RESOLVED/APPLIED position" describe block for the
 *      test that proves it (hazard H6, the inline-style-vs-CSS-rule override trap).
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

describe('FactionPanel.css — leader name: visible at desktop, hidden at phone (M1c)', () => {
  const css = readOwned('FactionPanel.css')
  const outsideMedia = stripComments(css).slice(0, stripComments(css).indexOf('@media'))

  it('the base .hud-faction-panel__name rule (outside the phone block) has no display: none', () => {
    const rule = ruleBody(outsideMedia, '.hud-faction-panel__name')
    expect(rule).not.toMatch(/display:\s*none/)
  })

  it('carries PHONE_MEDIA_QUERY verbatim (hazard H6) and hides .hud-faction-panel__name inside it', () => {
    expect(css).toContain(PHONE_MEDIA_QUERY)
    const body = mediaBlockBody(css, PHONE_MEDIA_QUERY)
    expect(ruleBody(body, '.hud-faction-panel__name')).toMatch(/display:\s*none;/)
  })

  it('the phone block does not also hide the badge or the whole panel — only the name is dropped, nothing becomes unreachable', () => {
    const body = mediaBlockBody(css, PHONE_MEDIA_QUERY)
    expect(body).not.toMatch(/\.hud-faction-panel\s*\{/)
    expect(body).not.toMatch(/hud-faction-badge/)
  })
})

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

  it('the phone block does not also hide the button itself — only its label is dropped, the tap target stays', () => {
    const body = mediaBlockBody(css, PHONE_MEDIA_QUERY)
    expect(body).not.toMatch(/\.hud-inventory-button\s*\{/)
  })

  it('the existing @media (hover: hover) block is untouched — no new width-gated hover rule (hazard H7)', () => {
    expect(stripComments(css)).toMatch(/@media \(hover: hover\) \{\s*\.hud-inventory-button:hover/)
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
})

describe('FactionPanel.tsx — badge and name both still render unconditionally', () => {
  const tsx = readFileSync(resolve(BOTTOM_DIR, 'FactionPanel.tsx'), 'utf8')

  it('renders <FactionBadge ... /> and the .hud-faction-panel__name div — CSS decides visibility, not React', () => {
    expect(tsx).toMatch(/<FactionBadge\b/)
    expect(tsx).toMatch(/className="hud-faction-panel__name"/)
  })
})
