/**
 * "These buttons never overlap" — as an assertion about PIXELS, on a table of real viewports.
 *
 * Maintainer: *"The menu button and the 'cross' button (to close eg. inventory or console)
 * sometimes overlap (different scenarios, depending on device, mobile desktop etc). Make this more
 * resilient so these buttons never overlap."*
 *
 * ## Why the geometry is re-modelled here instead of measured
 *
 * `vitest`'s config has `css: false`, so a stylesheet is never applied in jsdom, and jsdom performs
 * no layout regardless — `getBoundingClientRect()` is all zeros for every element, on every
 * viewport. Overlap is simply not observable by rendering. `TopBar.reachability.test.ts` makes the
 * same argument for the stacking half of this problem and reads the shipped CSS; this file does the
 * positional half the same way, one step further: it resolves the token arithmetic to numbers.
 *
 * ## The drift guard, which is the point of §1
 *
 * A hand-written model of a stylesheet is worth nothing once the stylesheet moves on — it would
 * keep passing while the app broke, which is worse than no test. So §1 pins every expression this
 * file's model mirrors against the shipped CSS text, exactly the way `state/uiScale.test.ts` pins
 * `--hud-safe-top`'s declaration. Change a token and §1 fails first, naming the line to update
 * here; the numbers in §3 are then trustworthy because they are known to still be the app's.
 *
 * ## What §3 actually proves
 *
 * For each viewport it builds two rects from the same tokens the browser would — the menu button's,
 * and the Inventory panel's `×` — and asserts they are disjoint. It also asserts the UNFIXED
 * geometry (the `×` without `--hud-modal-close-shift`) DID overlap on those same viewports, so the
 * table cannot quietly degrade into a tautology if the shift is later removed or zeroed: the "was
 * broken" row and the "is fixed" row would then contradict each other.
 *
 * `--safe-*` is `0px` throughout: `env(safe-area-inset-*)` is a device value with no CSS-side
 * definition to read, and every term it appears in adds it to BOTH the menu button and the panel,
 * so it cancels out of the comparison. That is asserted in §1 rather than assumed.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { computeUiScale } from '../../state/uiScale'
import { isPhoneSizedViewport } from './phoneViewport'
import {
  PANEL_RIGHT_VAR,
  PANEL_TOP_VAR,
  RIGHT_UNKNOWN,
  TOP_DEFAULT,
  TOP_UNKNOWN,
  isUsableInset,
  menuCornerReserveVars,
  panelRightInset,
  panelTopInset,
} from './menuCornerReserve'

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const css = (rel: string) => readFileSync(resolve(SRC, rel), 'utf8')
const stripComments = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '')
/** Collapses whitespace so a declaration can be matched regardless of how prettier wrapped it. */
const flat = (t: string) => stripComments(t).replace(/\s+/g, ' ')

