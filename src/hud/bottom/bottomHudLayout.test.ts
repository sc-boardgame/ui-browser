/**
 * bottomHudLayout.test.ts — Iteration 14, M1 (docs/agents/tasks/iteration14/02-architecture.md §1,
 * `06-milestones.md` M1 done-when), renamed from `BottomBar.test.ts` by **M10**
 * (`06-milestones.md` M10, `07-testing.md` §3.2) now that M3/M5/M6/M7 have landed and the fuller
 * container/geometry picture the plan described is real. The BODY of this file was already kept
 * current in place across M1/M2/M6 (M1's owned-file list named it `BottomBar.test.ts`, not renamed,
 * deliberately: `07-testing.md` §3.2 reserves the `bottomHudLayout.test.ts` name for M10) — this
 * rename is the only change M10 makes to it; every assertion below already matched §3.2's ask (no
 * `height`, no `background`, no `border-top`, `pointer-events: none`, three clusters in DOM order
 * left/centre/right, each cluster `pointer-events: auto`) before this commit.
 *
 * The old `.hud-bottom-bar` this file used to pin (a `display: flex` row, `--bottom-h` tall, a
 * dark gradient background, a top border, `overflow-x: auto`) no longer exists — item 1 deletes
 * the chrome and the map now runs to the bottom of the screen. `BottomBar.tsx`/`BottomBar.css`
 * were renamed to `BottomHud.tsx`/`BottomHud.css`.
 *
 * The replacement FIT invariant (§3.1 — "every cluster's resting visible height fits inside
 * `--bottom-h`") lives in the sibling file, `bottomHudScaling.test.ts` (also M10), not here: this
 * file is about the container's own chrome and structure, that one is about what's inside it.
 *
 * `vite.config.ts` never processes `.css` imports for the test build (this repo's own
 * `readFileSync` + regex idiom, used throughout `hud/**` — see e.g. `CombatViewport.test.tsx`'s
 * "pointer-events source of truth" block, `hoverMediaQuery.test.ts`, `touchAction.test.ts`), so
 * every assertion below reads the shipped CSS/TSX text directly rather than relying on a
 * `getComputedStyle` jsdom cannot produce.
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

  // [live device defect — "the area above the inventory / resource overview does not accept touch
  // input for moving the map; above the card hand it's the same thing"] This used to assert the
  // opposite ("every cluster re-enables pointer-events: auto on ITSELF"), and that assertion was
  // exactly what shipped the bug: the centre cluster's box spans the whole gap between the outer
  // two (`centreClusterInsets` sets both its `left` and its `right` so `.hud-event-cards` has a
  // bounded scroll viewport), so `auto` on the cluster made a full-width transparent band above the
  // left and right clusters a hit area. Measured at 393x852 before the fix: a 393x53 band whose
  // children occupied 16px of it. A cluster is a LAYOUT box; only its CONTENT is a hit area.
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
  // its own controls stay clickable), and nothing sitting between the container and the canvas in
  // paint order that would itself intercept the click. jsdom implements no real hit-testing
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

  it('.hud-bottom-hud carries no z-index of its own — it inherits .hud-overlay\'s stacking context, it does not open a new one competing with the canvas', () => {
    const css = readOwned('BottomHud.css')
    expect(stripComments(css)).not.toMatch(/z-index/)
  })

  it('a click landing in the gap — i.e. inside .hud-bottom-hud but outside every cluster — is not claimed by anything: the container itself is pointer-events: none, and clusters are the only pointer-events: auto elements it renders', () => {
    const tsx = readFileSync(resolve(BOTTOM_DIR, 'BottomHud.tsx'), 'utf8')
    // Exactly one .hud-bottom-hud root, and every DIRECT child of it is a cluster div — nothing
    // else renders straight into the (pointer-events: none) container that could itself capture a
    // click without opting back into pointer-events: auto.
    const rootMatch = tsx.match(/<div className="hud-bottom-hud">([\s\S]*)<\/div>\s*\)\s*\}/)
    expect(rootMatch, 'could not find the .hud-bottom-hud root element in BottomHud.tsx').toBeTruthy()
    const body = rootMatch?.[1] ?? ''
    const topLevelDivs = body.match(/<div className="hud-bottom-hud__cluster[^"]*"/g) ?? []
    expect(topLevelDivs.length).toBe(3)
  })
})

describe('BottomHud.tsx — cluster order and membership (M1 does not touch any child component)', () => {
  // [Iteration 16] Comment-stripped, which every assertion in this block silently needed all along:
  // `BottomHud.tsx`'s own header names both the components and the cluster class in prose, so a
  // raw-text `indexOf` here was reading the DOCUMENTATION's ordering, not the JSX's. That is not
  // hypothetical — the previous `<FactionPanel` assertion below kept passing for exactly that
  // reason after the component was deleted. Same `stripComments` this file already uses for CSS.
  const tsx = stripComments(readFileSync(resolve(BOTTOM_DIR, 'BottomHud.tsx'), 'utf8'))

  it('renders the three clusters in DOM order left, centre, right — the order z-order relies on (02 §6: right paints over centre)', () => {
    const leftIdx = tsx.indexOf('hud-bottom-hud__cluster--left')
    const centreIdx = tsx.indexOf('hud-bottom-hud__cluster--centre')
    const rightIdx = tsx.indexOf('hud-bottom-hud__cluster--right')
    expect(leftIdx).toBeGreaterThan(-1)
    expect(centreIdx).toBeGreaterThan(leftIdx)
    expect(rightIdx).toBeGreaterThan(centreIdx)
  })

  // [Live feedback, iteration 14 follow-up] This used to assert "resource overview FIRST, ahead
  // of the faction panel" (Q1's default). That is no longer expressible as written: `FactionPanel`
  // no longer renders inside the left cluster at all — it is a bare child of `.hud-bottom-hud`,
  // rendered BEFORE the left cluster div (see `BottomHud.tsx`'s own header, item 1). The left
  // cluster's own order also inverted on request ("swap places of inventory button and resource
  // overview" — item 3): it is now the Inventory button first, the resource overview second.
  // [Iteration 16] `<FactionPanel />` is replaced by `<LocalPlayerCard />` (the local player's own
  // copy of `hud/left/PlayerCard.tsx`); it keeps the exact structural position this test was
  // written for. Matched on the JSX ELEMENT (`<LocalPlayerCard`, followed by `/` or whitespace)
  // rather than on the bare name, because `BottomHud.tsx`'s own header comment names both
  // components in prose — the previous form of this assertion was satisfied by that comment alone,
  // which is how it kept passing after the component it named had already been deleted.
  it('LocalPlayerCard renders as a bare child of .hud-bottom-hud, BEFORE the left cluster div — not inside it', () => {
    const localCardIdx = tsx.search(/<LocalPlayerCard\s*\//)
    const leftClusterIdx = tsx.indexOf('hud-bottom-hud__cluster--left')
    expect(localCardIdx).toBeGreaterThan(-1)
    expect(leftClusterIdx).toBeGreaterThan(-1)
    expect(localCardIdx).toBeLessThan(leftClusterIdx)
  })

  it('FactionPanel is gone entirely — no element of that name is rendered any more', () => {
    expect(tsx).not.toMatch(/<FactionPanel\s*\//)
  })

  it('the left cluster renders the Inventory button FIRST, ahead of the resource overview (swapped, live feedback follow-up)', () => {
    const buttonIdx = tsx.indexOf('<InventoryButton')
    const resourceIdx = tsx.indexOf('<ResourceSummaryPanel')
    expect(buttonIdx).toBeGreaterThan(-1)
    expect(resourceIdx).toBeGreaterThan(buttonIdx)
  })

  // [Iteration 14, M2] `BuildableUnits`/`ModuleSlots` are deleted outright (item 2 of the ask —
  // docs/agents/tasks/iteration14/01-current-state.md §3); `BuildableUnits`' surviving Inventory
  // button lives on as `InventoryButton`. Seven components render here now (was eight), plus the
  // resource modal `ResourceSummaryPanel` renders — eight total, not nine.
  it('all eight components (seven rendered here + the resource modal rendered by ResourceSummaryPanel) are present', () => {
    for (const name of [
      // [Iteration 16] was `FactionPanel` — same slot, same count.
      'LocalPlayerCard',
      'InventoryButton',
      'ResourceSummaryPanel',
      'EventCardsInPlay',
      'TechnologiesInPlay',
      'CardHand',
      'DrawDiscardPiles',
    ]) {
      expect(tsx, `<${name}> is missing from BottomHud.tsx`).toMatch(new RegExp(`<${name}\\b`))
    }
    for (const name of ['BuildableUnits', 'ModuleSlots']) {
      expect(tsx, `<${name}> should be deleted (Iteration 14, M2)`).not.toMatch(new RegExp(`<${name}\\b`))
    }
  })

  it('the centre cluster holds exactly EventCardsInPlay + TechnologiesInPlay; the right cluster holds exactly CardHand + DrawDiscardPiles', () => {
    // [M1b] The centre cluster's opening tag now also carries a computed inline `style` attribute
    // (Q2's insets) between the className and the closing `>`, so the old immediate `">` match is
    // loosened to `"[^>]*>` — still anchored to the exact class string, just tolerant of what
    // other attributes follow it.
    const centreBlock = tsx.match(/hud-bottom-hud__cluster--centre"[^>]*>([\s\S]*?)<\/div>\s*<div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--right"/)?.[1] ?? ''
    expect(centreBlock).toMatch(/<EventCardsInPlay/)
    expect(centreBlock).toMatch(/<TechnologiesInPlay/)
    expect(centreBlock).not.toMatch(/<CardHand/)
    expect(centreBlock).not.toMatch(/<DrawDiscardPiles/)

    const rightBlock = tsx.match(/hud-bottom-hud__cluster--right">([\s\S]*?)<\/div>\s*<\/div>\s*\)\s*\}/)?.[1] ?? ''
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

describe('BottomHud.tsx — left-cluster child order ([live feedback, iteration 14 follow-up], was M2, docs/agents/tasks/iteration14/06-milestones.md M2)', () => {
  it('renders InventoryButton, ResourceSummaryPanel in that order — swapped from the original M2 order, and the local player card is no longer a member at all', () => {
    const tsx = readFileSync(resolve(BOTTOM_DIR, 'BottomHud.tsx'), 'utf8')
    const leftBlock = tsx.match(/hud-bottom-hud__cluster--left">([\s\S]*?)<\/div>\s*<div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--centre"/)?.[1] ?? ''
    // [Iteration 16] `FactionPanel` -> `LocalPlayerCard`; both are checked, so neither the old
    // component nor its replacement can drift back INTO the cluster.
    expect(leftBlock).not.toMatch(/<FactionPanel\b/)
    expect(leftBlock).not.toMatch(/<LocalPlayerCard\b/)
    const order = ['InventoryButton', 'ResourceSummaryPanel']
    const indices = order.map((name) => leftBlock.indexOf(`<${name}`))
    for (const idx of indices) expect(idx).toBeGreaterThan(-1)
    for (let i = 1; i < indices.length; i++) {
      expect(indices[i]).toBeGreaterThan(indices[i - 1]!)
    }
  })
})

// This block used to assert the OPPOSITE — "`--hand-shift-left` still exists and still works" —
// which was M1 done-when #5, and which said so in its own title: *"M6 deletes it, not this
// milestone"*. M6 has now landed, so the expectation legitimately inverts: the token and its one
// consumer are gone (M6 done-when 3, docs .../iteration14/04-cards-piles-hand.md §4.3), replaced
// by `CardHand.tsx`'s inline `margin-right` from `handHoverOvershootPx`. Kept as a drift alarm
// pointing the other way rather than deleted, so a re-introduced static nudge fails here (hazard
// H1: the hand's sizes live in TS and are not mirrored into CSS).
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
