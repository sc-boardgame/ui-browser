/**
 * The M2 sweep — [`04-milestones.md`](../../../../docs/agents/tasks/iteration13/04-milestones.md)
 * §2 M2's *done when* item 1:
 *
 * > Every one of the eight systems binds `pointercancel` **and** `lostpointercapture`, and both
 * > route to an `onCancel` that is *not* the commit path.
 *
 * A grep test, in the same idiom as [`05-testing.md`](../../../../docs/agents/tasks/iteration13/05-testing.md)
 * §3.1's `dvh` sweep and §3.4's `touch-action` sweep, and for the same reason: "eight systems all
 * do X" is a property of the *set*, and a per-system behavioural test proves it only one system at
 * a time — a ninth drag system, or a regression that re-opens a raw `window.addEventListener` in
 * one of the eight, would slip past every other test in this milestone.
 *
 * The sweep is deliberately two-sided:
 *
 *  1. every one of the eight routes through `beginPointerSession`, and
 *  2. none of them still binds a raw pointer listener of its own.
 *
 * Half (2) is what makes half (1) mean anything: a file that called `beginPointerSession` *and*
 * kept its old `window.addEventListener('pointerup', …)` would satisfy (1) while still being
 * wedged by a `pointercancel`. That the session then binds all four event types (and routes two of
 * them to `onCancel`) is `pointerSession.test.ts`'s job — asserted once, inherited eight times,
 * which is the entire argument for the shared helper.
 *
 * `CombatDragContext.tsx`/`CombatPanRail.tsx` are the ninth and tenth drag surfaces and are
 * deliberately NOT in the list: they already handled `pointercancel` before M2 and are this
 * milestone's reference implementation, explicitly out of its scope.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..') // .../ui-browser/src

/** The eight drag systems of [`01-interaction-inventory.md`] §3, minus the combat one (already
 *  correct), plus `usePanZoom` — which is not a token drag but is the other gesture on the map that
 *  a `pointercancel` used to leave wedged. M2's owned list, verbatim.
 *
 * [Iteration 14, M2 — docs/agents/tasks/iteration14/01-current-state.md §3.1] `hud/bottom/
 * BuildableUnits.tsx` is deleted outright: item 2 of the ask ("Remove the 'Buildable units'
 * section completely") removes the tile grid AND its per-tile drag (`useUnitBuildDrag`), the one
 * system this sweep used to check it on. Seven systems remain. */
const SYSTEMS = [
  'scene/controls/useDragToken.ts',
  'scene/controls/usePanZoom.ts',
  'hud/common/dnd/useDomDrag.ts',
  'hud/build/BuildDragContext.tsx',
  'hud/build/placementDrag.ts',
  'hud/setup/SetupStaging.tsx',
  'hud/event/EventCardStaging.tsx',
  // [live device defect — the Inventory's swipe-vs-drag fix] An EIGHTH entry, and the first added
  // since M2 owned this list. `useHoldToDragPress` is not a drag system itself — it decides only
  // WHEN one of the systems above starts — but it opens a pointer session of its own to watch the
  // hold, so it inherits the same three defects if it opens it by hand: no `pointercancel` (the
  // browser claiming the gesture for a scroll is *the* case it must handle, not an edge case), no
  // capture, no `pointerId` filter (a second finger would end the hold). It is in this list for
  // exactly that reason. Its own `touchmove` scroll suppressor is deliberately NOT a pointer
  // session and is not one of the four types the second assertion forbids.
  'hud/common/dnd/useHoldToDragPress.ts',
  'hud/combat/CombatDragContext.tsx',
] as const

function source(rel: string): string {
  return readFileSync(join(SRC_ROOT, rel), 'utf8')
}

