/**
 * `#app-root` sets `touch-action: none`, so every element a finger should scroll has to allow it
 * again, and every element a finger drags must not. jsdom applies no stylesheet, so this reads the
 * CSS itself.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cssRule } from '../cssTestkit'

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

function ruleBody(fileText: string, selector: string): string {
  return cssRule(stripComments(fileText), selector)
}

// ── Table 1 — drag sources: every one resolves touch-action: none ──
// Systems whose source is an R3F mesh INSIDE a <Canvas> (3.1's map tokens, 3.8's combat
// unit/card slots) have no separate DOM element of their own — they are covered by the canvas
// row, not listed a second time here.
//
// When adding a canvas-hosted drag source, add the canvas — "covered by the canvas row" is only
// true if the canvas is actually in the table.

const DRAG_SOURCES: Array<{ file: string; selector: string; note: string }> = [
  {
    file: 'index.css',
    selector: '.map-viewport canvas',
    note: 'the map canvas — systems 2.1-2.4, 3.1',
  },
  {
    file: 'hud/combat/CombatViewport.css',
    selector: '.hud-combat > canvas',
    note: 'the combat canvas — system 3.8 (unit/card slots are R3F meshes inside it)',
  },
  // THIS ROW IS THE FIX. System 3.4's drag source is a parked model inside `StagingCanvas.tsx`'s
  // `<Canvas>` — a mesh, so by this table's own rule above it is covered by "the canvas row",
  // and that canvas had no row.
  {
    file: 'hud/build/BuildOverlay.css',
    selector: '.staging-modal__drop canvas',
    note: 'the Staging canvas — system 3.4 (parked models are R3F meshes inside it)',
  },
  {
    file: 'hud/bottom/ResourceModal.css',
    selector: '.resource-modal__worker--source',
    note: 'system 3.2 — DOM snap drag',
  },
  {
    file: 'hud/build/BuildOverlay.css',
    selector: '.build-model-tile',
    note: 'system 3.3 — Inventory tile -> Staging (the `--card`/`--purchase` modifiers override this; see the exception block)',
  },
  {
    file: 'hud/setup/SetupStaging.css',
    selector: '.setup-staging__tile',
    note: 'system 3.6 — Setup staging drag',
  },
  {
    file: 'hud/event/EventCardStaging.css',
    selector: '.event-card-staging__tile',
    note: 'system 3.7 — Event-card granted-unit drag',
  },
  {
    file: 'hud/common/staging/StagingTile.css',
    selector: '.hud-staging-tile',
    note: 'system 3.8 — combat staging tiles (shared base class)',
  },
  {
    file: 'hud/combat/CombatHands.css',
    selector: '.hud-combat-hands__card',
    note: 'system 3.8 — combat hand cards (the one DOM, non-R3F, combat drag source)',
  },
]

describe('M3 sweep — every drag source resolves touch-action: none (02 §3, 04 §2 M3 done-when #1)', () => {
  it.each(
    DRAG_SOURCES.map((d) => [`${d.note} (${d.file} ${d.selector})`, d.file, d.selector] as const),
  )('%s', (_label, file, selector) => {
    const body = ruleBody(css(file), selector)
    expect(body, `${selector} in ${file} has no touch-action: none`).toMatch(
      /touch-action:\s*none\s*;/,
    )
  })
})

// ── The documented exceptions to Table 1 — two Inventory pages, and no others ──
// Every OTHER row in Table 1 is a drag source that sits in nothing scrollable, so forbidding the
// browser's own panning on it costs nothing.
//
// ⚠ **Scope is itself the assertion here, and it is now two pages rather than one.**
describe('two Inventory tiles are the Table-1 exceptions — a swipe scrolls, a hold-then-move drags', () => {
  const RELAXED = [
    {
      modifier: '.build-model-tile--card',
      page: 'Technology',
      tile: 'hud/build/TechnologyTile.tsx',
    },
    {
      modifier: '.build-model-tile--purchase',
      page: 'Buildings / Modules / Base',
      tile: 'hud/build/ImageTile.tsx',
    },
  ] as const

  it.each(RELAXED.map((r) => [r.page, r.modifier] as const))(
    'the %s tile permits the browser to pan, on both axes the grid scrolls',
    (_page, modifier) => {
      const body = ruleBody(css('hud/build/BuildOverlay.css'), `.build-model-tile${modifier}`)
      const declared = body.match(/touch-action:\s*([^;]+);/)?.[1]?.trim()
      expect(declared, `${modifier} has no touch-action declaration at all`).toBeTruthy()
      expect(declared, 'back to `none` — that page would be unscrollable by finger again').not.toBe(
        'none',
      )
      expect([...permittedAxes(declared ?? '')].sort()).toEqual(['x', 'y'])
    },
  )

  const source = (rel: string) =>
    css(rel)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/[^\n]*/g, '$1')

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
    const tile = source('hud/build/ImageTile.tsx').replace(/\s+/g, ' ')
    expect(tile).toContain("'building', 'module', 'base'")
    expect(tile).toContain('build-model-tile--purchase')
    for (const kind of ["'worker'", "'transport'"]) {
      expect(
        tile,
        `${kind} joined the hold-to-drag set — the Units page was never reported`,
      ).not.toContain(`${kind}, `)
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

describe("the battle's staging tiles allow a sideways swipe once their row is too long", () => {
  const SELECTOR = '.hud-combat-staging__tiles--scrolls .hud-combat-staging__tile'

  it('the tile allows exactly the axis its row scrolls', () => {
    const body = ruleBody(css('hud/combat/CombatStagingArea.css'), SELECTOR)
    const declared = body.match(/touch-action:\s*([^;]+);/)?.[1] ?? ''
    expect([...permittedAxes(declared)]).toEqual(['x'])
  })

  it('the component sets that class, and defers the drag', () => {
    const source = css('hud/combat/CombatStagingArea.tsx')
    expect(source).toContain('hud-combat-staging__tiles--scrolls')
    expect(source).toContain('useHoldToDragPress(')
  })
})

// ── Table 2 — scroll containers: touch-action permits only axes the overflow really scrolls ──

interface ScrollContainerRow {
  file: string
  selector: string
  value: RegExp
  note: string
  /**
   * An axis this container PERMITS but does not scroll itself, handed to an enclosing container
   * that does. `to` names that container's selector, which must be a row in this same table.
   */
  delegates?: { axis: Axis; to: string }
}

const SCROLL_CONTAINERS: ScrollContainerRow[] = [
  {
    file: 'hud/combat/CombatEffects.css',
    selector: '.combat-effects__list',
    value: /pan-y/,
    note: 'the list of battle effects',
  },
  {
    file: 'hud/left/LeftRail.css',
    selector: '.hud-left-rail',
    value: /pan-y/,
    note: 'LeftRail — vertical',
  },
  {
    file: 'hud/top/TopBar.css',
    selector: '.hud-topbar__menu-popover',
    value: /pan-y/,
    note: 'the menu',
  },
  {
    file: 'hud/chat/ChatWindow.css',
    selector: '.chat-window__messages',
    value: /pan-y/,
    note: 'the chat',
  },
  {
    file: 'hud/common/Modal.css',
    selector: '.hud-modal__content',
    value: /auto/,
    note: 'generic modal content (shape varies by caller)',
  },
  {
    file: 'live/hud/LiveHud.css',
    selector: '.live-chooser',
    value: /pan-y/,
    note: 'order and unit menu',
  },
  {
    file: 'hud/event/OpponentPlayAreaPicker.css',
    selector: '.opponent-play-area-picker',
    value: /pan-y/,
    note: "opponents' play-area picker",
  },
  {
    file: 'hud/research/ResearchCardPicker.css',
    selector: '.research-card-picker',
    value: /pan-y/,
    note: 'special Research card picker',
  },
  {
    file: 'hud/piles/piles.css',
    selector: '.discard-viewer__players',
    value: /pan-x/,
    note: 'discard pile viewer: the players',
  },
  {
    file: 'hud/piles/piles.css',
    selector: '.discard-viewer__cards',
    value: /pan-y/,
    note: 'discard pile viewer: the cards',
  },
  {
    file: 'console/ScreenView.css',
    selector: '.console-screen__body-scroll',
    value: /auto/,
    note: 'console screen view — scrolls both axes (own header says so)',
  },
  {
    file: 'console/ScreenView.css',
    selector: '.console-screen__status',
    value: /pan-x/,
    note: 'console screen status line',
  },
  {
    file: 'console/EventFeed.css',
    selector: '.console-events__scroll',
    value: /pan-y/,
    note: 'console log view',
  },
  {
    file: 'console/ConsolePanel.css',
    selector: '.console-tabpane',
    value: /auto/,
    note: 'console tab pane (Log/Actions content)',
  },
  {
    file: 'console/ConsolePanel.css',
    selector: '.console-panel__statusline',
    value: /pan-x/,
    note: 'console panel status line',
  },
  {
    file: 'console/DoMenu.css',
    selector: '.dm-wire',
    value: /pan-x/,
    note: 'console raw-wire dump',
  },
  // Both scroll one axis now, and say so.
  {
    file: 'console/ConnectBar.css',
    selector: '.console-connect',
    value: /pan-x/,
    note: 'console connect/seat bar — wider than the panel on a phone',
  },
  {
    file: 'console/ConnectBar.css',
    selector: '.console-connect__notices',
    value: /pan-y/,
    note: 'console messages',
  },
  {
    file: 'console/ConsolePanel.css',
    selector: '.console-tabbar',
    value: /pan-x/,
    note: 'console Log/Actions/Overview tab bar — ~208px of min-content',
  },
  // Now one nowrap row that scrolls — which without this `touch-action` would be unscrollable by
  // finger, since `#app-root { touch-action: none }` suppresses panning in every descendant that
  // does not opt in.
  {
    file: 'console/ScreenView.css',
    selector: '.console-tabs',
    value: /pan-x/,
    note: 'console Overview screen tabs — 7 tabs, ~300px of min-content',
  },
  // The behaviour is not lost, only RELOCATED — this is that relocation: `.hud-event-cards` is
  // the centre cluster's own horizontal scroll container, the only cluster member that can grow
  // without bound (the hand and piles have bounded card counts; in-play cards do not).
  {
    file: 'hud/inplay/InPlay.css',
    selector: '.inplay-panel',
    value: /pan-x pan-y/,
    note: 'in-play panels — both axes',
  },
  {
    file: 'hud/event/EventCardTray.css',
    selector: '.event-card-tray__stack',
    value: /pan-y/,
    note: 'event card tray — M10-owned',
  },
  {
    file: 'hud/combat/CombatStagingArea.css',
    selector: '.hud-combat-staging__tiles',
    value: /pan-x/,
    note: 'combat band 2 — M9-owned',
  },
  {
    file: 'hud/combat/CombatBoard.css',
    selector: '.combat-board',
    value: /pan-x/,
    note: 'battle: the attack and health board',
  },
  {
    file: 'hud/combat/CombatBoard.css',
    selector: '.combat-board__detail--capped',
    value: /pan-y/,
    note: 'battle: many kinds of supporters',
  },
  {
    file: 'hud/combat/CombatSkirmishList.css',
    selector: '.combat-list',
    value: /pan-y/,
    note: 'battle: the list of skirmishes',
  },
  // The step-2 ability tiles' stack. A NEW scroll container, so it owns its own `touch-action`
  // from the start: a wrapped offer list on a phone can outgrow the free strip between the
  // header and hands bands, and a vertical finger-drag inside it must scroll it rather than fall
  // through to the scene.
  {
    file: 'hud/combat/CombatStartOfBattleAbilities.css',
    selector: '.hud-combat-sob__stack',
    value: /pan-y/,
    note: 'combat step-2 ability tiles — vertical',
  },
  {
    file: 'hud/combat/CombatCommands.css',
    selector: '.combat-commands__choices',
    value: /pan-y/,
    note: 'combat decision panel — vertical',
  },
  {
    file: 'hud/combat/CombatCommands.css',
    selector: '.combat-commands__replay-line',
    value: /pan-y/,
    note: 'replay: what just happened in the battle',
  },
  {
    file: 'live/hud/CommandsArea.css',
    selector: '.live-commands__tier--stacked',
    value: /pan-y/,
    note: 'Commands-area decision panel — vertical',
  },
  // The Inventory's unit grid and Units-page roster were BOTH scroll containers here.
  {
    file: 'hud/build/BuildOverlay.css',
    selector: '.build-modal__page-scroll',
    value: /pan-x pan-y/,
    note: "the Inventory's page region — one scroll container, with the titles/arrows/Next-step chrome outside it",
  },
  // Added by the Build-overlay live-device fix ("requested & available resources take too much
  // space"): the Staging panel's Requested/Available readout can now shrink to the panel, so the
  // two `Minerals N` / `Gas N` items inside each area scroll horizontally instead of spilling
  // out of the panel.
  {
    file: 'hud/setup/FactionPicker.css',
    selector: '.faction-roster',
    value: /pan-y/,
    note: 'Setup picker — the faction roster column (a horizontal pan-x strip in its phone rule)',
  },
  {
    file: 'hud/setup/FactionPicker.css',
    selector: '.faction-detail',
    value: /pan-y/,
    note: 'Setup picker — the faction detail pane, vertical',
  },
  // the scroll over the entire faction card doesn't happen"] The row scrolls `x` itself and
  // DELEGATES `y` to the pane it sits in.
  {
    file: 'hud/setup/FactionPicker.css',
    selector: '.faction-detail__deck',
    value: /pan-x pan-y/,
    note: 'Setup picker — the Stage I preview card row: scrolls x, hands y to the detail pane',
    delegates: { axis: 'y', to: '.faction-detail' },
  },
  {
    file: 'hud/setup/FactionPicker.css',
    selector: '.leadership-select__composer',
    value: /pan-y/,
    note: 'Setup picker: the choices of a card',
  },
  {
    file: 'hud/setup/FactionPicker.css',
    selector: '.leadership-select__cards',
    value: /pan-x pan-y/,
    note: 'Setup picker — the Stage I choice row: three faces side by side, scrolls both ways on a phone',
  },
  {
    file: 'hud/setup/StartingPlanetSelect.css',
    selector: '.planet-select__grid',
    value: /pan-y/,
    note: 'Setup picker: the planets and the first player Emperor Arcturus I chooses from',
  },
]

type Axis = 'x' | 'y'

/**
 * The axes an element's own `overflow` declarations make USER-scrollable. `hidden` is a scroll
 * container but is not user-scrollable, and Blink says so in as many words where it re-enables
 * panning, so it does not count here.
 */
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
      expect(declared, `${selector} in ${file} does not allow the expected scroll axis`).toMatch(
        value,
      )
      expect(
        declared,
        `${selector} in ${file} is touch-action: none — it would stop scrolling outright`,
      ).not.toMatch(/^\s*none\s*$/)

      // The invariant that actually matters: every axis the declaration permits must be an axis
      // this element really scrolls. The reverse is legal on purpose.
      const scrolls = scrollableAxes(body)
      const permits = permittedAxes(declared)
      expect(permits.size, `${selector} in ${file} permits no pan axis at all`).toBeGreaterThan(0)
      expect(
        scrolls.size,
        `${selector} in ${file} is listed as a scroll container but declares no scrollable overflow`,
      ).toBeGreaterThan(0)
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
    // Counts rules, not selectors: a rule declaring both axes counts once.
    const listed = new Set(SCROLL_CONTAINERS.map((s) => s.selector))
    const missing: string[] = []
    for (const rel of walkCss(SRC_ROOT)) {
      const text = stripComments(readFileSync(rel, 'utf8'))
      for (const m of text.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        const selectorText = m[1].trim()
        const bodyText = m[2]
        if (scrollableAxes(bodyText).size === 0) continue
        const primary = selectorText
          .split(/[\s,>]+/)
          .filter((t) => t.startsWith('.') || t.startsWith('#'))
        if (!primary.some((sel) => listed.has(sel))) missing.push(`${rel}  ${selectorText}`)
      }
    }
    expect(
      missing,
      `scroll containers not covered by SCROLL_CONTAINERS:\n${missing.join('\n')}`,
    ).toEqual([])
  })
})

