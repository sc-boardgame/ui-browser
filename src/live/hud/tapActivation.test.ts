/**
 * tapActivation.test.ts — the rule that stops one tap from both opening a popover and picking a row
 * in it, exercised as arithmetic.
 *
 * The rule is a pure function over three facts, so this file is the complete truth table for it —
 * eight rows, no DOM, no clock. `CommandChooser.tapActivation.test.tsx` then replays the real
 * Android event sequence against the real component, which is the half that can catch a wiring
 * mistake this file cannot see (a handler attached to the wrong element, arming shared between
 * rows).
 *
 * Read `tapActivation.ts`'s header first: it explains why the third fact is "did this element see
 * its own pointerdown" and not "how long ago did the popover open", and why the two escapes are
 * not conveniences.
 */
import { describe, expect, it } from 'vitest'
import { activationIsTrusted } from './tapActivation'

describe('the full truth table', () => {
  it.each([
    // pointer events supported, saw own pointerdown, detail  → trusted
    [true, true, 1, true, 'a real tap or mouse click: its own pointerdown came first'],
    [
      true,
      false,
      1,
      false,
      "THE DEFECT: Blink's compatibility click for a tap that landed elsewhere",
    ],
    [true, true, 0, true, 'keyboard activation of an already-armed row'],
    [true, false, 0, true, 'keyboard/programmatic activation: no pointer was ever involved'],
    [false, true, 1, true, 'no Pointer Events in this engine — the guard is inert, not inverted'],
    [false, false, 1, true, 'no Pointer Events: there is no pointerdown to have waited for'],
    [false, true, 0, true, 'no Pointer Events, keyboard'],
    [false, false, 0, true, 'no Pointer Events, keyboard'],
  ])(
    'pointerEvents=%s armed=%s detail=%s → %s (%s)',
    (pointerEventsSupported, sawOwnPointerDown, detail, expected) => {
      expect(activationIsTrusted({ pointerEventsSupported, sawOwnPointerDown, detail })).toBe(
        expected,
      )
    },
  )
})

describe('the one row that is the whole point', () => {
  it('rejects a pointer-driven click that no pointerdown on this element preceded', () => {
    // This is the Android sequence, reduced: `pointerdown`/`pointerup` went to the map canvas, the
    // popover opened under the finger, and the tap's compatibility `click` (detail 1, no pointer
    // event of its own) was then hit-tested onto the freshly-rendered first row.
    expect(
      activationIsTrusted({ pointerEventsSupported: true, sawOwnPointerDown: false, detail: 1 }),
    ).toBe(false)
  })

  it('a fast genuine tap is never rejected, however fast — the rule reads no clock', () => {
    // The alternative fix, a ~300 ms ghost-click window, gets this row wrong: it cannot tell a
    // 40 ms deliberate second tap from a synthesised one. Structure can.
    expect(
      activationIsTrusted({ pointerEventsSupported: true, sawOwnPointerDown: true, detail: 1 }),
    ).toBe(true)
  })

  it("a double-click's second click (detail 2) is accepted when armed and rejected when not", () => {
    // `detail` is a click COUNT, not a flag: only zero means "no pointer involved". Pinned so a
    // future `detail === 1` shortcut cannot creep in and break double-click on desktop.
    expect(
      activationIsTrusted({ pointerEventsSupported: true, sawOwnPointerDown: true, detail: 2 }),
    ).toBe(true)
    expect(
      activationIsTrusted({ pointerEventsSupported: true, sawOwnPointerDown: false, detail: 2 }),
    ).toBe(false)
  })
})