/** Strips block and line comments, so a `window.addEventListener(...)` quoted in a doc comment
 *  (several of these files quote the pre-M2 shape while explaining what replaced it) is not read as
 *  live code. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}

describe('M2 sweep — all eight drag systems run on a pointer session', () => {
  it.each(SYSTEMS.map((s) => [s] as const))('%s opens a beginPointerSession', (rel) => {
    expect(code(source(rel))).toContain('beginPointerSession(')
  })

  it.each(SYSTEMS.map((s) => [s] as const))(
    '%s binds no raw pointer listener of its own any more',
    (rel) => {
      const text = code(source(rel))
      // The battle also waits for the tap that places a picked unit, which is not a drag.
      const tapToPlace = rel === 'hud/combat/CombatDragContext.tsx'
      for (const type of ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
        if (tapToPlace && type === 'pointerup') continue
        expect(text, `${rel} still calls addEventListener('${type}', …) directly`).not.toMatch(
          new RegExp(`addEventListener\\(\\s*['"]${type}['"]`),
        )
        expect(text, `${rel} still calls removeEventListener('${type}', …) directly`).not.toMatch(
          new RegExp(`removeEventListener\\(\\s*['"]${type}['"]`),
        )
      }
    },
  )

  it.each(SYSTEMS.map((s) => [s] as const))('%s passes a distinct onCancel handler', (rel) => {
    // Not `onCancel: onUp` and not `{ onMove, onUp, onCancel: onUp }` — the whole milestone is that
    // a cancel is not a commit (hazard H3). Every call site names its own abort function.
    const text = code(source(rel))
    expect(text).toMatch(/onCancel/)
    expect(text, `${rel} routes onCancel straight back to its commit path`).not.toMatch(
      /onCancel:\s*onUp\b/,
    )
  })
})

describe('M2 sweep — the session itself is what binds the four events', () => {
  const helper = code(source('scene/dnd/pointerSession.ts'))

  it.each([['pointermove'], ['pointerup'], ['pointercancel'], ['lostpointercapture']])(
    'binds %s exactly once',
    (type) => {
      const matches = helper.match(new RegExp(`addEventListener\\(\\s*['"]${type}['"]`, 'g')) ?? []
      expect(matches.length).toBe(1)
    },
  )

  it('routes pointercancel to the onCancel wrapper', () => {
    expect(helper).toMatch(/addEventListener\(\s*['"]pointercancel['"],\s*onCancel\s*\)/)
  })

  // [Staging-drag regression fix] `lostpointercapture` gets its OWN wrapper, and both its binding
  // and its removal sit behind `captured` — it bubbles, so a window-bound session would otherwise
  // hear every other element's release, including the one `dispose()` fires itself. That wrapper
  // ends in the same `handlers.onCancel`, which `pointerSession.test.ts` asserts behaviourally;
  // what this sweep pins is the gate, because losing it is what re-opens the defect.
  it('binds lostpointercapture only when the session captured', () => {
    expect(helper).toMatch(/if\s*\(captured\)\s*host\.addEventListener\(\s*['"]lostpointercapture['"]/)
    expect(helper).toMatch(/if\s*\(captured\)\s*host\.removeEventListener\(\s*['"]lostpointercapture['"]/)
  })

  it('removes every one of the four on dispose', () => {
    for (const type of ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
      expect(helper).toMatch(new RegExp(`removeEventListener\\(\\s*['"]${type}['"]`))
    }
  })

  it('wraps setPointerCapture in a try (M2 done-when 7 — capture may legitimately fail)', () => {
    expect(helper).toMatch(/try\s*\{[\s\S]*setPointerCapture\([\s\S]*?\}\s*catch/)
  })

  it('the hud path the plan names is a re-export of it, not a second copy', () => {
    const reexport = source('hud/common/dnd/pointerSession.ts')
    expect(reexport).toContain("from '../../../scene/dnd/pointerSession'")
    expect(code(reexport)).not.toContain('addEventListener')
  })
})

describe('M2 sweep — the reference implementations are untouched', () => {
  it.each([['hud/combat/CombatPanRail.tsx']])(
    '%s still handles pointercancel its own way',
    (rel) => {
      const text = code(source(rel))
      expect(text).toMatch(/addEventListener\(\s*['"]pointercancel['"]/)
      expect(text).not.toContain('beginPointerSession')
    },
  )
})