// ── The intentional exception — CombatPanRail.css is touch-action: none on a scroll-SHAPED surface, correctly, because the APP pans it, not the browser. Pinned so nobody "fixes" it into pan-x by reading Table 2's shape without reading the caveat. ──

describe('M3 — CombatPanRail is the deliberate touch-action: none exception, not a regular scroll container', () => {
  it('CombatPanRail.css still declares touch-action: none on the thumb — the actual drag surface', () => {
    const body = ruleBody(css('hud/combat/CombatPanRail.css'), '.hud-combat-pan-rail__thumb')
    expect(body).toMatch(/touch-action:\s*none\s*;/)
  })
})

// ── user-select — hazard H11: drag sources carry it, the console's log/bug-report text does not ──

describe('M3 — user-select: none is scoped to drag sources only (02 §3, 04 §2 M3 done-when #3, hazard H11)', () => {
  const domDragSources = DRAG_SOURCES.filter((d) => !d.selector.includes('canvas'))

  it.each(
    domDragSources.map((d) => [`${d.note} (${d.file} ${d.selector})`, d.file, d.selector] as const),
  )('%s carries user-select: none', (_label, file, selector) => {
    const body = ruleBody(css(file), selector)
    expect(body, `${selector} in ${file} has no user-select: none`).toMatch(
      /user-select:\s*none\s*;/,
    )
  })

  it('#app-root DOES block selection app-wide now — and the console is the one carve-out', () => {
    // The workflow is protected by the carve-out below instead of by the absence of the rule — a
    // stronger guarantee, since it is now asserted positively rather than inferred from nothing
    // being set.
    const appRootBlock = stripComments(css('index.css')).match(/#app-root\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(appRootBlock).toMatch(/user-select:\s*none/)
    expect(appRootBlock).toMatch(/-webkit-touch-callout:\s*none/)
  })

  it("html/body still carry no selection rule — the block is the APP's, not the document's", () => {
    // Kept from the original row. The distinction is not pedantry: anything outside `#app-root`
    // (a future error boundary, a dev overlay, a `<noscript>` message) should behave like an
    // ordinary web page, and scoping the block to the app is what leaves that true.
    const htmlBodyBlock =
      stripComments(css('index.css')).match(/html,\s*body\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(htmlBodyBlock).not.toMatch(/user-select/)
  })

  // ── the iOS long-press selection ──
  // *"It always brings up this blue 'marking' field and copy paste options"*, then: *"disable
  // the long press copy paste EVERYWHERE on the page except in the console."*
  //
  // The blue field is iOS's long-press TEXT SELECTION, which that property does not govern at
  // all; only `user-select` does.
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
      if (
        /user-select:\s*(text|all|auto)/.test(text) ||
        /-webkit-touch-callout:\s*default/.test(text)
      ) {
        offenders.push(file.slice(SRC_ROOT.length + 1))
      }
    }
    expect(offenders, 'a stylesheet outside the console re-enables long-press selection').toEqual(
      [],
    )
  })

  it('no stylesheet the console panel loads sets user-select: none anywhere — the log/bug-report copy workflow (H11) stays intact', () => {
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

// ── the ANDROID half of the same long press ──
// The block above is complete for WebKit and silently incomplete for Blink.
// `-webkit-touch-callout` is a WebKit-only property: Blink never implemented it and drops the
// declaration as unknown, so on Android the long-press menu was still Chrome's own — and it is
// raised by the `contextmenu` EVENT, which no stylesheet can reach.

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

  it("html/body carry no drag rule either — the ban is the APP's, not the document's", () => {
    const htmlBodyBlock =
      stripComments(css('index.css')).match(/html,\s*body\s*\{([^}]*)\}/)?.[1] ?? ''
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
    expect(
      offenders,
      'a stylesheet outside the two allowed files declares -webkit-touch-callout: none',
    ).toEqual([])
  })
})
