/**
 * screenList — the Overview sub-tab strip's fixed order, factored out of `ScreenView.tsx` into
 * its own pure module for two reasons: (1) `screenTabs.test.ts` can assert 'legalcmd' is in it
 * without needing a DOM/rendering harness (this codebase's tests are all pure-logic — no jsdom/
 * testing-library dependency), and (2) a `.tsx` file that exports both components (`ScreenTabs`,
 * `ScreenView`) AND a plain constant trips oxlint's `react(only-export-components)` fast-refresh
 * rule — keeping the constant in a `.ts` file sidesteps that outright rather than suppressing it.
 */
import type { ScreenKey } from './consoleStore'

// 'research'/'eventcards' joined the tab strip; the console-tabs task added 'legalcmd' as a
// tenth.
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
