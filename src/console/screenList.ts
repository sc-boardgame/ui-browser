/**
 * screenList — the Overview sub-tab strip's fixed order, factored out of `ScreenView.tsx` into
 * its own pure module for two reasons: (1) `screenTabs.test.ts` can assert 'legalcmd' is in it
 * without needing a DOM/rendering harness (this codebase's tests are all pure-logic — no jsdom/
 * testing-library dependency), and (2) a `.tsx` file that exports both components (`ScreenTabs`,
 * `ScreenView`) AND a plain constant trips oxlint's `react(only-export-components)` fast-refresh
 * rule — keeping the constant in a `.ts` file sidesteps that outright rather than suppressing it.
 */
import type { ScreenKey } from './consoleStore'

// Iteration 5 (doc 05 §4): 'research'/'eventcards' joined the tab strip; the console-tabs task
// added 'legalcmd' as a tenth. Both notes used to say the strip "already wraps onto a second row
// (`.console-tabs { flex-wrap: wrap }`)" — that has been FALSE since the maintainer ruled the
// tabs must sit next to each other and scroll: it is `flex-wrap: nowrap` + `overflow-x: auto`.
//
// So adding an eleventh tab is not free. Ten labels already measure 597px against the desktop
// panel's 480px cap, and reaching the overflow depends on the wheel/scrollbar affordances in
// `screenTabsWheel.ts` and `ScreenView.css` — check a new tab is reachable, not just present.
export const SCREENS: ScreenKey[] = [
  'status',
  'board',
  'planet',
  'player',
  'hand',
  'battle',
  'setup',
  'research',
  'eventcards',
  'legalcmd',
]
