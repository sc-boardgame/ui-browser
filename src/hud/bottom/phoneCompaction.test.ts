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

const BOTTOM_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/bottom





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

// [Iteration 16 follow-up] The `InventoryButton` blocks that used to sit here are GONE with the
// component: the maintainer's ask was "remove the inventory button — instead pressing the own
// player card should open the inventory". Its phone branch (a ~44x44 touch target and a dot-grid
// glyph in place of the label) has no successor to relocate, because the replacement trigger is
// the whole player card, which is far larger than 44x44 at every viewport and needs no compaction
// rule of its own.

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
