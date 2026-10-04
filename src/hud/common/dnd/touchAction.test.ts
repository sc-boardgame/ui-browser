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
 *  2. every scroll-container selector resolves a `touch-action` that permits ONLY axes its own
 *     `overflow` actually scrolls — see the correction directly below.
 *
 * A future drag source or scroll container added to either list without its own declaration fails
 * here rather than failing silently on a phone — that drift alarm is the entire point, exactly as
 * `pointerSessionSweep.test.ts` argues for M2's eight systems.
 *
 * ── ⚠️ CORRECTION to Table 2's invariant (maintainer ruling, after the merged build was tested on
 * a real phone) ────────────────────────────────────────────────────────────────────────────────
 *
 * Table 2 used to assert only that a declaration EXISTS and is not `none`, on the premise recorded
 * in `02-platform-foundations.md` §3 and hazard H2: that `#app-root`'s `touch-action: none` "kills
 * scrolling in every descendant unless each scroll container re-declares its own". **That premise
 * is false and has been retracted.** Per CSS Touch Action / Pointer Events, "a direct manipulation
 * interaction for panning is supported if it conforms to the `touch-action` property of each
 * element between the hit tested element and *its nearest inclusive ancestor that is a scroll
 * container*" — the intersection STOPS at the scroller. A real scroll container re-enables its own
 * panning underneath an ancestor's `none`, and its descendants inherit the re-enabled value. Blink:
 * `style_adjuster.cc`'s `AdjustTouchActionForElement` ("Since panning is implemented by the
 * scroller it is re-enabled for scrolling elements"). WebKit: `StyleAdjuster.cpp`'s
 * `computeUsedTouchAction`, which resets the used value at any element with scrollable overflow and
 * quotes the same spec sentence. Nothing in this app was ever broken by the root declaration, and
 * the old assertion could not have caught anything: it passed on the code as shipped.
 *
 * What CAN really break, and is what Table 2 asserts now: Blink re-enables panning **per axis**
 * ("Only re-enable panning along axes the user can actually scroll: overflow: hidden is a scroll
 * container, but is not user scrollable"). So a container that names an axis its `overflow` does
 * NOT scroll — `touch-action: pan-x` on an `overflow-y: auto` list — intersects to nothing under
 * the root `none` and is genuinely dead under a finger. The invariant is therefore one-directional:
 *
 *     every axis a container's `touch-action` PERMITS must be an axis its `overflow` SCROLLS,
 *     or an axis it explicitly DELEGATES to an enclosing container that scrolls it.
 *
 * Not the converse. Permitting FEWER axes than you scroll is deliberate policy and stays legal —
 * `.hud-left-rail` declares `pan-y` while its unspecified `overflow-x` computes to `auto` (CSS
 * Overflow §3: a non-`visible` value on one axis computes `visible` on the other to `auto`), and
 * that is exactly the point of declaring it: no horizontal rubber-banding of a vertical list.
 *
 * ── The `delegates` clause, and why the invariant is not simply "permitted ⊆ own overflow" ──────
 *
 * The used value at a scroll container is `(own touch-action ∩ inherited) | (axes it scrolls)` —
 * the re-enable is a UNION with the intersection, not a replacement of it. So a nested scroller can
 * legitimately keep an axis it does not scroll itself, provided an ANCESTOR container already
 * permits that axis: the intersection carries it through, and the browser hands the pan to that
 * ancestor. Asserting `permitted ⊆ own overflow` outlawed exactly that, and the omission had teeth
 * — reported live on the Setup picker: *"the area where the Leadership cards are placed for preview
 * is not scrollable (e.g. when placing the thumb next to the leadership cards and then swipe down,
 * the scroll over the entire faction card doesn't happen)"*. `.faction-detail__deck` is a `pan-x`
 * row inside `.faction-detail`'s `pan-y` pane; a bare `pan-x` intersected the pane's `pan-y` away
 * and left a dead vertical axis over the whole card row.
 *
 * A row may therefore name `delegates: { axis, to }` for an axis it permits but does not scroll.
 * That is not a licence to hand-wave: the named target must itself be a row in this table, and must
 * really scroll that axis, so "delegated to an ancestor" cannot become "declared and forgotten".
 * What this file still cannot see is DOM ancestry — that the target really encloses the delegator —
 * so each delegation is paired with a render-level test that walks the real tree (for this one,
 * `FactionPicker.test.tsx`'s "the preview row hands its vertical pan to the detail pane").
 *
 * jsdom implements `touch-action` NOT AT ALL and has no layout, so this file still proves only what
 * the CSS TEXT says — that the two properties agree on paper. It cannot prove a finger scrolls
 * anything, and it cannot see whether a box has overflowing content to scroll in the first place.
 * Device verification (M12) remains the only instrument for that; hazard H12 stands.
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
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const DND_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/common/dnd
const SRC_ROOT = resolve(DND_DIR, '../../..') // .../ui-browser/src

function css(relPath: string): string {
  return readFileSync(resolve(SRC_ROOT, relPath), 'utf8')
}

/** Every `.css` file under `src/`, absolute paths. Used only by the "is this sweep really the
 *  union it claims to be" test — the tables above stay hand-maintained allowlists (the
 *  `commandsArea.ts` idiom this file's header cites), because a generated list would silently
 *  absorb a new container instead of making someone look at it. */
function walkCss(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkCss(full))
    else if (entry.name.endsWith('.css')) out.push(full)
  }
  return out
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
//
// ⚠ That last sentence is a rule about what this table may LEAVE OUT, and it is how system 3.4
// came to have no row at all until a live device report found it (see the staging-canvas row's own
// comment). When adding a canvas-hosted drag source, add the canvas — "covered by the canvas row"
// is only true if the canvas is actually in the table.
//
// ⚠ `.build-model-tile` (system 3.3 — the Inventory tiles) IS still in this table and still
// resolves `none`. Two MODIFIERS override it — `--card` (the Technology page's tile) and
// `--purchase` (the Buildings / Modules / Base page's) — and they are the deliberate exceptions to
// the rule, with their own block below. What is left resolving `none` is the Units page: `ModelTile`
// and `ImageTile`'s `'worker'`/`'transport'` kinds.

const DRAG_SOURCES: Array<{ file: string; selector: string; note: string }> = [
  { file: 'index.css', selector: '.map-viewport canvas', note: 'the map canvas — systems 2.1-2.4, 3.1' },
  { file: 'hud/combat/CombatViewport.css', selector: '.hud-combat > canvas', note: 'the combat canvas — system 3.8 (unit/card slots are R3F meshes inside it)' },
  // ⚠ [live device defect — "on android devices, the drag and drop FROM the staging area onto the
  // map does not work (drag and drop does not start)"] THIS ROW IS THE FIX. System 3.4's drag
  // source is a parked model inside `StagingCanvas.tsx`'s `<Canvas>` — a mesh, so by this table's
  // own rule above it is covered by "the canvas row", and that canvas had no row. The
  // `.build-model-tile` row below used to be annotated as covering 3.4 as well, which is what made
  // the omission invisible: that tile is system 3.3's source (Inventory tile -> Staging) and
  // nothing else. Measured before the fix in headless Chromium at 393x852 with real touch events:
  // the canvas resolved `touch-action: auto` and a finger drag went `pointerdown → pointermove ×2
  // → pointercancel`, i.e. Chrome took the gesture as a pan and the drag never started. A mouse is
  // not subject to `touch-action` at all, which is why it worked on every desktop it was built on.
  { file: 'hud/build/BuildOverlay.css', selector: '.staging-modal__drop canvas', note: 'the Staging canvas — system 3.4 (parked models are R3F meshes inside it)' },
  { file: 'hud/bottom/ResourceModal.css', selector: '.resource-modal__worker--source', note: 'system 3.2 — DOM snap drag' },
  { file: 'hud/build/BuildOverlay.css', selector: '.build-model-tile', note: 'system 3.3 — Inventory tile -> Staging (the `--card`/`--purchase` modifiers override this; see the exception block)' },
  // [Iteration 14, M2 — hazard H7, docs/agents/tasks/iteration14/06-milestones.md §5] The
  // `hud/bottom/BuildableUnits.css` / `.hud-buildable-units__tile--draggable` row that used to be
  // here is gone, not renamed: item 2 of the ask deletes the buildable-unit tile grid and its
  // per-tile drag outright (`live/buildDrop.ts`'s `handleBuildUnitDrop`, deleted alongside it) —
  // the surviving Inventory button is not a drag source, so system 3.5 has no replacement row.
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

// ── The documented exceptions to Table 1 — two Inventory pages, and no others ─────────────────
// [live device defect #1 — "in the inventory on the technology page, scrolling is very difficult: if
// the swipe starts on a card, drag and drop is automatically activated which prevents scrolling"]
// [live device defect #2 — "in the inventory the drag and drop vs scroll behavior is buggy on the
// build page with buildings modules and base ... sometimes drag and drop just isn't enabled and it
// always falls back to scroll"]
//
// Every OTHER row in Table 1 is a drag source that sits in nothing scrollable, so forbidding the
// browser's own panning on it costs nothing. The Inventory's tiles are the ones that do not fit:
// they sit inside `.build-modal__page-scroll`, so on those pages `touch-action: none` decides
// "drag or scroll?" by WHICH PIXEL the finger lands on — the tile box drags on contact, the in-play
// line above it, the cost line below it, the section headings and the empty grid tracks beside it
// all scroll — and nothing distinguishes them until the finger has already moved.
//
// ⚠ **Scope is itself the assertion here, and it is now two pages rather than one.** The relaxation
// is per MODIFIER (`--card`, `--purchase`), never on the base `.build-model-tile` class, and each
// modifier's tile is exactly the one wired to `useHoldToDragPress`. Three things must move together
// for each — the relaxed selector, the plain `.build-model-tile` still resolving `none` (Table 1
// above), and which tiles press through the hook. Generalising any one of them without the others
// is a bug in one direction or the other: the CSS alone would let the browser scroll out from under
// a live drag, and the hook alone would still be forbidden to scroll. The Units page (`ModelTile`,
// and `ImageTile`'s `'worker'`/`'transport'` kinds) is deliberately on neither and keeps the
// contact drag; that page has never been reported.
describe('two Inventory tiles are the Table-1 exceptions — a swipe scrolls, a hold-then-move drags', () => {
  const RELAXED = [
    { modifier: '.build-model-tile--card', page: 'Technology', tile: 'hud/build/TechnologyTile.tsx' },
    { modifier: '.build-model-tile--purchase', page: 'Buildings / Modules / Base', tile: 'hud/build/ImageTile.tsx' },
  ] as const

  it.each(RELAXED.map((r) => [r.page, r.modifier] as const))(
    'the %s tile permits the browser to pan, on both axes the grid scrolls',
    (_page, modifier) => {
      const body = ruleBody(css('hud/build/BuildOverlay.css'), `.build-model-tile${modifier}`)
      const declared = body.match(/touch-action:\s*([^;]+);/)?.[1]?.trim()
      expect(declared, `${modifier} has no touch-action declaration at all`).toBeTruthy()
      expect(declared, 'back to `none` — that page would be unscrollable by finger again').not.toBe('none')
      expect([...permittedAxes(declared ?? '')].sort()).toEqual(['x', 'y'])
    },
  )

  it.each(RELAXED.map((r) => [r.page, r.modifier] as const))(
    '…the %s rule is written as two classes, so it beats the base rule by specificity and not by source order',
    (_page, modifier) => {
      // `.build-model-tile` and its modifiers have equal specificity as single-class selectors, so a
      // one-class override would win only for as long as nobody moved the rule.
      const escaped = modifier.replace(/[.-]/g, (ch) => (ch === '.' ? '\\.' : '-'))
      expect(css('hud/build/BuildOverlay.css')).toMatch(
        new RegExp(`\\.build-model-tile${escaped}\\s*\\{[^}]*touch-action:\\s*auto`),
      )
    },
  )

  const source = (rel: string) =>
    css(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')

  it.each(RELAXED.map((r) => [r.page, r.tile] as const))(
    'the %s tile is the component that renders it, and it defers a touch drag to useHoldToDragPress',
    (_page, tile) => {
      expect(source(tile)).toContain('useHoldToDragPress(')
    },
  )

  it('ImageTile relaxes and holds for the three purchase kinds ONLY — worker/transport are the Units page', () => {
    // The class and the hook are wired to the same decision inside `ImageTile`, so the file is where
    // the pairing is asserted. A fourth kind added to that set without the CSS (or vice versa)
    // re-opens the defect in one direction with every other assertion in this file still green.
    const tile = source('hud/build/ImageTile.tsx')
    expect(tile).toContain("'building', 'module', 'base'")
    expect(tile).toContain('build-model-tile--purchase')
    for (const kind of ["'worker'", "'transport'"]) {
      expect(tile, `${kind} joined the hold-to-drag set — the Units page was never reported`).not.toContain(
        `${kind}, `,
      )
    }
  })

  it('ModelTile still starts its drag on contact and still resolves touch-action: none', () => {
    // The Units page's 3D tiles: the one Inventory surface on neither exception. Only safe while
    // `.build-model-tile` (Table 1) keeps `none` for it.
    expect(
      source('hud/build/ModelTile.tsx'),
      'ModelTile now holds to drag, but its tile still resolves touch-action: none — one half of the fix',
    ).not.toContain('useHoldToDragPress')
  })
})

// ── Table 2 — scroll containers: touch-action permits only axes the overflow really scrolls ───
// `04-milestones.md` §2 M3 done-when #2's named minimum, plus every other overflow:auto/auto-y/
// auto-x box this sweep found in the codebase (02 §3's policy table's last row: "any overflow:auto
// box"). The BottomBar/event-card-tray/combat-band rows are OTHER milestones' scroll containers
// (M7/M10/M9 — they own creating and declaring touch-action on those, per the boundary rule in
// `04-milestones.md` §2 M3's box) — pinned here read-only as the "union" this sweep is supposed to
// prove, not edited by this task.
//
// Four rows were added when the invariant was corrected (see this file's header): the two Build
// overlay scroll containers M8 created, which this sweep had simply MISSED — its own claim is to be
// the union of every `overflow:auto` box, and a `grep -rn "overflow[-xy]*: *\(auto\|scroll\)"
// --include=*.css src/` finds exactly the eighteen below — and the two console-chrome containers
// added by the live-device fix (`.console-connect`, `.console-tabbar`, which used to clip their
// content against `.console-panel`'s `overflow: hidden` with no way to reach it).

interface ScrollContainerRow {
  file: string
  selector: string
  value: RegExp
  note: string
  /** An axis this container PERMITS but does not scroll itself, handed to an enclosing container
   *  that does (see this file's header). `to` names that container's selector, which must be a row
   *  in this same table. */
  delegates?: { axis: Axis; to: string }
}

const SCROLL_CONTAINERS: ScrollContainerRow[] = [
  { file: 'hud/left/LeftRail.css', selector: '.hud-left-rail', value: /pan-y/, note: 'LeftRail — vertical' },
  { file: 'hud/common/Modal.css', selector: '.hud-modal__content', value: /auto/, note: 'generic modal content (shape varies by caller)' },
  { file: 'live/hud/LiveHud.css', selector: '.live-retreat__list', value: /pan-y/, note: 'retreat picker list' },
  { file: 'live/hud/EventCardOptionsRow.css', selector: '.event-card-form__chips', value: /pan-y/, note: 'event-card form chips (Surprise Assault / Inspiring Leadership)' },
  { file: 'hud/event/OpponentPlayAreaPicker.css', selector: '.opponent-play-area-picker', value: /pan-y/, note: "opponents' play-area picker" },
  { file: 'hud/research/ResearchCardPicker.css', selector: '.research-card-picker', value: /pan-y/, note: 'special Research card picker' },
  { file: 'console/ScreenView.css', selector: '.console-screen__body-scroll', value: /auto/, note: 'console screen view — scrolls both axes (own header says so)' },
  { file: 'console/ScreenView.css', selector: '.console-screen__status', value: /pan-x/, note: 'console screen status line' },
  { file: 'console/EventFeed.css', selector: '.console-events__scroll', value: /pan-y/, note: 'console log view' },
  { file: 'console/ConsolePanel.css', selector: '.console-tabpane', value: /auto/, note: 'console tab pane (Log/Actions content)' },
  { file: 'console/ConsolePanel.css', selector: '.console-panel__statusline', value: /pan-x/, note: 'console panel status line' },
  { file: 'console/DoMenu.css', selector: '.dm-wire', value: /pan-x/, note: 'console raw-wire dump' },
  // Added by the live-device fix: the panel's two pieces of NON-scrolling chrome, which overflowed
  // `.console-panel` (`overflow: hidden`) and were hard-clipped — the maintainer's "not fully
  // displayed" with nothing to scroll. Both scroll one axis now, and say so.
  { file: 'console/ConnectBar.css', selector: '.console-connect', value: /pan-x/, note: 'console connect/seat bar — wider than the panel on a phone' },
  { file: 'console/ConsolePanel.css', selector: '.console-tabbar', value: /pan-x/, note: 'console Log/Actions/Overview tab bar — ~208px of min-content' },
  // Maintainer, live device: the Overview tab's OWN screen tabs ("status", "board", "planet", …)
  // used to `flex-wrap: wrap` and stacked into three or four rows on a phone. Now one nowrap row
  // that scrolls — which without this `touch-action` would be unscrollable by finger, since
  // `#app-root { touch-action: none }` suppresses panning in every descendant that does not opt in.
  { file: 'console/ScreenView.css', selector: '.console-tabs', value: /pan-x/, note: 'console Overview screen tabs — 7 tabs, ~300px of min-content' },
  // Other milestones' own scroll containers — read-only regression pins, see this file's header.
  // [Iteration 14, M1 — hazard H7, docs/agents/tasks/iteration14/06-milestones.md §5] The
  // `hud/bottom/BottomBar.css` / `.hud-bottom-bar` row that used to be here is GONE, not simply
  // renamed: `BottomBar.css` → `BottomHud.css` (M1) drops the bar's own `overflow-x: auto` +
  // `touch-action: pan-x` entirely — the new `.hud-bottom-hud` container has no scroll of its own
  // (docs/agents/tasks/iteration14/02-architecture.md §1.1). The behaviour is not lost, only
  // RELOCATED — this is that relocation (M7, docs/agents/tasks/iteration14/04-cards-piles-hand.md
  // §5.3, 02-architecture.md §3.4): `.hud-event-cards` is the centre cluster's own horizontal
  // scroll container, the only cluster member that can grow without bound (the hand and piles have
  // bounded card counts; in-play cards do not).
  // [In-play card panels] The bottom centre strip above is gone; its cards (and every other in-play
  // card) live in the in-play panels, which scroll on both axes when they run out of room.
  { file: 'hud/inplay/InPlay.css', selector: '.inplay-panel', value: /pan-x pan-y/, note: 'in-play panels — both axes' },
  { file: 'hud/event/EventCardTray.css', selector: '.event-card-tray__stack', value: /pan-y/, note: 'event card tray — M10-owned' },
  { file: 'hud/combat/CombatStagingArea.css', selector: '.hud-combat-staging__tiles', value: /pan-x/, note: 'combat band 2 — M9-owned' },
  { file: 'hud/combat/CombatModulesStrip.css', selector: '.hud-combat-modules__row', value: /pan-x/, note: 'combat band 4 — M9-owned' },
  // [start-of-battle abilities task] The step-2 ability tiles' stack. A NEW scroll container, so it
  // owns its own `touch-action` from the start (the M3 onus applies to pre-existing elements only):
  // a wrapped offer list on a phone can outgrow the free strip between the header and hands bands,
  // and a vertical finger-drag inside it must scroll it rather than fall through to the scene.
  // Vertical only — the row wraps rather than scrolling sideways, exactly like
  // `.event-card-tray__stack`, whose shape and reasoning this copies.
  { file: 'hud/combat/CombatStartOfBattleAbilities.css', selector: '.hud-combat-sob__stack', value: /pan-y/, note: 'combat step-2 ability tiles — vertical' },
  { file: 'hud/combat/CombatCommands.css', selector: '.hud-combat-commands__decisions', value: /pan-y/, note: 'combat decision panel — vertical' },
  { file: 'live/hud/CommandsArea.css', selector: '.live-commands__tier--decisions', value: /pan-y/, note: 'Commands-area decision panel — vertical' },
  // Added when the invariant was corrected: M8's two Build overlay scroll containers, missing from
  // this sweep's "union" since M8 landed.
  // The Inventory's unit grid and Units-page roster were BOTH scroll containers here. They are not
  // any more (maintainer: "only make the entire Build page scrollable") — the panel is, and they
  // grow to their natural height inside it. One row replaces two, and `BuildOverlay.overflow.test.ts`
  // pins that the M8 "scroll on the axis that overflows, never clip" guarantee moved rather than
  // being dropped.
  { file: 'hud/build/BuildOverlay.css', selector: '.build-modal__page-scroll', value: /pan-x pan-y/, note: 'the Inventory\'s page region — one scroll container, with the titles/arrows/Next-step chrome outside it' },
  // Added by the Build-overlay live-device fix ("requested & available resources take too much
  // space"): the Staging panel's Requested/Available readout can now shrink to the panel, so the
  // two `Minerals N` / `Gas N` items inside each area scroll horizontally instead of spilling out
  // of the panel. Registered here because this sweep's whole purpose is that a NEW scroll container
  // cannot appear without a touch-action decision — it caught this one on its first run.
  { file: 'hud/build/BuildOverlay.css', selector: '.staging-modal__resource-values', value: /pan-x/, note: 'Staging Requested/Available readout — horizontal only' },
  { file: 'hud/setup/FactionPicker.css', selector: '.faction-roster', value: /pan-y/, note: 'Setup picker — the faction roster column (a horizontal pan-x strip in its phone rule)' },
  { file: 'hud/setup/FactionPicker.css', selector: '.faction-detail', value: /pan-y/, note: 'Setup picker — the faction detail pane, vertical' },
  // [live device defect — "the area where the Leadership cards are placed for preview is not
  // scrollable … swipe down [and] the scroll over the entire faction card doesn't happen"] The row
  // scrolls `x` itself and DELEGATES `y` to the pane it sits in; see the header's `delegates` note.
  { file: 'hud/setup/FactionPicker.css', selector: '.faction-detail__deck', value: /pan-x pan-y/, note: 'Setup picker — the Stage I preview card row: scrolls x, hands y to the detail pane', delegates: { axis: 'y', to: '.faction-detail' } },
  { file: 'hud/setup/FactionPicker.css', selector: '.leadership-select__cards', value: /pan-x pan-y/, note: 'Setup picker — the Stage I choice row: three faces side by side, scrolls both ways on a phone' },
]

type Axis = 'x' | 'y'

/** The axes an element's own `overflow` declarations make USER-scrollable. `hidden` is a scroll
 *  container but is not user-scrollable, and Blink says so in as many words where it re-enables
 *  panning, so it does not count here. Longhands and the one-or-two-value shorthand are both read,
 *  last declaration wins, exactly as the cascade would resolve them within one rule.
 *
 *  Deliberately does NOT model CSS Overflow §3's "a non-`visible` value on one axis computes
 *  `visible` on the other to `auto`" — that rule can only ADD a scrollable axis, and the assertion
 *  below is one-directional (permitted ⊆ scrollable), so ignoring it keeps this strict rather than
 *  lenient. A container relying on that computation to justify an axis it never declared would be
 *  flagged, which is the outcome we want: declare the axis you mean. */
function scrollableAxes(body: string): Set<Axis> {
  const state: Record<Axis, string> = { x: 'visible', y: 'visible' }
  for (const m of body.matchAll(/overflow(-x|-y)?:\s*([^;]+);/g)) {
    const values = m[2].trim().split(/\s+/)
    if (m[1] === '-x') state.x = values[0]
    else if (m[1] === '-y') state.y = values[0]
    else {
      state.x = values[0]
      state.y = values[1] ?? values[0]
    }
  }
  const scrolls = (v: string) => v === 'auto' || v === 'scroll' || v === 'overlay'
  const out = new Set<Axis>()
  if (scrolls(state.x)) out.add('x')
  if (scrolls(state.y)) out.add('y')
  return out
}

/** The axes a `touch-action` value permits the BROWSER to pan. `auto`/`manipulation` permit both. */
function permittedAxes(touchAction: string): Set<Axis> {
  const tokens = touchAction.trim().split(/\s+/)
  const out = new Set<Axis>()
  for (const t of tokens) {
    if (t === 'auto' || t === 'manipulation') {
      out.add('x')
      out.add('y')
    } else if (t === 'pan-x' || t === 'pan-left' || t === 'pan-right') out.add('x')
    else if (t === 'pan-y' || t === 'pan-up' || t === 'pan-down') out.add('y')
  }
  return out
}

describe('M3 sweep — every scroll container permits only axes its own overflow scrolls (02 §3, corrected)', () => {
  it.each(SCROLL_CONTAINERS.map((s) => [`${s.note} (${s.file} ${s.selector})`, s] as const))(
    '%s',
    (_label, row) => {
      const { file, selector, value } = row
      const body = ruleBody(css(file), selector)
      const decl = body.match(/touch-action:\s*([^;]+);/)
      expect(decl, `${selector} in ${file} has no touch-action declaration at all`).toBeTruthy()
      const declared = decl?.[1] ?? ''
      expect(declared, `${selector} in ${file} does not allow the expected scroll axis`).toMatch(value)
      expect(declared, `${selector} in ${file} is touch-action: none — it would stop scrolling outright`).not.toMatch(/^\s*none\s*$/)

      // The invariant that actually matters (see this file's header): every axis the declaration
      // permits must be an axis this element really scrolls. The reverse is legal on purpose.
      const scrolls = scrollableAxes(body)
      const permits = permittedAxes(declared)
      expect(permits.size, `${selector} in ${file} permits no pan axis at all`).toBeGreaterThan(0)
      expect(scrolls.size, `${selector} in ${file} is listed as a scroll container but declares no scrollable overflow`).toBeGreaterThan(0)
      for (const axis of permits) {
        if (scrolls.has(axis)) continue
        // The one legal way out (see the header): the axis is handed to an enclosing container that
        // really scrolls it, and that container is itself pinned by this table.
        const delegated = row.delegates?.axis === axis ? row.delegates : undefined
        expect(
          delegated !== undefined,
          `${selector} in ${file} permits pan-${axis} but its overflow-${axis} does not scroll, ` +
            `and it names no \`delegates\` target — under #app-root's touch-action: none that axis ` +
            `intersects to nothing and is dead under a finger (Blink re-enables panning only along ` +
            `axes the user can actually scroll)`,
        ).toBe(true)
        const target = SCROLL_CONTAINERS.find((s) => s.selector === delegated?.to)
        expect(
          target,
          `${selector} delegates pan-${axis} to "${delegated?.to}", which is not a row in this table`,
        ).toBeTruthy()
        expect(
          scrollableAxes(ruleBody(css(target!.file), target!.selector)).has(axis),
          `${selector} delegates pan-${axis} to ${target!.selector}, which does not scroll ${axis} either`,
        ).toBe(true)
      }
    },
  )

  it('the sweep is the union it claims to be — every overflow:auto/scroll rule in src/**.css is listed', () => {
    // The header's own claim, mechanised: the old table silently missed M8's two Build containers
    // for a whole iteration. Counts rules, not selectors: a rule declaring both axes counts once.
    const listed = new Set(SCROLL_CONTAINERS.map((s) => s.selector))
    const missing: string[] = []
    for (const rel of walkCss(SRC_ROOT)) {
      const text = stripComments(readFileSync(rel, 'utf8'))
      for (const m of text.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        const selectorText = m[1].trim()
        const bodyText = m[2]
        if (scrollableAxes(bodyText).size === 0) continue
        const primary = selectorText.split(/[\s,>]+/).filter((t) => t.startsWith('.') || t.startsWith('#'))
        if (!primary.some((sel) => listed.has(sel))) missing.push(`${rel}  ${selectorText}`)
      }
    }
    expect(missing, `scroll containers not covered by SCROLL_CONTAINERS:\n${missing.join('\n')}`).toEqual([])
  })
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

  it('#app-root DOES block selection app-wide now — and the console is the one carve-out', () => {
    // > **CORRECTION — M3's rule is overturned, on the maintainer's explicit instruction:**
    // > *"Actually can we disable the long press copy paste EVERYWHERE on the page except in the
    // > console?"* This row used to assert the exact opposite (`#app-root` must NOT carry
    // > `user-select`), on the reasoning that a global block would delete the console's copy
    // > workflow. That reasoning was right; the conclusion changed because the instruction names
    // > the exception, which M3 never considered. The workflow is protected by the carve-out
    // > below instead of by the absence of the rule — a stronger guarantee, since it is now
    // > asserted positively rather than inferred from nothing being set.
    const appRootBlock = stripComments(css('index.css')).match(/#app-root\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(appRootBlock).toMatch(/user-select:\s*none/)
    expect(appRootBlock).toMatch(/-webkit-touch-callout:\s*none/)
  })

  it('html/body still carry no selection rule — the block is the APP\'s, not the document\'s', () => {
    // Kept from the original row. The distinction is not pedantry: anything outside `#app-root`
    // (a future error boundary, a dev overlay, a `<noscript>` message) should behave like an
    // ordinary web page, and scoping the block to the app is what leaves that true.
    const htmlBodyBlock = stripComments(css('index.css')).match(/html,\s*body\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(htmlBodyBlock).not.toMatch(/user-select/)
  })

  // ── the iOS long-press selection (maintainer, live device) ───────────────────────────────────
  //
  // *"It always brings up this blue 'marking' field and copy paste options"*, then: *"disable the
  // long press copy paste EVERYWHERE on the page except in the console."*
  //
  // ⚠ The CALLOUT was already suppressed — `#app-root` has carried `-webkit-touch-callout: none`
  // since M1. The blue field is iOS's long-press TEXT SELECTION, which that property does not
  // govern at all; only `user-select` does. Pinned as a pair so the two are not conflated again:
  // one property per behaviour, both required, neither implying the other.
  it('the console panel re-enables selection — the one carve-out, asserted positively', () => {
    const body = ruleBody(css('console/ConsolePanel.css'), '.console-panel')
    expect(body).toMatch(/user-select:\s*text/)
    expect(body).toMatch(/-webkit-touch-callout:\s*default/)
  })

  it('re-enabling uses `text`, never `auto` — `auto` under a `none` ancestor computes to `none`', () => {
    // The failure this catches is silent and browser-specific: `auto` is inherited-through rather
    // than reset in WebKit, so the obvious spelling would be a no-op on exactly the device the
    // report came from, and would look correct everywhere a developer is likely to check.
    const body = ruleBody(css('console/ConsolePanel.css'), '.console-panel')
    expect(body).not.toMatch(/user-select:\s*auto/)
  })

  it('NOTHING outside the console re-enables selection — the block means what it says', () => {
    const offenders: string[] = []
    for (const file of walkCss(SRC_ROOT)) {
      if (file.endsWith('ConsolePanel.css')) continue
      const text = stripComments(readFileSync(file, 'utf8'))
      if (/user-select:\s*(text|all|auto)/.test(text) || /-webkit-touch-callout:\s*default/.test(text)) {
        offenders.push(file.slice(SRC_ROOT.length + 1))
      }
    }
    expect(offenders, 'a stylesheet outside the console re-enables long-press selection').toEqual([])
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

// ── the ANDROID half of the same long press ──────────────────────────────────────────────────────
//
// The block above is complete for WebKit and silently incomplete for Blink. `-webkit-touch-callout`
// is a WebKit-only property: Blink never implemented it and drops the declaration as unknown, so on
// Android the long-press menu was still Chrome's own — and it is raised by the `contextmenu` EVENT,
// which no stylesheet can reach. That half therefore lives in JS
// (`platform/contextMenuPolicy.ts` + `hud/ContextMenuSuppressor.tsx`, tested beside each), and what
// this file can still pin is the pair of CSS declarations that DO carry weight on both engines, and
// the fact that the callout property is not mistaken for covering Android.
//
// See `docs/design/ui-design/17-platform-input.md` for the per-engine table these two rows encode.

describe('Android long press — the CSS half, and the line where CSS stops', () => {
  it('#app-root still carries both WebKit properties — neither is retired by the JS half', () => {
    const appRootBlock = stripComments(css('index.css')).match(/#app-root\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(appRootBlock).toMatch(/-webkit-touch-callout:\s*none/)
    expect(appRootBlock).toMatch(/-webkit-tap-highlight-color:\s*transparent/)
  })

  it('images inside the app are undraggable — the long-press image drag is a SEPARATE built-in', () => {
    // Suppressing the menu does not stop Blink starting a platform drag of an `<img>` on a long
    // press, nor a desktop engine starting the native HTML5 image drag on a mouse drag — either of
    // which steals the pointer stream from `useDomDrag`'s own session mid-gesture.
    const body = ruleBody(css('index.css'), '#app-root img')
    expect(body).toMatch(/-webkit-user-drag:\s*none/)
  })

  it('html/body carry no drag rule either — the ban is the APP\'s, not the document\'s', () => {
    const htmlBodyBlock = stripComments(css('index.css')).match(/html,\s*body\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(htmlBodyBlock).not.toMatch(/user-drag/)
  })

  it('no stylesheet anywhere tries to disable the Android menu in CSS', () => {
    // The failure this catches is silent by construction: a `-webkit-touch-callout: none` added to
    // a new surface reads as "long press is handled here" and does nothing at all on Android, so a
    // future reader could reasonably conclude the event handler is redundant and delete it. Only
    // `#app-root` (iOS) and `SetupRotateButtons.css` (its own pre-existing declaration) may say it.
    const allowed = new Set(['index.css', 'hud/setup/SetupRotateButtons.css'])
    const offenders: string[] = []
    for (const file of walkCss(SRC_ROOT)) {
      const rel = file.slice(SRC_ROOT.length + 1)
      if (allowed.has(rel)) continue
      if (/-webkit-touch-callout:\s*none/.test(stripComments(readFileSync(file, 'utf8')))) {
        offenders.push(rel)
      }
    }
    expect(offenders, 'a stylesheet outside the two allowed files declares -webkit-touch-callout: none').toEqual([])
  })
})
