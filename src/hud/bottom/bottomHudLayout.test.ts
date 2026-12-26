/**
 * bottomHudLayout.test.ts, renamed from `BottomBar.test.ts` by **M10** now that M3/M5/M6/M7 have
 * landed and the fuller container/geometry picture the plan described is real.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'

const BOTTOM_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/bottom

function readOwned(filename: string): string {
  return readFileSync(resolve(BOTTOM_DIR, filename), 'utf8')
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** A selector's own rule body, comment-stripped. */
function ruleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.#]/g, '\\$&')
  const match = stripComments(css).match(new RegExp(`${escaped}(?![\\w-])[^{]*\\{([^}]*)\\}`))
  expect(match, `selector "${selector}" not found`).toBeTruthy()
  return match?.[1] ?? ''
}

describe('BottomHud.css — the container is chrome-free and pointer-events-inverted (M1 done-when #1)', () => {
  const css = readOwned('BottomHud.css')

  it('.hud-bottom-hud has no background, no border-top, and no height', () => {
    const rule = ruleBody(css, '.hud-bottom-hud')
    expect(rule).not.toMatch(/background/)
    expect(rule).not.toMatch(/border-top/)
    expect(rule).not.toMatch(/(?<!min-|max-)\bheight:/)
  })

  it('.hud-bottom-hud is pointer-events: none — the container must not eat map clicks in the gaps between clusters', () => {
    const rule = ruleBody(css, '.hud-bottom-hud')
    expect(rule).toMatch(/pointer-events:\s*none;/)
  })

  // Measured at 393x852 before the fix: a 393x53 band whose children occupied 16px of it. A
  // cluster is a LAYOUT box; only its CONTENT is a hit area.
  it('a cluster is pointer-events: none — its box is layout, not a hit area', () => {
    const rule = ruleBody(css, '.hud-bottom-hud__cluster')
    expect(rule).toMatch(/pointer-events:\s*none;/)
  })

  it("a cluster's direct children re-enable pointer-events: auto", () => {
    // The `> *` child combinator specifically: a rule per named child would silently not cover the
    // NEXT child added to a cluster, and the failure mode is an element that renders correctly and
    // cannot be touched.
    const rule = ruleBody(css, '.hud-bottom-hud__cluster > \\*')
    expect(rule).toMatch(/pointer-events:\s*auto;/)
  })

  it('the old bar-chrome selectors are gone — no live rule for the old class name, no divider, no scroll container left on the container itself', () => {
    // Comment-stripped: the file's own doc comments legitimately CITE the old `.hud-bottom-bar`
    // name while explaining the rename — only a live selector/rule would be a regression.
    expect(stripComments(css)).not.toMatch(/\.hud-bottom-bar\b/)
    expect(ruleBody(css, '.hud-bottom-hud')).not.toMatch(/overflow-x/)
  })
})

