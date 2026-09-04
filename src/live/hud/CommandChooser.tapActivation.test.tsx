// @vitest-environment jsdom
/**
 * CommandChooser.tapActivation.test.tsx — the Android tap sequence, replayed against the real
 * component.
 *
 * `tapActivation.test.ts` next door is the rule's truth table. This file is the half that can catch
 * a WIRING mistake the truth table cannot see: a handler attached to the wrong element, arming
 * shared between rows, or a row that quietly went back to being a bare `<button onClick>`.
 *
 * ## What is being replayed, and what jsdom can and cannot show
 *
 * The defect, reported from a real Android handset: one tap on a planet both opened this popover
 * and picked its first entry. The cause is Blink's, not this app's — a tap's compatibility mouse
 * events are hit-tested AFTER `pointerup` handlers have run, so the row that `pointerup` had just
 * rendered under the finger became the `click` target. jsdom has no gesture recognition and
 * synthesises nothing, so these tests dispatch the sequence Blink would have produced, by hand:
 *
 *      pointerdown  →  pointerup   (both on the map, which is not this component)
 *      … the popover opens, anchored at the release point …
 *      mousedown → mouseup → click  (detail 1, on the popover's first row, NO pointerdown)
 *
 * That is a faithful reproduction of the INPUT, not proof about Blink: what it pins is that the
 * component's answer to that input is "ignore it". The device-level claim stays in the same
 * unverified column as the rest of `docs/design/ui-design/10-known-limitations.md`'s touch table.
 *
 * Uses `react-dom/client` + React's own `act` directly, mirroring `CommandsArea.test.tsx` (no
 * testing-library — not a repo dependency).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from 'sc-console/core'
import { CommandChooser } from './CommandChooser'
import { useChooserStore } from './chooserStore'

// `vi.hoisted` because `vi.mock`'s factory is hoisted above every declaration in this file —
// a plain `const` referenced from the factory would be in its temporal dead zone.
const { submitChosen } = vi.hoisted(() => ({ submitChosen: vi.fn() }))

// The chooser needs only these two from the gesture layer, and importing the real module would
// pull the whole live bridge (and its session/store singletons) into a test about one click.
vi.mock('../liveGestures', async () => {
  const { useChooserStore } = await import('./chooserStore')
  return {
    // The real `submitChosen` closes the popover before it submits — reproduced here, not
    // simplified away, so "the chooser stays open" below is a real assertion about the guard
    // rather than an artefact of the double doing less than the original.
    submitChosen: (cmd: Command) => {
      useChooserStore.getState().close()
      submitChosen(cmd)
    },
    liveLabelCtx: () => ({}),
  }
})

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const MOVE = cmd({ '@type': 'PlaceOrder', planet: 'p1', type: 'MOBILIZE' })
const BUILD = cmd({ '@type': 'PlaceOrder', planet: 'p1', type: 'BUILD' })

let host: HTMLDivElement
let root: Root

/** Open the chooser anchored at a screen point, exactly as a map gesture does. */
function openChooserAt(candidates: Command[], x = 120, y = 200): void {
  act(() => {
    useChooserStore.getState().open({ candidates, screenX: x, screenY: y })
  })
}

function rows(): HTMLButtonElement[] {
  return [...host.querySelectorAll<HTMLButtonElement>('.live-chooser__row')]
}

/** The compatibility click Blink synthesises for a tap that landed on the MAP: a real click count,
 *  and no pointer event of its own anywhere in the sequence. */
function compatibilityClickOn(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, detail: 1 }))
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, detail: 1 }))
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
  })
}

/** A genuine tap or mouse press ON the element: its own pointerdown comes first. */
function realClickOn(el: Element): void {
  act(() => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
  })
}

