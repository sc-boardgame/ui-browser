/**
 * screenList — the Overview sub-tab strip's fixed order, factored out of `ScreenView.tsx` into
 * its own pure module for two reasons: (1) `screenTabs.test.ts` can assert 'legalcmd' is in it
 * without needing a DOM/rendering harness (this codebase's tests are all pure-logic — no jsdom/
 * testing-library dependency), and (2) a `.tsx` file that exports both components (`ScreenTabs`,
 * `ScreenView`) AND a plain constant trips oxlint's `react(only-export-components)` fast-refresh
 * rule — keeping the constant in a `.ts` file sidesteps that outright rather than suppressing it.
 */
import type { ScreenKey } from './consoleStore'

// Iteration 5 (doc 05 §4): 'research'/'eventcards' joined the tab strip. The strip already wraps
// onto a second row (`.console-tabs { flex-wrap: wrap }`, ScreenView.css) rather than overflowing
// or clipping, so no CSS change was needed for those two, nor for 'legalcmd' below.
//
// console-tabs task: 'legalcmd' joins as a tenth tab, same reasoning.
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
