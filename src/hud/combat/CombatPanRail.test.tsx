// @vitest-environment jsdom
/**
 * CombatPanRail.test — doc 07 §4's own acceptance for the x-axis pan, exercised end to end through
 * the real fixtures: `EXAMPLE_BATTLE`'s pan limit is 0 (rail absent). `EXAMPLE_BATTLE_WIDE`'s is 0
 * too AT REST (wave 2, item 1: nothing is placed in either fixture at open — see
 * `fixtures/exampleBattle.ts`'s wave-2 CORRECTION), so "wide" is now a claim about that fixture's
 * ROSTER, not its resting state. To still genuinely exercise a `combatPanLimit > 0` state for the
 * rail-present/drag/clamp/keyboard assertions below, this file builds a test-local `arrangedForWidthTest`
 * variant that pairs staged units into the front line and stacks the leftover viewer units as row-0
 * supporters — the same construction `exampleBattle.test.ts`'s own local helper of the same name
 * uses (F.3 solved this exact problem there first; duplicated here rather than weakening the
 * assertion to `=== 0`, which would delete the pan rail's entire acceptance).
 *
 * The limit is computed the SAME way `exampleBattle.test.ts` already proves it for these two
 * fixtures (`combatSlots` → `combatCameraDistance` → `combatPanLimit`, aspect 16:9) — not hardcoded
 * here, so a retune of the tuning-surface constants (doc 03 §3.1) can't silently desync this file
 * from the fixture's own contract.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { supportersBySide } from '../../state/combatModel'
import { CombatPanRail } from './CombatPanRail'
import { getCombatPanX, setCombatPanLimit, setCombatPanX } from './combatPan'
import { combatCameraDistance, combatPanLimit, combatSlots } from './combatSceneLayout'
import type { CombatSide, CombatState } from './combatTypes'
import { EXAMPLE_BATTLE, EXAMPLE_BATTLE_WIDE } from './fixtures/exampleBattle'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

const ASPECT_16_9 = 16 / 9

function panLimitFor(state: CombatState): number {
  const rowCount = state.skirmishes.length
  const supportCounts: Record<CombatSide, number[]> = { viewer: [], opponent: [] }
  for (let row = 0; row < rowCount; row++) {
    const bySide = supportersBySide(state, row)
    supportCounts.viewer.push(bySide.viewer.length)
    supportCounts.opponent.push(bySide.opponent.length)
  }
  const table = combatSlots({ rowCount, supportCounts }, ROOMY)
  const distance = combatCameraDistance(rowCount)
  return combatPanLimit(table.halfExtentX, ASPECT_16_9, distance)
}

/**
 * Wave 2 (item 1, doc 09 §0): both fixtures ship with nothing placed, so `combatPanLimit` is 0 for
 * BOTH at open — "wide" is now a claim about `EXAMPLE_BATTLE_WIDE`'s ROSTER (11 staged viewer units
 * vs the narrow fixture's 5), not about its resting state. To still genuinely exercise a
 * `combatPanLimit > 0` state for the rail's render/drag/keys assertions, this pairs each side's
 * first `rowCount` staged units into the front line and stacks every remaining viewer unit as a
 * row-0 supporter — the same construction `exampleBattle.test.ts`'s local `arrangedForWidthTest`
 * uses (F.3 already solved this exact problem there; duplicated here as a test-local helper rather
 * than imported, matching that file's own reasoning for staying test-local rather than exported).
 */