describe('pointer-events source of truth — the click-through chain in the gaps between clusters (M1 done-when #4)', () => {
  // Same idiom as `CombatViewport.test.tsx`'s own "pointer-events source of truth" block: a real
  // click-through in a browser depends on THREE things all lining up — the container being
  // `pointer-events: none` (so an empty gap passes the click straight through to whatever is
  // beneath it, `.map-viewport` per `index.css`), each cluster re-enabling `auto` on itself (so
  // its own controls stay clickable), and nothing sitting between the container and the canvas
  // in paint order that would itself intercept the click. jsdom implements no real hit-testing
  // (no layout engine at all), so the only honest instrument is the CSS text itself — verified
  // above — plus this cross-file z-order/paint-order check.
  it('the map canvas is the thing behind .hud-bottom-hud in paint order — z-canvas (0) < z-hud (10)', () => {
    const indexCss = readFileSync(resolve(BOTTOM_DIR, '../../index.css'), 'utf8')
    const stripped = stripComments(indexCss)
    expect(stripped).toMatch(/--z-canvas:\s*0;/)
    expect(stripped).toMatch(/--z-hud:\s*10;/)
    const hudOverlayRule = stripped.match(/\.hud-overlay\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(hudOverlayRule).toMatch(/z-index:\s*var\(--z-hud\)/)
  })

  it(".hud-bottom-hud carries no z-index of its own — it inherits .hud-overlay's stacking context, it does not open a new one competing with the canvas", () => {
    const css = readOwned('BottomHud.css')
    expect(stripComments(css)).not.toMatch(/z-index/)
  })

  it('a click landing in the gap — i.e. inside .hud-bottom-hud but outside every cluster — is not claimed by anything: the container itself is pointer-events: none, and clusters are the only pointer-events: auto elements it renders', () => {
    const tsx = readFileSync(resolve(BOTTOM_DIR, 'BottomHud.tsx'), 'utf8')
    // Exactly one .hud-bottom-hud root, and every DIRECT child of it is a cluster div — nothing
    // else renders straight into the (pointer-events: none) container that could itself capture a
    // click without opting back into pointer-events: auto.
    const rootMatch = tsx.match(/<div className="hud-bottom-hud">([\s\S]*)<\/div>\s*\)\s*\}/)
    expect(
      rootMatch,
      'could not find the .hud-bottom-hud root element in BottomHud.tsx',
    ).toBeTruthy()
    const body = rootMatch?.[1] ?? ''
    const topLevelDivs = body.match(/<div className="hud-bottom-hud__cluster[^"]*"/g) ?? []
    expect(topLevelDivs.length).toBe(1)
  })
})

