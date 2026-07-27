// This codebase's test suite is all pure-logic (no jsdom/@testing-library dependency — see
// package.json), so "the legalcmd tab appears in the tab strip" is verified against
// `screenList.ts`'s `SCREENS` array (what `<ScreenTabs/>` maps over to render one button per
// screen) rather than against a rendered DOM, matching every other test in this file's siblings.
import { describe, expect, it } from 'vitest'
import { SCREENS } from './screenList'

describe('the Overview sub-tab strip (ScreenTabs)', () => {
  it("includes 'legalcmd' alongside every other Overview screen", () => {
    expect(SCREENS).toContain('legalcmd')
  })

  it('has no duplicate entries', () => {
    expect(new Set(SCREENS).size).toBe(SCREENS.length)
  })

  it("keeps 'status' first (ScreenTabs renders it as the leftmost/default tab)", () => {
    expect(SCREENS[0]).toBe('status')
  })
})
