/**
 * The threshold agreement test — the reason `phoneViewport.ts` exists as a module rather than as a
 * number typed into each of the places that needs it.
 *
 * Four stylesheets and one pure function all have to make the same call about what counts as a
 * phone-sized viewport. CSS cannot import from TypeScript, so the only thing that can hold them
 * together is an assertion that reads the shipped CSS text and compares it to the constants. Drift
 * here is invisible in every other test and on every desktop, and it produces the worst kind of
 * bug: a device that gets the full-screen console AND the desktop card position at once, i.e. half
 * a layout, at one narrow band of viewport sizes nobody has open.
 *
 * The sweep is deliberately two-sided — every declared user carries the query, AND no OTHER `@media
 * (max-width|max-height)` block exists in `src/**` that this file has not been told about. Half two
 * is what makes half one mean anything: a fifth breakpoint added later, with its own hand-typed
 * number, would satisfy every per-file check while reintroducing exactly the drift this prevents.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  PHONE_MAX_HEIGHT_PX,
  PHONE_MAX_WIDTH_PX,
  PHONE_MEDIA_QUERY,
  isPhoneSizedViewport,
} from './phoneViewport'

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Every stylesheet that takes the phone branch, and what it does there — named so the list reads
 *  as the inventory of deliberate breakpoints it is, not as a set of files that happen to match.
 *
 *  [Live feedback, iteration 14 follow-up] `hud/bottom/FactionPanel.css` is REMOVED from this
 *  list, not merely relabeled — its `PHONE_MEDIA_QUERY` block (hiding the leader's name) is gone
 *  from the file entirely, since `FactionPanel` no longer shares the left cluster's width budget
 *  (it moved to its own fixed position, out of the map viewport — see that file's own header for
 *  the full reasoning). The "NO other stylesheet... carries a width/height breakpoint" sweep below
 *  is exactly what now guards against this rule silently reappearing there. */
const PHONE_STYLESHEETS: { file: string; what: string }[] = [
  { file: 'console/ConsolePanel.css', what: 'the console goes full screen' },
  { file: 'hud/top/TopBar.css', what: 'the menu button loses its composition inset' },
  { file: 'hud/build/BuildOverlay.css', what: 'the Inventory panel takes the full screen height' },
  { file: 'hud/common/Card.css', what: 'an enlarged card clears the notch' },
  {
    file: 'hud/left/PlayerCard.css',
    what:
      '[Iteration 16] the rail/local cards drop their buildings and modules and pull the conquest/orders tokens in beside the hero — the large view keeps all of it, which is what `:not(.player-card--large)` is for',
  },
  {
    file: 'index.css',
    what:
      '[Iteration 16] `--rail-w` switches to `--rail-w-phone` (min(40vw, 34vh)) so the redesigned player card is legible on a phone — see that block for the map-width trade-off it takes',
  },
  {
    file: 'hud/combat/CombatCommands.css',
    what:
      'the combat button area shrinks its min/max-width — same centred, low position, much narrower footprint (live feedback, iteration 14 follow-up)',
  },
  {
    file: 'hud/setup/FactionPicker.css',
    what:
      '[Setup picker redesign] the faction roster column becomes a horizontal chip strip above the detail pane, the portrait becomes a thumbnail beside the text, and the card rows become snap scrollers — a composition change, not a scaling',
  },
  {
    file: 'hud/setup/LeadershipCard.css',
    what:
      '[Setup picker redesign] a Leadership card in a phone row is sized to the SCREEN (one card plus a peek of the next) rather than sharing the row, so its type stays at the `--ui-font-scale` floor',
  },
  {
    file: 'hud/combat/CombatStartOfBattleAbilities.css',
    what:
      '[start-of-battle abilities task] the step-2 ability tiles get tighter insets and gap — the TILE WIDTH itself is arithmetic in TypeScript (`combatAbilityCardLayout.ts`, since `<Card>` takes a px number and cannot read a media query), so what is left for CSS is only the free-strip insets around it',
  },
]

function cssFilesUnder(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...cssFilesUnder(full))
    else if (entry.endsWith('.css')) out.push(full)
  }
  return out
}

describe('the phone threshold is one number, not five', () => {
  it.each(PHONE_STYLESHEETS.map((s) => [s.file, s.what] as const))(
    '%s carries the shared query verbatim (%s)',
    (file) => {
      const css = readFileSync(join(SRC_ROOT, file), 'utf8')
      expect(css, `${file} does not carry the shared phone media query`).toContain(PHONE_MEDIA_QUERY)
    },
  )

  it('NO other stylesheet in src/** carries a width/height breakpoint of its own', () => {
    const declared = new Set(PHONE_STYLESHEETS.map((s) => join(SRC_ROOT, s.file)))
    const offenders: string[] = []
    for (const file of cssFilesUnder(SRC_ROOT)) {
      const css = readFileSync(file, 'utf8')
      const queries = css.match(/@media[^{]*\((?:max|min)-(?:width|height)[^{]*/g) ?? []
      if (queries.length === 0) continue
      // A declared file may only carry the shared query — never a second, different one.
      const foreign = queries.filter((q) => !q.includes(PHONE_MEDIA_QUERY))
      if (!declared.has(file) || foreign.length > 0) {
        offenders.push(`${file.slice(SRC_ROOT.length + 1)}: ${(declared.has(file) ? foreign : queries).join(' | ')}`)
      }
    }
    expect(
      offenders,
      'a width/height breakpoint exists that phoneViewport.ts does not own — add it to ' +
        'PHONE_STYLESHEETS if it is a deliberate phone branch, or express it through --ui-scale',
    ).toEqual([])
  })

  it('the query string is built from the constants, so editing one edits the other', () => {
    expect(PHONE_MEDIA_QUERY).toContain(`${PHONE_MAX_WIDTH_PX}px`)
    expect(PHONE_MEDIA_QUERY).toContain(`${PHONE_MAX_HEIGHT_PX}px`)
  })
})

describe('isPhoneSizedViewport — the orientations it must catch, and what it must not', () => {
  it.each([
    ['iPhone 15 Pro portrait', 393, 852],
    ['iPhone 15 Pro landscape', 852, 393],
    ['a small Android portrait', 360, 740],
    ['the same rotated', 740, 360],
  ])('%s is phone-sized', (_label, w, h) => {
    expect(isPhoneSizedViewport(w, h)).toBe(true)
  })

  it.each([
    ['a 900x600 desktop window', 900, 600],
    ['1280x720, the --ui-scale reference', 1280, 720],
    ['1920x1080', 1920, 1080],
    ['an iPad portrait', 820, 1180],
    ['an iPad landscape', 1180, 820],
  ])('%s is NOT phone-sized', (_label, w, h) => {
    expect(isPhoneSizedViewport(w, h)).toBe(false)
  })

  it('is inclusive-exclusive exactly as the CSS is — 768 and 480 are not phone-sized', () => {
    // The `.98` is the whole reason these two rows exist: `max-width: 768px` WOULD match a 768px
    // viewport, and a boundary that disagrees with the stylesheet by one pixel is the same class of
    // bug as disagreeing by a hundred.
    expect(isPhoneSizedViewport(768, 1024)).toBe(false)
    expect(isPhoneSizedViewport(1024, 480)).toBe(false)
    expect(isPhoneSizedViewport(767, 1024)).toBe(true)
    expect(isPhoneSizedViewport(1024, 479)).toBe(true)
  })
})