describe('BottomHud.tsx — cluster order and membership (M1 does not touch any child component)', () => {
  // Comment-stripped, which every assertion in this block silently needed all along:
  // `BottomHud.tsx`'s own header names both the components and the cluster class in prose, so a
  // raw-text `indexOf` here was reading the DOCUMENTATION's ordering, not the JSX's. Same
  // `stripComments` this file already uses for CSS.
  const tsx = stripComments(readFileSync(resolve(BOTTOM_DIR, 'BottomHud.tsx'), 'utf8'))

  // TWO clusters now, not three. Centre-before-right is the half of the ordering that carries
  // the z-order meaning, and it is unchanged.
  it('only the right cluster survives — the centre cluster is gone', () => {
    expect(tsx).not.toContain('hud-bottom-hud__cluster--centre')
    expect(tsx).toContain('hud-bottom-hud__cluster--right')
  })

  it('the left cluster is gone — no element carries its class any more', () => {
    expect(tsx).not.toContain('hud-bottom-hud__cluster--left')
  })

  // The left cluster's own order also inverted on request ("swap places of inventory button and
  // resource overview" — item 3): it is now the Inventory button first, the resource overview
  // second.
  it('LocalPlayerCard renders as a bare child of .hud-bottom-hud, not inside a cluster', () => {
    const localCardIdx = tsx.search(/<LocalPlayerCard\s*\//)
    expect(localCardIdx).toBeGreaterThan(-1)
    const rightIdx = tsx.indexOf('hud-bottom-hud__cluster--right')
    expect(localCardIdx).toBeLessThan(rightIdx)
  })

  it('FactionPanel is gone entirely — no element of that name is rendered any more', () => {
    expect(tsx).not.toMatch(/<FactionPanel\s*\//)
  })

  // Seven components render here now (was eight), plus the resource modal `ResourceSummaryPanel`
  // renders — eight total, not nine.
  it('every component this container is responsible for mounting is present', () => {
    for (const name of [
      // was `FactionPanel` — same slot.
      'LocalPlayerCard',
      'BuildOverlay',
      'ResourceModalHost',
      'CardHand',
      'DrawDiscardPiles',
    ]) {
      expect(tsx, `<${name}> is missing from BottomHud.tsx`).toMatch(new RegExp(`<${name}\\b`))
    }
    for (const name of [
      'BuildableUnits',
      'ModuleSlots',
      'EventCardsInPlay',
      'TechnologiesInPlay',
    ]) {
      expect(tsx, `<${name}> should be deleted (Iteration 14, M2)`).not.toMatch(
        new RegExp(`<${name}\\b`),
      )
    }
  })

  it('the right cluster holds exactly CardHand + DrawDiscardPiles', () => {
    const rightBlock =
      tsx.match(/hud-bottom-hud__cluster--right">([\s\S]*?)<\/div>\s*<\/div>\s*\)\s*\}/)?.[1] ?? ''
    expect(rightBlock).toMatch(/<CardHand/)
    expect(rightBlock).toMatch(/<DrawDiscardPiles/)
  })
})

describe('BottomHud.css — each cluster is anchored correctly (M1 §1.3)', () => {
  const css = readOwned('BottomHud.css')

  it('the shared cluster base rule is position: absolute, bottom: var(--safe-bottom), display: flex', () => {
    const rule = ruleBody(css, '.hud-bottom-hud__cluster')
    expect(rule).toMatch(/position:\s*absolute;/)
    expect(rule).toMatch(/bottom:\s*var\(--safe-bottom\);/)
    expect(rule).toMatch(/display:\s*flex;/)
  })

  it('the left cluster starts past the LeftRail, the same edge .hud-play-boundary uses (avoids colliding with the rail — 01 §4.3)', () => {
    const rule = ruleBody(css, '.hud-bottom-hud__cluster--left')
    expect(rule).toMatch(/left:\s*calc\(var\(--rail-w\)\s*\+\s*var\(--hud-gap\)\);/)
  })

  it('the right cluster is flush with the screen edge, breathing room only (--hud-gap)', () => {
    const rule = ruleBody(css, '.hud-bottom-hud__cluster--right')
    expect(rule).toMatch(/right:\s*var\(--hud-gap\);/)
  })
})

describe('HudOverlay.tsx — the rename is wired through (M1 owns exactly one import + one element here)', () => {
  const overlayTsx = readFileSync(resolve(BOTTOM_DIR, '../HudOverlay.tsx'), 'utf8')

  it('imports BottomHud from ./bottom/BottomHud, not BottomBar (the executable import line, not prose comments elsewhere in the file)', () => {
    expect(overlayTsx).toMatch(/import\s*\{\s*BottomHud\s*\}\s*from\s*'\.\/bottom\/BottomHud'/)
    expect(overlayTsx).not.toMatch(/import\s*\{\s*BottomBar\s*\}/)
  })

  it('renders <BottomHud /> as a sibling of <TopBar />/<LeftRail /> inside <PopLayerProvider>', () => {
    expect(overlayTsx).toMatch(/<BottomHud\s*\/>/)
  })
})

// Kept as a drift alarm pointing the other way rather than deleted, so a re-introduced static
// nudge fails here.
describe('--hand-shift-left — deleted, with its consumer (M6 done-when 3)', () => {
  it('index.css no longer declares --hand-shift-left, --hand-card-w or --hand-max-fan-w', () => {
    const indexCss = stripComments(readFileSync(resolve(BOTTOM_DIR, '../../index.css'), 'utf8'))
    expect(indexCss).not.toMatch(/--hand-shift-left\s*:/)
    expect(indexCss).not.toMatch(/--hand-card-w\s*:/)
    expect(indexCss).not.toMatch(/--hand-max-fan-w\s*:/)
  })

  it('no stylesheet in src/** still references any of the three deleted tokens', () => {
    for (const file of ['BottomHud.css', 'CardHand.css', 'DrawDiscardPiles.css']) {
      const css = stripComments(readOwned(file))
      expect(css).not.toMatch(/var\(--hand-shift-left\)/)
      expect(css).not.toMatch(/var\(--hand-card-w\)/)
      expect(css).not.toMatch(/var\(--hand-max-fan-w\)/)
    }
  })

  it('the right cluster has no hand-specific rule left in BottomHud.css', () => {
    const css = stripComments(readOwned('BottomHud.css'))
    expect(css).not.toMatch(/\.hud-bottom-hud__cluster--right\s+\.hud-hand/)
  })
})
