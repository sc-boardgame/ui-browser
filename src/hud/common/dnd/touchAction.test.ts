/**
 * touchAction.test.ts — Iteration 13, M3 (docs/agents/tasks/iteration13/02-platform-foundations.md
 * §3, pinned per docs/agents/tasks/iteration13/05-testing.md §3.4).
 *
 * A grep test, in the "hand-maintained allowlist plus a drift alarm" idiom `commandsArea.ts`
 * already uses, and for the same reason `pointerSessionSweep.test.ts` (M2's own sweep, right next
 * to this file) states in its own header: jsdom implements Pointer Events well enough to dispatch
 * them, but implements `touch-action` NOT AT ALL (05-testing.md §3) — a real `getComputedStyle`
 * read in a test would report nothing, so a CSS-TEXT assertion against the real stylesheets is the
 * only honest instrument available, and this file's report says so rather than pretending
 * otherwise. This is exactly the discipline `04-milestones.md`'s task instructions ask for.
 *
 * Two tables, mirroring the doc's own two-sided "done when" (`04-milestones.md` §2, M3's box):
 *
 *  1. every drag-source selector resolves a `touch-action: none` declaration — the eight systems
 *     of `01-interaction-inventory.md` §3, plus the map and combat canvases (`02` §3's policy
 *     table's first four rows);
 *  2. every scroll-container selector resolves a `pan-x`/`pan-y`/`auto` declaration, NEVER `none`
 *     — hazard H2 (`#app-root`'s own `touch-action: none` silently killing a descendant's scroll
 *     unless it re-declares its own).
 *
 * A future drag source or scroll container added to either list without its own declaration fails
 * here rather than failing silently on a phone — that drift alarm is the entire point, exactly as
 * `pointerSessionSweep.test.ts` argues for M2's eight systems.
 *
 * Several rows below are declared in files this task does NOT own the *file* for (`BuildOverlay.css`
 * is M8's; `CombatStagingArea.css`/`CombatModulesStrip.css`/`CombatViewport.css`/`CombatHands.css`
 * are M9's; `BottomBar.css` is M7's; `EventCardTray.css` is M10's) — they are read-only regression
 * pins on OTHER milestones' already-landed `touch-action` work, included because M3's own
 * done-when #1/#2 talk about the property across the WHOLE app, not just the files this task edited
 * a line of. `ResourceModal.css`/`SetupStaging.css`/`EventCardStaging.css`/`StagingTile.css`/
 * `CombatPanRail.css` were correct before this task started (`04-milestones.md` §2 M3's box,
 * `02-platform-foundations.md` §3) and are pinned here for the same reason.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const DND_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/common/dnd
const SRC_ROOT = resolve(DND_DIR, '../../..') // .../ui-browser/src

function css(relPath: string): string {
  return readFileSync(resolve(SRC_ROOT, relPath), 'utf8')
}

/** Strips block comments so a selector or property name quoted in a doc comment (several of these
 *  files quote their own class names while explaining them, this file included) is never read as a
 *  live declaration. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Finds `selector { ... }`'s own rule body. `[^{]*\{` (not `\s*\{`) deliberately tolerates a
 *  comma-separated selector list between the named selector and the opening brace — e.g.
 *  `CombatViewport.css`'s `.hud-combat > canvas,\n.hud-combat__scene {` — since the property being
 *  asserted applies to the whole rule regardless of which selector in the list is named here. */
