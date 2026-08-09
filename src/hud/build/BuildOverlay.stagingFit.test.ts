/**
 * [live device defect, reported from a real phone] *"The staging area in the build menu is WAY too
 * thin (requested & available resources take too much space) -> make overall the staging area a
 * little bit bigger in height and the resource fields a bit smaller."*
 *
 * The height half lives in `buildLayout.ts` and is pinned in `buildLayout.test.ts`. This file pins
 * the OTHER half — the Requested/Available readout's own footprint inside the Staging panel
 * (`StagingModal.tsx`'s `ResourceArea`, styled by `BuildOverlay.css`'s `.staging-modal__resource-*`
 * rules).
 *
 * ## The established cause, in two parts
 *
 * 1. **Nothing in the readout scaled.** M1 scaled every fixed-px geometry token in the app and M8
 *    scaled the build overlay's panel arithmetic; these rules kept bare `4px` / `6px 10px` /
 *    `18px`. On a 393px-tall landscape phone that is ~22px of vertical padding and gap inside a
 *    panel only 117.9px tall.
 *
 * 2. **The two areas could not shrink at all** — and this is the part that made the readout "take
 *    too much space" rather than merely be large. `flex: 1 1 0` does not make a flex item
 *    shrinkable past its own content: `min-width`'s initial `auto` floors it at min-content, which
 *    for one of these areas is ≈176px at `--ui-scale: 1`, ≈168px at 0.5 once the icon scales with
 *    it (icon + word + number, twice). At 393×852 each area is
 *    allotted 67.7px, so the pair forced `.staging-modal__resources` to ≈420px inside a 139.3px
 *    panel content box — a ~280px horizontal spill straight across the Inventory panel beside it.
 *
 * ## What these assertions prove, and what they do not
 *
 * They prove the shipped CSS carries the scaled forms, the `min-width: 0` that lets the areas
 * shrink, and the `overflow-x`/`touch-action` pair doc 03 §3 requires of anything that scrolls —
 * all read out of the real `BuildOverlay.css` text, and all resolving to today's values at
 * `--ui-scale: 1` (hazard H8).
 *
 * They do **not** prove that the readout is any particular number of pixels tall, or that the drop
 * canvas above it gained any particular number of pixels. Both are real layout against real font
 * metrics; `BuildOverlay.css` is not processed by vitest's `node` environment and jsdom performs no
 * layout, so no test in this repo can measure either (`BuildOverlay.tileOverflow.test.ts`'s header
 * makes the same admission and for the same reason). The min-content and chrome figures quoted
 * above and in `buildLayout.ts` are arithmetic estimates from the shipped rules, not measurements.
 * Only a device pass can confirm the result reads well.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(resolve(__dirname, 'BuildOverlay.css'), 'utf8')

function ruleBody(selector: string): string {
  const needle = `${selector} {`
  const start = css.indexOf(needle)
  if (start === -1) throw new Error(`BuildOverlay.css: no rule found for ${JSON.stringify(selector)}`)
  const bodyStart = start + needle.length
  return css.slice(bodyStart, css.indexOf('}', bodyStart))
}

describe('the Requested/Available readout scales with the rest of the UI (live device defect)', () => {
  it('.staging-modal__resource-area pads and gaps in scaled units, not bare px', () => {
    const body = ruleBody('.staging-modal__resource-area')
    // 6px 10px at --ui-scale 1 — byte-identical to what shipped (H8) — and half that at 0.5.
    expect(body).toMatch(/padding:\s*calc\(6px \* var\(--ui-scale\)\) calc\(10px \* var\(--ui-scale\)\)/)
    // `--space-1` IS `calc(4px * var(--ui-scale))` (index.css), so this is the shipped 4px at
    // scale 1 expressed through the token rather than as a literal beside it.
    expect(body).toMatch(/gap:\s*var\(--space-1\)/)
    expect(body).not.toMatch(/gap:\s*4px/)
  })

  it('.staging-modal__resource-icon scales — an icon is geometry, not 16px-floor text', () => {
    const body = ruleBody('.staging-modal__resource-icon')
    expect(body).toMatch(/width:\s*calc\(18px \* var\(--ui-scale\)\)/)
    expect(body).toMatch(/height:\s*calc\(18px \* var\(--ui-scale\)\)/)
  })

  it('the NUMBERS are deliberately NOT scaled — doc 03 §2.3 floors text at 16px', () => {
    // The counterpart claim, asserted so a future "scale everything" pass cannot quietly take the
    // readout's legibility with it. 13px/16px/10px are all at or below the floor.
    expect(ruleBody('.staging-modal__resource-item')).toMatch(/font-size:\s*13px/)
    expect(ruleBody('.staging-modal__resource-item strong')).toMatch(/font-size:\s*16px/)
    expect(ruleBody('.staging-modal__resource-area-label')).toMatch(/font-size:\s*10px/)
    for (const selector of [
      '.staging-modal__resource-item',
      '.staging-modal__resource-item strong',
      '.staging-modal__resource-area-label',
    ]) {
      expect(ruleBody(selector), selector).not.toMatch(/font-size:[^;]*var\(--ui-(font-)?scale\)/)
    }
  })
})

describe('the readout can shrink to the panel instead of spilling out of it', () => {
  it('.staging-modal__resource-area sets min-width: 0 — flex: 1 1 0 alone does NOT shrink it', () => {
    const body = ruleBody('.staging-modal__resource-area')
    expect(body).toMatch(/flex:\s*1 1 0/)
    // Without this the automatic minimum size (min-width: auto) floors the area at its ≈176px
    // min-content, and the two areas together overflow the Staging panel by ~280px at 393×852.
    expect(body).toMatch(/min-width:\s*0/)
  })

  it('.staging-modal__resource-values scrolls the axis that overflows, and never clips it', () => {
    const body = ruleBody('.staging-modal__resource-values')
    expect(body).toMatch(/min-width:\s*0/)
    expect(body).toMatch(/overflow-x:\s*auto/)
    // Doc 03 §3's policy, applied to this surface: "scroll on the axis that overflows, never clip,
    // never wrap into a different layout". `hidden` would clip a number; `flex-wrap: wrap` would
    // make the readout TALLER, which is the opposite of what the report asks for.
    expect(body).not.toMatch(/overflow(-[xy])?:\s*hidden/)
    expect(body).not.toMatch(/flex-wrap:\s*wrap/)
  })

  it('…and declares a touch-action, or the scroll is dead under a finger (hazard H2)', () => {
    // `src/index.css` sets `#app-root { touch-action: none }`, which suppresses the browser's own
    // panning for every descendant that does not opt back in — the same trap M8's own scroll
    // containers carry an explicit `touch-action` for (`BuildOverlay.overflow.test.ts`).
    const m = /touch-action:\s*([a-z- ]+);/.exec(ruleBody('.staging-modal__resource-values'))
    expect(m, 'no touch-action on a scroll container this milestone created').not.toBeNull()
    expect(m![1].trim()).toContain('pan-x')
    expect(m![1].trim()).not.toBe('none')
  })

  it('a readout ITEM never shrinks — a squashed number is worse than a scroll', () => {
    expect(ruleBody('.staging-modal__resource-item')).toMatch(/flex-shrink:\s*0/)
  })
})

describe('found while fixing this, reported rather than silently repaired', () => {
  it('--space-3 is referenced here and defined NOWHERE — the gap has always computed to 0', () => {
    // `.staging-modal__resource-values { gap: var(--space-3) }` is the only match for `--space-3`
    // in the whole of `src/`; `index.css` declares `--space-1` and `--space-2` only. An undefined
    // custom property with no fallback makes the declaration invalid at computed-value time, so
    // `gap` falls back to its initial `normal` (0 for flex) — on desktop as well as on a phone.
    //
    // Deliberately NOT repaired here: giving it a real value would widen this row on desktop, which
    // hazard H8 forbids and which no report asked for. Pinned so the dead reference is a recorded
    // fact rather than a latent surprise, and so that defining `--space-3` in `index.css` (a file
    // this change does not own) is a decision someone has to make on purpose.
    expect(ruleBody('.staging-modal__resource-values')).toMatch(/gap:\s*var\(--space-3\)/)
    const declaredAnywhere = /--space-3:\s*/.test(readFileSync(resolve(__dirname, '../../index.css'), 'utf8'))
    expect(declaredAnywhere, 'if --space-3 gained a definition, this row got wider on desktop too').toBe(
      false,
    )
  })
})
