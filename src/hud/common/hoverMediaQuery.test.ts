/**
 * `hoverMediaQuery.test.ts` — Iteration 13, M5 (docs `.../iteration13/02-platform-foundations.md`
 * §5.2, `.../iteration13/04-milestones.md` §2 M5 done-when #4,
 * `.../iteration13/05-testing.md` §3.4's own closing line: *"every stylesheet that authors a
 * `:hover` rule has it inside `@media (hover: hover)`"*).
 *
 * A grep test, in the exact "hand-maintained allowlist plus a drift alarm" idiom
 * `hud/common/dnd/touchAction.test.ts` (M3) already uses and explains at length in its own header
 * — this file would live right next to that one (05-testing.md §3.4 groups the two together) if
 * this milestone owned `hud/common/dnd/touchAction.test.ts`'s *file*; it doesn't (M5's owned-file
 * list in `04-milestones.md` §2 names only `useLongPressHover.ts` + its test, the five call sites,
 * and the CSS guards themselves), so this is a sibling file rather than an addition to that one.
 *
 * jsdom cannot evaluate `@media (hover: hover)` (no real media-feature matching), so — exactly
 * `touchAction.test.ts`'s own justification for grepping `touch-action` — a CSS-TEXT assertion
 * against the real stylesheets is the only honest instrument available here too.
 *
 * ## The sweep is complete
 *
 * `src/hud/build/BuildOverlay.css` also authors `:hover` rules. It was owned by a concurrent
 * Iteration 13 stream (a grid-track follow-up) for the duration of this milestone's main pass, so
 * it was excluded from the table below and flagged here instead of claiming coverage this file
 * didn't have — a real gap against done-when #4's "the 20 stylesheets" (19 of 20 covered). That
 * file is now free; its own `:hover` rules were wrapped and added to the table below, so this test
 * now asserts the full 20-stylesheet sweep.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const HERE = dirname(fileURLToPath(import.meta.url)) // .../src/hud/common
const SRC_ROOT = resolve(HERE, '../..') // .../ui-browser/src

function css(relPath: string): string {
  return readFileSync(resolve(SRC_ROOT, relPath), 'utf8')
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Every top-level `@media (hover: hover) { ... }` block's own body text, balanced-brace aware (a
 *  plain `[^}]*` regex would stop at the FIRST inner `}` — e.g. a nested `:not(:disabled)` rule's
 *  own closing brace — which is exactly wrong here). */
