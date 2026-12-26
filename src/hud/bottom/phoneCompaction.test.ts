/** phoneCompaction.test.ts. */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const BOTTOM_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/bottom

// Asserting `PHONE_MEDIA_QUERY` absence here would duplicate `phoneViewport.test.ts`'s own sweep
// (which now excludes this file from `PHONE_STYLESHEETS` and independently asserts NO stylesheet
// outside that list carries a width/height breakpoint) — that is the one test that should fail
// if this rule is ever silently reintroduced, not this file.

// Its phone branch (a ~44x44 touch target and a dot-grid glyph in place of the label) has no
// successor to relocate, because the replacement trigger is the whole player card, which is far
// larger than 44x44 at every viewport and needs no compaction rule of its own.

// Was `'FactionPanel.tsx — badge and name both still render unconditionally'`. The PROPERTY this
// block guards is unchanged and still worth guarding: nothing in the bottom-left is hidden by a
// React condition, so a phone rule (or the absence of one) in CSS is the whole story.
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