function arrangedForWidthTest(state: CombatState): CombatState {
  const rowCount = state.skirmishes.length
  const viewerIds = state.staging.viewer
  const opponentIds = state.staging.opponent
  const frontlineViewer = viewerIds.slice(0, rowCount)
  const leftoverViewer = viewerIds.slice(rowCount)
  const frontlineOpponent = opponentIds.slice(0, rowCount)

  const skirmishes = state.skirmishes.map((sk, i) => ({
    ...sk,
    attackerUnit: frontlineOpponent[i] ?? null, // OPPONENT is the ATTACKER in both fixtures
    defenderUnit: frontlineViewer[i] ?? null,
    supportingUnits: i === 0 ? leftoverViewer : [],
  }))

  return { ...state, staging: { viewer: [], opponent: [] }, skirmishes }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(limit: number): void {
  act(() => {
    root = createRoot(container)
    root.render(<CombatPanRail limit={limit} />)
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  setCombatPanLimit(0)
  setCombatPanX(0)
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  setCombatPanLimit(0)
  setCombatPanX(0)
})

describe('CombatPanRail — EXAMPLE_BATTLE (combatPanLimit === 0)', () => {
  it('the whole battlefield fits, and the rail does not render at all', () => {
    const limit = panLimitFor(EXAMPLE_BATTLE)
    expect(limit).toBe(0)
    mount(limit)
    expect(container.innerHTML).toBe('')
    expect(document.querySelector('.hud-combat-pan-rail')).toBeNull()
  })
})

describe('CombatPanRail — EXAMPLE_BATTLE_WIDE (combatPanLimit > 0)', () => {
  it('renders the rail', () => {
    const limit = panLimitFor(arrangedForWidthTest(EXAMPLE_BATTLE_WIDE))
    expect(limit).toBeGreaterThan(0)
    mount(limit)
    expect(document.querySelector('.hud-combat-pan-rail')).not.toBeNull()
    expect(document.querySelector('.hud-combat-pan-rail__thumb')).not.toBeNull()
  })

  it('dragging the thumb moves panX, and clamps at both ends', () => {
    const limit = panLimitFor(arrangedForWidthTest(EXAMPLE_BATTLE_WIDE))
    mount(limit)
    const track = document.querySelector<HTMLElement>('.hud-combat-pan-rail__track')!
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({
      width: 200,
      height: 4,
      top: 0,
      left: 0,
      right: 200,
      bottom: 4,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)
    const thumb = document.querySelector<HTMLElement>('.hud-combat-pan-rail__thumb')!

    act(() => {
      thumb.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 100 }))
    })
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 200 })) // half the track, rightward
    })
    expect(getCombatPanX()).toBeGreaterThan(0)
    expect(getCombatPanX()).toBeLessThanOrEqual(limit)

    // Drag far past the positive edge — clamps at +limit.
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 100 + 10_000 }))
    })
    expect(getCombatPanX()).toBe(limit)

    // Drag far past the negative edge (relative to the ORIGINAL pointerdown, per `panXAfterDrag`'s
    // own contract) — clamps at -limit.
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 100 - 10_000 }))
    })
    expect(getCombatPanX()).toBe(-limit)

    act(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 100 - 10_000 }))
    })
  })

  it('←/→ arrow keys pan while mounted, clamped at the edges', () => {
    const limit = panLimitFor(arrangedForWidthTest(EXAMPLE_BATTLE_WIDE))
    mount(limit)
    expect(getCombatPanX()).toBe(0)

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    })
    expect(getCombatPanX()).toBeGreaterThan(0)

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    })
    expect(getCombatPanX()).toBeLessThan(0)

    for (let i = 0; i < 200; i++) {
      act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })))
    }
    expect(getCombatPanX()).toBe(-limit)
  })

  it('an unrelated key does not move panX', () => {
    const limit = panLimitFor(arrangedForWidthTest(EXAMPLE_BATTLE_WIDE))
    mount(limit)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    })
    expect(getCombatPanX()).toBe(0)
  })
})

describe('CombatPanRail — a limit that shrinks to 0 mid-battle removes the rail and re-centres panX', () => {
  it('re-rendering with limit=0 unmounts the rail and clamps the stored panX back to 0', () => {
    const wideLimit = panLimitFor(arrangedForWidthTest(EXAMPLE_BATTLE_WIDE))
    mount(wideLimit)
    setCombatPanX(wideLimit)
    expect(getCombatPanX()).toBe(wideLimit)

    act(() => {
      root!.render(<CombatPanRail limit={0} />)
    })
    expect(document.querySelector('.hud-combat-pan-rail')).toBeNull()
    expect(getCombatPanX()).toBe(0)
  })
})