function ruleBody(fileText: string, selector: string): string {
  const body = stripComments(fileText)
  const escaped = selector.replace(/[.#]/g, '\\$&')
  // `(?![\w-])` guards the selector's own right edge so `.setup-staging__tile` cannot match inside
  // `.setup-staging__tiles` (the plural CONTAINER, a different rule entirely) — a real bug this
  // file's own first draft hit.
  const match = body.match(new RegExp(`${escaped}(?![\\w-])[^{]*\\{([^}]*)\\}`))
  expect(match, `selector "${selector}" not found`).toBeTruthy()
  return match?.[1] ?? ''
}

// ── Table 1 — drag sources: every one resolves touch-action: none ─────────────────────────────
// The eight systems of 01-interaction-inventory.md §3, plus the map/combat canvases (02 §3's
// policy table). Systems whose source is an R3F mesh INSIDE a <Canvas> (3.1's map tokens, 3.8's
// combat unit/card slots) have no separate DOM element of their own — they are covered by the
// canvas row, not listed a second time here.

const DRAG_SOURCES: Array<{ file: string; selector: string; note: string }> = [
  { file: 'index.css', selector: '.map-viewport canvas', note: 'the map canvas — systems 2.1-2.4, 3.1' },
  { file: 'hud/combat/CombatViewport.css', selector: '.hud-combat > canvas', note: 'the combat canvas — system 3.8 (unit/card slots are R3F meshes inside it)' },
  { file: 'hud/bottom/ResourceModal.css', selector: '.resource-modal__worker--source', note: 'system 3.2 — DOM snap drag' },
  { file: 'hud/build/BuildOverlay.css', selector: '.build-model-tile', note: 'systems 3.3/3.4 — Build overlay tile drag / Staging -> map placement' },
  { file: 'hud/bottom/BuildableUnits.css', selector: '.hud-buildable-units__tile--draggable', note: 'system 3.5 — Buildable-unit drag' },
  { file: 'hud/setup/SetupStaging.css', selector: '.setup-staging__tile', note: 'system 3.6 — Setup staging drag' },
  { file: 'hud/event/EventCardStaging.css', selector: '.event-card-staging__tile', note: 'system 3.7 — Event-card granted-unit drag' },
  { file: 'hud/common/staging/StagingTile.css', selector: '.hud-staging-tile', note: 'system 3.8 — combat staging tiles (shared base class)' },
  { file: 'hud/combat/CombatHands.css', selector: '.hud-combat-hands__card', note: 'system 3.8 — combat hand cards (the one DOM, non-R3F, combat drag source)' },
]

describe('M3 sweep — every drag source resolves touch-action: none (02 §3, 04 §2 M3 done-when #1)', () => {
  it.each(DRAG_SOURCES.map((d) => [`${d.note} (${d.file} ${d.selector})`, d.file, d.selector] as const))(
    '%s',
    (_label, file, selector) => {
      const body = ruleBody(css(file), selector)
      expect(body, `${selector} in ${file} has no touch-action: none`).toMatch(/touch-action:\s*none\s*;/)
    },
  )
})

// ── Table 2 — scroll containers: every one resolves pan-x / pan-y / auto, NEVER none ──────────
// `04-milestones.md` §2 M3 done-when #2's named minimum, plus every other overflow:auto/auto-y/
// auto-x box this sweep found in the codebase (02 §3's policy table's last row: "any overflow:auto
// box"). The BottomBar/event-card-tray/combat-band rows are OTHER milestones' scroll containers
// (M7/M10/M9 — they own creating and declaring touch-action on those, per the boundary rule in
// `04-milestones.md` §2 M3's box) — pinned here read-only as the "union" this sweep is supposed to
// prove, not edited by this task.

const SCROLL_CONTAINERS: Array<{ file: string; selector: string; value: RegExp; note: string }> = [
  { file: 'hud/left/LeftRail.css', selector: '.hud-left-rail', value: /pan-y/, note: 'LeftRail — vertical' },
  { file: 'hud/common/Modal.css', selector: '.hud-modal__content', value: /auto/, note: 'generic modal content (shape varies by caller)' },
  { file: 'live/hud/LiveHud.css', selector: '.live-retreat__list', value: /pan-y/, note: 'retreat picker list' },
  { file: 'hud/event/OpponentPlayAreaPicker.css', selector: '.opponent-play-area-picker', value: /pan-y/, note: "opponents' play-area picker" },
  { file: 'console/ScreenView.css', selector: '.console-screen__body-scroll', value: /auto/, note: 'console screen view — scrolls both axes (own header says so)' },
  { file: 'console/ScreenView.css', selector: '.console-screen__status', value: /pan-x/, note: 'console screen status line' },
  { file: 'console/EventFeed.css', selector: '.console-events__scroll', value: /pan-y/, note: 'console log view' },
  { file: 'console/ConsolePanel.css', selector: '.console-tabpane', value: /auto/, note: 'console tab pane (Log/Actions content)' },
  { file: 'console/ConsolePanel.css', selector: '.console-panel__statusline', value: /pan-x/, note: 'console panel status line' },
  { file: 'console/DoMenu.css', selector: '.dm-wire', value: /pan-x/, note: 'console raw-wire dump' },
  // Other milestones' own scroll containers — read-only regression pins, see this file's header.
  { file: 'hud/bottom/BottomBar.css', selector: '.hud-bottom-bar', value: /pan-x/, note: 'BottomBar — M7-owned' },
  { file: 'hud/event/EventCardTray.css', selector: '.event-card-tray__stack', value: /pan-y/, note: 'event card tray — M10-owned' },
  { file: 'hud/combat/CombatStagingArea.css', selector: '.hud-combat-staging__tiles', value: /pan-x/, note: 'combat band 2 — M9-owned' },
  { file: 'hud/combat/CombatModulesStrip.css', selector: '.hud-combat-modules__row', value: /pan-x/, note: 'combat band 4 — M9-owned' },
]

describe('M3 sweep — every scroll container resolves pan-x / pan-y / auto, never none (hazard H2)', () => {
  it.each(SCROLL_CONTAINERS.map((s) => [`${s.note} (${s.file} ${s.selector})`, s.file, s.selector, s.value] as const))(
    '%s',
    (_label, file, selector, value) => {
      const body = ruleBody(css(file), selector)
      const decl = body.match(/touch-action:\s*([^;]+);/)
      expect(decl, `${selector} in ${file} has no touch-action declaration at all`).toBeTruthy()
      const declared = decl?.[1] ?? ''
      expect(declared, `${selector} in ${file} does not allow the expected scroll axis`).toMatch(value)
      expect(declared, `${selector} in ${file} is touch-action: none — hazard H2, it would stop scrolling`).not.toMatch(/^\s*none\s*$/)
    },
  )
})

// ── The intentional exception — CombatPanRail.css is touch-action: none on a scroll-SHAPED
// surface, correctly, because the APP pans it, not the browser (02 §3, 04 §2 M3's box). Pinned so
// nobody "fixes" it into pan-x by reading Table 2's shape without reading the caveat. ────────────

describe('M3 — CombatPanRail is the deliberate touch-action: none exception, not a regular scroll container', () => {
  it('CombatPanRail.css still declares touch-action: none on the thumb — the actual drag surface', () => {
    const body = ruleBody(css('hud/combat/CombatPanRail.css'), '.hud-combat-pan-rail__thumb')
    expect(body).toMatch(/touch-action:\s*none\s*;/)
  })
})

// ── user-select — hazard H11: drag sources carry it, the console's log/bug-report text does not ─

describe('M3 — user-select: none is scoped to drag sources only (02 §3, 04 §2 M3 done-when #3, hazard H11)', () => {
  const domDragSources = DRAG_SOURCES.filter((d) => !d.selector.includes('canvas'))

  it.each(domDragSources.map((d) => [`${d.note} (${d.file} ${d.selector})`, d.file, d.selector] as const))(
    '%s carries user-select: none',
    (_label, file, selector) => {
      const body = ruleBody(css(file), selector)
      expect(body, `${selector} in ${file} has no user-select: none`).toMatch(/user-select:\s*none\s*;/)
    },
  )

  it('index.css sets no user-select: none on html/body/#app-root (a global rule would break console copy/paste)', () => {
    const indexCss = stripComments(css('index.css'))
    const htmlBodyBlock = indexCss.match(/html,\s*body\s*\{([^}]*)\}/)?.[1] ?? ''
    const appRootBlock = indexCss.match(/#app-root\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(htmlBodyBlock).not.toMatch(/user-select/)
    expect(appRootBlock).not.toMatch(/user-select/)
  })

  it("no stylesheet the console panel loads sets user-select: none anywhere — the log/bug-report copy workflow (H11) stays intact", () => {
    const consoleFiles = [
      'console/EventFeed.css',
      'console/ScreenView.css',
      'console/ConsolePanel.css',
      'console/BugReportPanel.css',
      'console/DoMenu.css',
      'console/DebugPanel.css',
    ]
    for (const file of consoleFiles) {
      expect(stripComments(css(file)), `${file} sets user-select: none — hazard H11`).not.toMatch(
        /user-select:\s*none/,
      )
    }
  })
})