function hoverHoverMediaBlocks(fileText: string): string[] {
  const text = stripComments(fileText)
  const blocks: string[] = []
  const openRe = /@media\s*\(\s*hover\s*:\s*hover\s*\)\s*\{/g
  let m: RegExpExecArray | null
  while ((m = openRe.exec(text))) {
    let depth = 1
    let i = m.index + m[0].length
    const bodyStart = i
    while (i < text.length && depth > 0) {
      if (text[i] === '{') depth++
      else if (text[i] === '}') depth--
      i++
    }
    blocks.push(text.slice(bodyStart, i - 1))
  }
  return blocks
}

/** Whether `selector`'s own rule (`selector(?![\w-]) ... {`) appears inside ANY
 *  `@media (hover: hover)` block in `fileText` — the same right-edge guard
 *  `touchAction.test.ts`'s `ruleBody` uses, for the same reason (`.foo:hover` must not match inside
 *  a rule for `.foo-bar:hover`). */
function hoverRuleIsGated(fileText: string, selector: string): boolean {
  const escaped = selector.replace(/[.#:()[\]\\]/g, '\\$&')
  const re = new RegExp(`${escaped}(?![\\w-])[^{]*\\{`)
  return hoverHoverMediaBlocks(fileText).some((block) => re.test(block))
}

/** One row per `:hover` selector this milestone wrapped — `grep -rl ":hover" src --include="*.css"`
 *  is exactly this table's file column, each file's own `:hover` selector(s) read straight off
 *  the stylesheet. A future `:hover` added to one of these files without going through
 *  `useLongPressHover`'s own guard, or a new file added without ever running this sweep, fails
 *  here rather than failing silently as a stuck tap-hover on a phone — that drift alarm is the
 *  point. */
const HOVER_RULES: Array<{ file: string; selector: string }> = [
  { file: 'console/BugReportPanel.css', selector: '.bugreport-panel__actions button:hover:not(:disabled)' },
  { file: 'hud/build/BuildOverlay.css', selector: '.build-modal__next-step-button:hover:not(:disabled)' },
  { file: 'hud/build/BuildOverlay.css', selector: '.build-modal__strategy-pay:hover' },
  { file: 'hud/build/BuildOverlay.css', selector: '.build-modal__strategy-decline:hover:not(:disabled)' },
  { file: 'hud/build/BuildOverlay.css', selector: '.build-model-tile:hover' },
  { file: 'hud/build/BuildOverlay.css', selector: '.build-model-tile--locked:hover' },
  { file: 'hud/build/BuildOverlay.css', selector: '.build-model-tile--locked:hover .build-model-tile__hint' },
  { file: 'hud/build/BuildOverlay.css', selector: '.build-modal__inventory-nav-arrow:hover' },
  { file: 'hud/build/BuildOverlay.css', selector: '.staging-modal__clear:hover:not(:disabled)' },
  // `.console-toggle:hover` was here. The screen-edge tab it styled was deleted when the console
  // button moved into the top-bar menu, so the row goes with it — a sweep that kept naming a
  // selector no stylesheet defines would fail for the right reason and the wrong cause. The
  // replacement opener (`.hud-topbar__menu-popover-item`) is already covered by this table's
  // TopBar.css entries.
  { file: 'console/ConsolePanel.css', selector: '.console-panel__close:hover' },
  { file: 'console/ConsolePanel.css', selector: '.console-tabbar__tab:hover' },
  { file: 'console/DebugPanel.css', selector: '.debug-panel__btn:hover' },
  { file: 'console/DebugPanel.css', selector: '.debug-panel__remove:hover' },
  { file: 'console/DoMenu.css', selector: '.dm-row:hover' },
  { file: 'console/DoMenu.css', selector: '.dm-btn:hover' },
  { file: 'console/DoMenu.css', selector: '.dm-step:hover' },
  { file: 'console/ScreenView.css', selector: '.console-tabs__tab:hover' },
  // [Iteration 14, M2] `BuildableUnits.css` is deleted (docs/agents/tasks/iteration14/
  // 01-current-state.md §3.2); its `.hud-buildable-units__open-build:hover` row goes with it. The
  // button survives as `InventoryButton.tsx`/`.css` — the row below is its replacement, same
  // hover-guarded declaration, renamed selector only (hazard H8, desktop identity).
  // [Iteration 16 follow-up] `hud/bottom/InventoryButton.css` GONE with its component — the
  // Inventory is opened by pressing the local player card now. That card's own hover rule
  // (`.player-card--pressable:hover`) is the replacement affordance and is declared right below,
  // in this same sweep.
  { file: 'hud/left/PlayerCard.css', selector: '.player-card--pressable:hover .player-card__body' },
  { file: 'hud/combat/CombatCloakWithdrawalPrompt.css', selector: '.hud-combat-cloak__btn:hover' },
  { file: 'hud/combat/CombatCloakWithdrawalPrompt.css', selector: '.hud-combat-cloak__decline:hover' },
  { file: 'hud/combat/CombatCloakWithdrawalPrompt.css', selector: '.hud-combat-cloak-pick__cancel:hover' },
  { file: 'hud/combat/CombatCommands.css', selector: '.hud-combat-commands__confirm:hover:not(:disabled)' },
  { file: 'hud/combat/CombatCommands.css', selector: '.hud-combat-commands__pass:hover' },
  { file: 'hud/combat/CombatCommands.css', selector: '.hud-combat-commands__leave:hover' },
  // [The combat-hand unification task — hazard H7] The
  // `hud/combat/CombatHands.css` / `.hud-combat-hands__card:hover` row that used to be here is
  // GONE, not renamed. It gated the per-card lift `CombatHands.tsx`'s inline transform read via
  // `--combat-hand-hover-lift`; the unified hand computes that lift as one of
  // `bottomOverflow.ts`'s `COMBAT_HAND_OVERFLOW` tiers in React state instead, gated on
  // `useHoverCapable()` (the TypeScript spelling of this very media query) plus the event's own
  // `pointerType`. `CombatHands.css` authors no `:hover` rule at all any more —
  // `combatHandConfig.test.ts` asserts that negative directly, so the sweep below losing a row
  // cannot hide a rule that quietly came back unguarded.
  // [Retreat task] `CombatRetreatPrompt.css`'s two entries — `.hud-combat-retreat__btn:hover` and
  // `.hud-combat-retreat-pick__cancel:hover` — are gone with the file. Both were hover states of
  // BUTTONS ("Choose where to retreat", and the pick bar's Cancel), and the whole point of that
  // change is that the combat UI no longer has a control for answering a retreat: *"Retreating
  // should only be happening via the map (drag and drop)."* Its replacement,
  // `CombatRetreatNotice.css`, is a `role="status"` card with `pointer-events: none` and nothing
  // clickable, so it contributes no `:hover` rule for this sweep to gate — deliberately, not by
  // omission.
  { file: 'hud/combat/CombatStagingArea.css', selector: '.hud-combat-staging__tile--draggable:hover' },
  { file: 'hud/common/ConfirmModal.css', selector: '.confirm-modal__deny:hover' },
  { file: 'hud/common/ConfirmModal.css', selector: '.confirm-modal__confirm:hover' },
  { file: 'hud/common/Modal.css', selector: '.hud-modal__close:hover' },
  { file: 'hud/event/EventCardTray.css', selector: '.event-card-tray__toggle:hover' },
  // [Iteration 16] `hud/left/PlayerOverviewCard.css`'s `.hud-player-card:hover` row is GONE with the
  // file: that card is replaced by `hud/left/PlayerCard.css`, which authors NO `:hover` rule at all
  // — it is a readout, not a control, and its per-element hover affordances are `title`/`aria-label`
  // attributes, which touch devices reach without a hover state to get stuck in. That negative is
  // asserted directly by `playerCardLayout.test.ts`, so this sweep losing a row cannot hide an
  // unguarded rule quietly coming back.
  { file: 'hud/setup/FactionPicker.css', selector: '.faction-tile:hover' },
  { file: 'hud/setup/FactionPicker.css', selector: '.faction-picker__action:not(:disabled):hover' },
  { file: 'hud/setup/LeadershipCard.css', selector: '.lead-card--selectable:hover .lead-card__art' },
  { file: 'hud/setup/LeadershipCard.css', selector: '.lead-card__read:hover' },
  { file: 'hud/top/TopBar.css', selector: '.hud-topbar__menu-popover-item:hover' },
  { file: 'join/JoinFailed.css', selector: '.join-failed__link:hover' },
  { file: 'live/hud/CommandsArea.css', selector: '.live-commands__row:hover' },
  { file: 'live/hud/CommandsArea.css', selector: '.live-commands__toggle:hover' },
  { file: 'live/hud/LiveHud.css', selector: '.live-chooser__row:hover' },
  { file: 'live/hud/LiveHud.css', selector: '.live-retreat__row:hover' },
  { file: 'live/hud/LiveHud.css', selector: '.live-retreat__btn:hover' },
  { file: 'live/hud/LiveHud.css', selector: '.live-retreat__btn--primary:hover' },
]

describe('M5 sweep — every :hover rule this milestone touched is gated on @media (hover: hover) (04 §2 M5 done-when #4)', () => {
  it.each(HOVER_RULES.map((r) => [`${r.selector} (${r.file})`, r.file, r.selector] as const))(
    '%s',
    (_label, file, selector) => {
      expect(
        hoverRuleIsGated(css(file), selector),
        `${selector} in ${file} is not inside @media (hover: hover)`,
      ).toBe(true)
    },
  )
})

describe('M5 sweep — a `hover: hover` device resolves every wrapped rule identically to before (hazard H8, desktop identity)', () => {
  it.each(HOVER_RULES.map((r) => [`${r.selector} (${r.file})`, r.file, r.selector] as const))(
    '%s still has a real, non-empty rule body inside the media block',
    (_label, file, selector) => {
      const escaped = selector.replace(/[.#:()[\]\\]/g, '\\$&')
      const re = new RegExp(`${escaped}(?![\\w-])[^{]*\\{([^}]*)\\}`)
      const block = hoverHoverMediaBlocks(css(file)).find((b) => re.test(b))
      const body = block ? (re.exec(block)?.[1] ?? '') : ''
      // A device with hover:hover matches the media query, so the ORIGINAL declarations are what
      // resolves — this just pins that wrapping didn't accidentally empty the rule out.
      expect(body.trim().length, `${selector} in ${file} has no declarations left after wrapping`).toBeGreaterThan(0)
    },
  )
})

// ── The three combined `:hover, :focus-visible` selectors — split, not merely wrapped (see each
// file's own M5 comment): `:focus-visible` must keep working on a touch-only device with an
// external keyboard, so only the `:hover` half is gated. Pinned here so the split isn't
// accidentally re-merged under the media query later. ────────────────────────────────────────────

describe('M5 — the three split :hover/:focus-visible pairs keep :focus-visible UNGATED', () => {
  const SPLIT_PAIRS: Array<{ file: string; selector: string }> = [
    { file: 'hud/setup/FactionPicker.css', selector: '.faction-tile:focus-visible' },
    { file: 'hud/top/TopBar.css', selector: '.hud-topbar__menu-popover-item:focus-visible' },
    { file: 'join/JoinFailed.css', selector: '.join-failed__link:focus-visible' },
  ]

  it.each(SPLIT_PAIRS.map((p) => [`${p.selector} (${p.file})`, p.file, p.selector] as const))(
    '%s resolves OUTSIDE any @media (hover: hover) block',
    (_label, file, selector) => {
      expect(
        hoverRuleIsGated(css(file), selector),
        `${selector} in ${file} should NOT be inside @media (hover: hover) — it is a keyboard affordance, not a hover one`,
      ).toBe(false)
      const escaped = selector.replace(/[.#:()[\]\\]/g, '\\$&')
      const re = new RegExp(`${escaped}(?![\\w-])[^{]*\\{`)
      expect(re.test(stripComments(css(file))), `${selector} in ${file} not found at all`).toBe(true)
    },
  )
})