beforeEach(() => {
  submitChosen.mockClear()
  useChooserStore.setState({ request: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root.render(<CommandChooser />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useChooserStore.setState({ request: null })
})

describe('the reported defect — one tap must not both open the chooser and pick from it', () => {
  it("the tap's compatibility click on the first row submits nothing", () => {
    openChooserAt([MOVE, BUILD])
    expect(rows().length).toBe(3) // two candidates + "open in console"

    compatibilityClickOn(rows()[0]!)

    expect(submitChosen).not.toHaveBeenCalled()
  })

  it('the chooser stays open, so the player can then pick deliberately', () => {
    // Rejecting the click must not also dismiss the menu — that would turn "picks the wrong order"
    // into "the menu flashes and nothing happens", which is not a fix.
    openChooserAt([MOVE, BUILD])
    compatibilityClickOn(rows()[0]!)

    expect(useChooserStore.getState().request).not.toBeNull()
    expect(rows().length).toBe(3)
  })

  it('the deliberate tap that follows DOES submit — and submits the row that was tapped', () => {
    openChooserAt([MOVE, BUILD])
    compatibilityClickOn(rows()[0]!)
    realClickOn(rows()[1]!)

    expect(submitChosen).toHaveBeenCalledTimes(1)
    expect(submitChosen).toHaveBeenCalledWith(BUILD)
  })

  it('the ghost click cannot arm a LATER pointer-less click on a different row', () => {
    // Arming is per element and spent on use; a rejected click must not leave anything behind that
    // a second synthesised click could ride on.
    openChooserAt([MOVE, BUILD])
    compatibilityClickOn(rows()[0]!)
    compatibilityClickOn(rows()[1]!)

    expect(submitChosen).not.toHaveBeenCalled()
  })

  it('"open in console ▸" is guarded too, not just the command rows', () => {
    const openSpy = vi.fn()
    openChooserAt([MOVE, BUILD])
    const consoleRow = host.querySelector('.live-chooser__row--console')!
    consoleRow.addEventListener('click', openSpy)

    compatibilityClickOn(consoleRow)

    // The listener above proves the event really reached the row; the store proves the row's own
    // handler declined to act on it.
    expect(openSpy).toHaveBeenCalledTimes(1)
    expect(useChooserStore.getState().request).not.toBeNull()
  })

  it('an extra row (PlaceOrder\'s "Focus planet") is guarded too', () => {
    const onPick = vi.fn()
    act(() => {
      useChooserStore.getState().open({
        candidates: [],
        screenX: 10,
        screenY: 10,
        extraRows: [{ label: 'Focus planet', onPick }],
      })
    })

    compatibilityClickOn(rows()[0]!)
    expect(onPick).not.toHaveBeenCalled()

    realClickOn(rows()[0]!)
    expect(onPick).toHaveBeenCalledTimes(1)
  })
})

describe('every other way of activating a row is untouched', () => {
  it('a plain desktop mouse click submits — pointerdown precedes it there too', () => {
    openChooserAt([MOVE])
    realClickOn(rows()[0]!)

    expect(submitChosen).toHaveBeenCalledTimes(1)
    expect(submitChosen).toHaveBeenCalledWith(MOVE)
  })

  it('keyboard activation submits — a click with no pointer and no click count', () => {
    // Enter/Space on a focused `<button>` dispatches `click` with `detail: 0` and no pointer
    // events at all. If the guard swallowed this, the chooser would be keyboard-inoperable.
    openChooserAt([MOVE])
    act(() => {
      rows()[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }))
    })

    expect(submitChosen).toHaveBeenCalledTimes(1)
    expect(submitChosen).toHaveBeenCalledWith(MOVE)
  })

  it('.click() — the programmatic path assistive tech and tests use — submits', () => {
    openChooserAt([MOVE])
    act(() => rows()[0]!.click())

    expect(submitChosen).toHaveBeenCalledTimes(1)
  })

  it('each row arms independently — pressing one does not activate another', () => {
    openChooserAt([MOVE, BUILD])
    act(() => {
      rows()[0]!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    compatibilityClickOn(rows()[1]!)

    expect(submitChosen).not.toHaveBeenCalled()
  })
})