// ─────────────────────────────────────────────────────────────────────────────────────────────
// §1 — the model below mirrors these declarations. If one changes, this section fails first.
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('the shipped tokens the geometry model mirrors', () => {
  const root = flat(css('index.css'))

  it('index.css owns the menu button size', () => {
    expect(root).toContain('--menu-btn-w: 34px;')
    expect(root).toContain('--menu-btn-h: 30px;')
  })

  it('index.css owns where the menu button sits', () => {
    expect(root).toContain(
      '--menu-btn-top: calc(var(--safe-top) + var(--hud-gap) + (var(--topbar-h) - var(--menu-btn-h)) / 2);',
    )
    expect(root).toContain(
      '--menu-btn-right: calc(var(--menu-inset) + var(--safe-right) + var(--hud-gap));',
    )
  })

  it('the reserve is the button plus one --hud-gap on each open side', () => {
    expect(root).toContain(
      '--menu-reserve-w: calc(var(--menu-btn-right) + var(--menu-btn-w) + var(--hud-gap));',
    )
    expect(root).toContain(
      '--menu-reserve-bottom: calc(var(--menu-btn-top) + var(--menu-btn-h) + var(--hud-gap));',
    )
  })

  it('--menu-inset is a :root token (desktop) with a phone override — not a local fallback', () => {
    // It has to be visible to `--menu-reserve-w`, which a value set on `.hud-topbar__menu` is not.
    expect(root).toContain('--menu-inset: var(--space-2);')
    expect(root).toContain('--menu-inset: 0px;')
    expect(flat(css('hud/top/TopBar.css'))).not.toContain('--menu-inset:')
  })

  it('the sizing tokens the model resolves are unchanged', () => {
    expect(root).toContain(
      '--topbar-h: clamp(calc(40px * var(--ui-scale)), 6vh, calc(56px * var(--ui-scale)));',
    )
    expect(root).toContain('--hud-gap: calc(8px * var(--ui-scale));')
    expect(root).toContain('--space-2: calc(8px * var(--ui-scale));')
  })

  it('every --safe-* term defaults to 0px, so it cancels out of the comparison', () => {
    expect(root).toMatch(/--safe-top:\s*env\(safe-area-inset-top,\s*0px\);/)
    expect(root).toMatch(/--safe-right:\s*env\(safe-area-inset-right,\s*0px\);/)
  })

  it('TopBar.css reads the tokens instead of re-declaring the geometry', () => {
    const topbar = flat(css('hud/top/TopBar.css'))
    expect(topbar).toContain('top: var(--menu-btn-top);')
    expect(topbar).toContain('right: var(--menu-btn-right);')
    expect(topbar).toContain('width: var(--menu-btn-w);')
    expect(topbar).toContain('height: var(--menu-btn-h);')
    // The two literals the tokens replaced must not creep back in beside them.
    expect(topbar).not.toMatch(/var\(--topbar-h\)\s*-\s*30px/)
  })

  it('Modal.css derives the close button geometry from the reserve', () => {
    const modal = flat(css('hud/common/Modal.css'))
    expect(modal).toContain('--hud-modal-close-size: 24px;')
    expect(modal).toContain('--hud-modal-close-inset: 6px;')
    expect(modal).toContain(
      '--hud-modal-close-need-x: max( 0px, calc(var(--menu-reserve-w) - var(--hud-modal-panel-right) - var(--hud-modal-close-inset)) );',
    )
    expect(modal).toContain(
      '--hud-modal-close-need-y: max( 0px, calc(var(--menu-reserve-bottom) - var(--hud-modal-panel-top) - var(--hud-modal-close-inset)) );',
    )
    expect(modal).toContain(
      '--hud-modal-close-shift: min( var(--hud-modal-close-need-x), calc(var(--hud-modal-close-need-y) * 1000) );',
    )
    expect(modal).toContain(
      'right: calc(var(--hud-modal-close-inset) + var(--hud-modal-close-shift));',
    )
  })

  it('the two custom properties Modal.tsx publishes are the ones Modal.css reads', () => {
    const modal = flat(css('hud/common/Modal.css'))
    expect(modal).toContain(`${PANEL_TOP_VAR}: ${TOP_DEFAULT};`)
    expect(modal).toContain(`${PANEL_RIGHT_VAR}: ${RIGHT_UNKNOWN};`)
  })

  it('the Inventory panel is still the top-right-anchored panel the table models', () => {
    const layout = stripComments(css('hud/build/buildLayout.ts'))
    expect(layout).toContain('const INVENTORY_RIGHT_VW = 1.5')
    expect(layout).toContain("top: 'var(--build-inventory-top, 2.5vh)'")
    expect(layout).toContain('right: `${INVENTORY_RIGHT_VW}vw`')
    // …and on a phone it is pinned to the very top edge, which is the worst case in the table.
    expect(flat(css('hud/build/BuildOverlay.css'))).toContain(
      '--build-inventory-top: var(--safe-top);',
    )
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// §2 — the pure TypeScript half: which placement values are forwarded, and which are refused.
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('isUsableInset', () => {
  it('accepts absolute lengths, calc() and var()', () => {
    expect(isUsableInset('2.5vh')).toBe(true)
    expect(isUsableInset('1.5vw')).toBe(true)
    expect(isUsableInset('var(--build-inventory-top, 2.5vh)')).toBe(true)
    expect(isUsableInset('calc(1vw + 12px)')).toBe(true)
  })

  it('refuses a percentage anywhere in the value', () => {
    // The published pair is consumed inside a `right:` calc, where a percentage resolves against
    // the containing block's WIDTH — so a vertical `50%` would compare half the screen's width
    // against a vertical reserve. See menuCornerReserve.ts's header.
    expect(isUsableInset('50%')).toBe(false)
    expect(isUsableInset('calc(50% - 20px)')).toBe(false)
  })

  it('refuses auto, the CSS-wide keywords, and empty/absent values', () => {
    expect(isUsableInset('auto')).toBe(false)
    expect(isUsableInset('inherit')).toBe(false)
    expect(isUsableInset('unset')).toBe(false)
    expect(isUsableInset('   ')).toBe(false)
    expect(isUsableInset(undefined)).toBe(false)
  })
})

describe('panelTopInset', () => {
  it('forwards a usable top', () => {
    expect(panelTopInset({ top: '2.5vh' })).toBe('2.5vh')
  })

  it('substitutes Modal.css own default when the caller omitted the edge', () => {
    expect(panelTopInset({ left: '1vw' })).toBe(TOP_DEFAULT)
    expect(panelTopInset(undefined)).toBe(TOP_DEFAULT)
  })

  it('assumes the screen top when the edge is present but unknowable', () => {
    // Conservative on purpose: `top` only GATES the adjustment, so over-opening the gate costs
    // nothing while the horizontal term is zero.
    expect(panelTopInset({ top: 'auto', bottom: '10px' })).toBe(TOP_UNKNOWN)
    expect(panelTopInset({ top: '50%', transform: 'translateY(-50%)' })).toBe(TOP_UNKNOWN)
  })
})

describe('panelRightInset', () => {
  it('forwards a usable right', () => {
    expect(panelRightInset({ top: '2.5vh', right: '1.5vw' })).toBe('1.5vw')
  })

  it('derives one from left + width when the panel is anchored the other way', () => {
    expect(panelRightInset({ left: '1vw', width: '200px' })).toBe('calc(100vw - (1vw) - (200px))')
  })

  it('falls back to the no-op sentinel when neither is available', () => {
    // Every centred panel lands here — `left: '50%'` carries a percentage, `width: 'fit-content'`
    // is not a length — and the sentinel is exactly what they want: no adjustment at all.
    expect(panelRightInset({ left: '50%', width: 'fit-content' })).toBe(RIGHT_UNKNOWN)
    expect(panelRightInset({ top: '50%', left: '50%' })).toBe(RIGHT_UNKNOWN)
    expect(panelRightInset({ right: 'auto', left: '1vw', width: 'auto' })).toBe(RIGHT_UNKNOWN)
    expect(panelRightInset(undefined)).toBe(RIGHT_UNKNOWN)
  })
})

describe('menuCornerReserveVars', () => {
  it('always publishes both properties, never one', () => {
    // The CSS reads them as a pair; a half-published pair would mix a real inset with a default.
    expect(menuCornerReserveVars({ top: '2.5vh', right: '1.5vw' })).toEqual({
      [PANEL_TOP_VAR]: '2.5vh',
      [PANEL_RIGHT_VAR]: '1.5vw',
    })
    expect(Object.keys(menuCornerReserveVars(undefined))).toEqual([PANEL_TOP_VAR, PANEL_RIGHT_VAR])
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// §3 — the actual claim: on every viewport in the table, the two rects are disjoint.
// ─────────────────────────────────────────────────────────────────────────────────────────────

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

const rectsOverlap = (a: Rect, b: Rect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** Everything `:root` resolves to at a given viewport, per the declarations pinned in §1. */
function tokens(w: number, h: number) {
  const scale = computeUiScale(w, h)
  const phone = isPhoneSizedViewport(w, h)
  const hudGap = 8 * scale
  const space2 = 8 * scale
  const topbarH = Math.min(Math.max(40 * scale, 0.06 * h), 56 * scale)
  const menuBtnW = 34
  const menuBtnH = 30
  const menuInset = phone ? 0 : space2
  const menuBtnTop = hudGap + (topbarH - menuBtnH) / 2
  const menuBtnRight = menuInset + hudGap
  return {
    phone,
    hudGap,
    menuBtnW,
    menuBtnH,
    menuBtnTop,
    menuBtnRight,
    reserveW: menuBtnRight + menuBtnW + hudGap,
    reserveBottom: menuBtnTop + menuBtnH + hudGap,
  }
}

const menuButtonRect = (w: number, h: number): Rect => {
  const t = tokens(w, h)
  return {
    left: w - t.menuBtnRight - t.menuBtnW,
    right: w - t.menuBtnRight,
    top: t.menuBtnTop,
    bottom: t.menuBtnTop + t.menuBtnH,
  }
}

const CLOSE_SIZE = 24
const CLOSE_INSET = 6

/** `.hud-modal__close`'s rect for a panel at the given insets — `withShift: false` reproduces the
 *  pre-fix geometry, which §3 asserts really was broken. */
function modalCloseRect(
  w: number,
  h: number,
  panelTop: number,
  panelRight: number,
  withShift: boolean,
): Rect {
  const t = tokens(w, h)
  const needX = Math.max(0, t.reserveW - panelRight - CLOSE_INSET)
  const needY = Math.max(0, t.reserveBottom - panelTop - CLOSE_INSET)
  // `min(need-x, need-y * 1000)` — the CSS gate, exactly: no horizontal escape unless the vertical
  // axis also overlaps.
  const shift = withShift ? Math.min(needX, needY * 1000) : 0
  const right = w - panelRight - CLOSE_INSET - shift
  return {
    left: right - CLOSE_SIZE,
    right,
    top: panelTop + CLOSE_INSET,
    bottom: panelTop + CLOSE_INSET + CLOSE_SIZE,
  }
}

/** The Inventory panel's own insets, per the placement pinned in §1. */
function inventoryPanel(w: number, h: number) {
  // `--build-inventory-top` is `var(--safe-top)` (0px, no notch) on a phone, `2.5vh` elsewhere.
  const top = isPhoneSizedViewport(w, h) ? 0 : 0.025 * h
  return { top, right: 0.015 * w }
}

const VIEWPORTS: { label: string; w: number; h: number }[] = [
  { label: 'desktop 1920x1080', w: 1920, h: 1080 },
  { label: 'laptop 1440x900', w: 1440, h: 900 },
  { label: 'laptop 1366x768', w: 1366, h: 768 },
  { label: 'desktop minimum 1280x720', w: 1280, h: 720 },
  { label: 'tablet landscape 1024x768', w: 1024, h: 768 },
  { label: 'tablet portrait 820x1180', w: 820, h: 1180 },
  { label: 'just above the phone width threshold 768x1024', w: 768, h: 1024 },
  { label: 'phone portrait 393x852', w: 393, h: 852 },
  { label: 'phone landscape 852x393', w: 852, h: 393 },
  { label: 'small phone portrait 360x640', w: 360, h: 640 },
]

describe('the Inventory close button vs the menu button', () => {
  it.each(VIEWPORTS)('never overlap at $label', ({ w, h }) => {
    const panel = inventoryPanel(w, h)
    const close = modalCloseRect(w, h, panel.top, panel.right, true)
    expect(rectsOverlap(close, menuButtonRect(w, h))).toBe(false)
  })

  it.each(VIEWPORTS)('DID overlap at $label before the shift existed', ({ w, h }) => {
    // Guards the table against becoming a tautology: if `--hud-modal-close-shift` is ever removed
    // or zeroed, the row above starts failing rather than this one starting to pass.
    const panel = inventoryPanel(w, h)
    const close = modalCloseRect(w, h, panel.top, panel.right, false)
    expect(rectsOverlap(close, menuButtonRect(w, h))).toBe(true)
  })

  it.each(VIEWPORTS)('the shifted button stays inside its own panel at $label', ({ w, h }) => {
    // The escape is only useful if the `×` is still ON the panel it closes. The Inventory's left
    // edge is far to the left of its right edge in every case, so this is generous — it is here to
    // catch a future placement that is both narrow and cornered.
    const panel = inventoryPanel(w, h)
    const close = modalCloseRect(w, h, panel.top, panel.right, true)
    const panelRightEdge = w - panel.right
    expect(close.right).toBeLessThanOrEqual(panelRightEdge)
    expect(close.left).toBeGreaterThan(0)
  })
})

describe('panels that were already clear are left alone', () => {
  it.each(VIEWPORTS)('a centred top-anchored staging panel gets no shift at $label', ({ w, h }) => {
    // `panelRightInset` returns the `100vw` sentinel for these, so `need-x` floors at zero.
    const t = tokens(w, h)
    expect(Math.max(0, t.reserveW - w - CLOSE_INSET)).toBe(0)
  })

  it.each(VIEWPORTS)('a bottom-anchored right-hand panel gets no shift at $label', ({ w, h }) => {
    // `need-y` is zero well below the reserve, so the vertical gate keeps the `×` in its corner
    // even though this panel IS hard against the right edge.
    const t = tokens(w, h)
    const panelTop = h / 2
    const needX = Math.max(0, t.reserveW - 0.015 * w - CLOSE_INSET)
    const needY = Math.max(0, t.reserveBottom - panelTop - CLOSE_INSET)
    expect(needY).toBe(0)
    expect(Math.min(needX, needY * 1000)).toBe(0)
  })
})

describe('the console close button vs the menu button', () => {
  // Not a `<Modal>` — `.console-panel__close` is an in-flow flex item in the panel's own header,
  // so `--hud-modal-close-shift` does not reach it. It clears the button structurally instead, and
  // this pins BOTH halves of that argument rather than trusting either.
  const CONSOLE_CLOSE = 18
  const HEADER_PAD_Y = 2

  it('the console header padding the model uses is the shipped one', () => {
    expect(flat(css('console/ConsolePanel.css'))).toContain('padding: 2px var(--space-2);')
  })

  it('the menu is hidden on exactly the viewports where the console goes full-bleed', () => {
    // The phone branch of the argument: there the console covers the screen and the menu button is
    // `display: none`, so no overlap is possible whatever the arithmetic says.
    const consolePhone =
      /@media \(max-width: 767\.98px\), \(max-height: 479\.98px\) \{ \.console-panel \{ inset: 0;/
    const menuPhone =
      /@media \(max-width: 767\.98px\), \(max-height: 479\.98px\) \{ \.hud-topbar__menu--console-open \{ display: none; \} \}/
    expect(flat(css('console/ConsolePanel.css'))).toMatch(consolePhone)
    expect(flat(css('hud/top/TopBar.css'))).toMatch(menuPhone)
  })

  it.each(VIEWPORTS.filter((v) => !isPhoneSizedViewport(v.w, v.h)))(
    'clears the menu button at $label',
    ({ w, h }) => {
      const t = tokens(w, h)
      const topbarH = Math.min(
        Math.max(40 * computeUiScale(w, h), 0.06 * h),
        56 * computeUiScale(w, h),
      )
      const panelTop = topbarH + t.hudGap
      const rightEdge = w - t.hudGap - 8 * computeUiScale(w, h) // panel right inset + header padding
      const close: Rect = {
        left: rightEdge - CONSOLE_CLOSE,
        right: rightEdge,
        top: panelTop + HEADER_PAD_Y,
        bottom: panelTop + HEADER_PAD_Y + CONSOLE_CLOSE,
      }
      expect(rectsOverlap(close, menuButtonRect(w, h))).toBe(false)
    },
  )
})
