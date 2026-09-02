import { describe, expect, it } from 'vitest'
import { buildMenuTree } from 'sc-console/core'
import type { Command, LabelCtx, MenuNode, OrderId, PlaceOrder } from 'sc-console/core'
import {
  currentLevel,
  editableAspects,
  initialMenuState,
  isRoot,
  leafOpensEditor,
  menuReducer,
  seatChangeForcesMenuRebuild,
} from './menuNav'
import { EMPTY_PAYMENT } from 'sc-console/core'

// Reuse the fixture shapes from ui-console/src/core/commands/grouping.test.ts.
function order(type: 'BUILD' | 'MOBILIZE', planet: string): PlaceOrder {
  return { '@type': 'PlaceOrder', player: 'player1', type, planet, special: false }
}

const ctx: LabelCtx = {}

// 2 order types x planets → a two-level drill-down (type → planet → leaves).
const orderCommands: Command[] = [
  order('BUILD', 'char'),
  order('BUILD', 'char'),
  order('BUILD', 'tarsonis'),
  order('MOBILIZE', 'aiur'),
]

function forces(route: number, areas: number[]): Command {
  return { '@type': 'PlaceStartingForces', player: 'player1', unitAreaIndexes: areas, transportRoute: route }
}

function open(root: MenuNode[], seq: number | undefined = 0) {
  return menuReducer(initialMenuState(), { type: 'open', root, seq })
}

describe('menuReducer — push / pop navigation', () => {
  it('opens at the root and reports it', () => {
    const state = open(buildMenuTree(orderCommands, ctx))
    expect(isRoot(state)).toBe(true)
    expect(currentLevel(state).every((n) => n.kind === 'group')).toBe(true)
    expect(state.builtAtSeq).toBe(0)
  })

  it('pushes into a group and pops back out', () => {
    let state = open(buildMenuTree(orderCommands, ctx))
    const buildIndex = currentLevel(state).findIndex((n) => n.kind === 'group' && n.label === 'BUILD')
    expect(buildIndex).toBeGreaterThanOrEqual(0)

    state = menuReducer(state, { type: 'push', index: buildIndex })
    expect(isRoot(state)).toBe(false)
    expect(state.path).toEqual(['BUILD'])
    // Under BUILD: two planet groups (char, tarsonis).
    expect(currentLevel(state).map((n) => n.label).sort()).toEqual(['char', 'tarsonis'])

    state = menuReducer(state, { type: 'pop' })
    expect(isRoot(state)).toBe(true)
    expect(state.path).toEqual([])
  })

  it('pop at the root is a no-op', () => {
    const state = open(buildMenuTree(orderCommands, ctx))
    expect(menuReducer(state, { type: 'pop' })).toBe(state)
  })

  it('pushing a leaf index does nothing (leaves are confirmed, not entered)', () => {
    // Drill BUILD → char, where the children are leaves.
    let state = open(buildMenuTree(orderCommands, ctx))
    state = menuReducer(state, { type: 'push', index: currentLevel(state).findIndex((n) => n.label === 'BUILD') })
    state = menuReducer(state, { type: 'push', index: currentLevel(state).findIndex((n) => n.label === 'char') })
    const leaves = currentLevel(state)
    expect(leaves.every((n) => n.kind === 'leaf')).toBe(true)
    const before = state
    expect(menuReducer(state, { type: 'push', index: 0 })).toBe(before)
  })
})

describe('leafOpensEditor — collapsed-leaf detection', () => {
  it('is true for a collapsed combinatorial (starting-forces) leaf', () => {
    // Many variants on one route collapse to a single editor-backed leaf.
    const variants: Command[] = [forces(0, [0, 0]), forces(0, [0, 1]), forces(0, [1, 0])]
    const tree = buildMenuTree(variants, ctx)
    // Single @type + single route → drills straight to the collapsed leaf.
    const leaf = tree[0]
    expect(leaf?.kind).toBe('leaf')
    if (leaf?.kind !== 'leaf') throw new Error('expected leaf')
    expect(leaf.collapsedCount).toBe(3)
    expect(leafOpensEditor(leaf)).toBe(true)
  })

  it('is false for a plain leaf', () => {
    const tree = buildMenuTree([order('BUILD', 'char')], ctx)
    const leaf = tree[0]!
    expect(leaf.kind).toBe('leaf')
    expect(leafOpensEditor(leaf)).toBe(false)
  })
})

describe('menuReducer — stale rebuild preserves the path where it still exists', () => {
  it('re-walks the same group labels through a fresh tree', () => {
    let state = open(buildMenuTree(orderCommands, ctx), 5)
    state = menuReducer(state, { type: 'push', index: currentLevel(state).findIndex((n) => n.label === 'BUILD') })
    expect(state.path).toEqual(['BUILD'])

    // Another seat acted: BUILD gained a third planet; MOBILIZE stays (so the type level — and
    // thus the 'BUILD' group the path names — survives the rebuild).
    const fresh: Command[] = [
      order('BUILD', 'char'),
      order('BUILD', 'tarsonis'),
      order('BUILD', 'aiur'),
      order('MOBILIZE', 'aiur'),
    ]
    state = menuReducer(state, { type: 'rebuild', root: buildMenuTree(fresh, ctx), seq: 9 })

    expect(state.builtAtSeq).toBe(9)
    expect(state.pathTruncated).toBe(false)
    expect(state.path).toEqual(['BUILD'])
    // Still inside BUILD, now showing three planet groups.
    expect(currentLevel(state).map((n) => n.label).sort()).toEqual(['aiur', 'char', 'tarsonis'])
  })

  it('truncates the path to the deepest surviving prefix and flags it', () => {
    let state = open(buildMenuTree(orderCommands, ctx), 1)
    state = menuReducer(state, { type: 'push', index: currentLevel(state).findIndex((n) => n.label === 'BUILD') })
    state = menuReducer(state, { type: 'push', index: currentLevel(state).findIndex((n) => n.label === 'char') })
    expect(state.path).toEqual(['BUILD', 'char'])

    // BUILD survives but its 'char' planet vanished → path truncates to ['BUILD'].
    const fresh: Command[] = [order('BUILD', 'tarsonis'), order('MOBILIZE', 'aiur')]
    state = menuReducer(state, { type: 'rebuild', root: buildMenuTree(fresh, ctx), seq: 4 })

    expect(state.path).toEqual(['BUILD'])
    expect(state.pathTruncated).toBe(true)
    expect(currentLevel(state).every((n) => n.kind === 'leaf')).toBe(true)
  })

  it('resets to the root when the whole path is gone', () => {
    let state = open(buildMenuTree(orderCommands, ctx), 1)
    state = menuReducer(state, { type: 'push', index: currentLevel(state).findIndex((n) => n.label === 'BUILD') })

    // Entirely different legal set — no 'BUILD' group survives.
    const fresh: Command[] = [{ '@type': 'DeclineEventCards', player: 'player1' }]
    state = menuReducer(state, { type: 'rebuild', root: buildMenuTree(fresh, ctx), seq: 7 })

    expect(state.path).toEqual([])
    expect(state.pathTruncated).toBe(true)
    expect(isRoot(state)).toBe(true)
  })
})

describe('editableAspects', () => {
  it('reports the payment aspect for a build command', () => {
    expect(editableAspects({ '@type': 'BuildWorkers' } as unknown as Command)).toEqual(['payment'])
  })

  it('reports the areaList aspect for starting forces', () => {
    expect(editableAspects(forces(0, [0]))).toEqual(['areaList'])
  })

  it('is empty for a non-editable command', () => {
    expect(editableAspects({ '@type': 'DeclineEventCards' } as unknown as Command)).toEqual([])
  })
})

describe('seatChangeForcesMenuRebuild', () => {
  // The Actions tab used to keep showing the previous seat's commands after a seat switch, because
  // DoMenu only re-fetched on a `lastSeq` advance — which a seat switch does not cause.
  it('forces a rebuild when the seat changes under an open menu', () => {
    expect(seatChangeForcesMenuRebuild('player1', 'player2', true)).toBe(true)
  })

  it('does not rebuild when the menu is on the idle open-button (nothing shown yet)', () => {
    expect(seatChangeForcesMenuRebuild('player1', 'player2', false)).toBe(false)
  })

  it('does not rebuild when the seat did not actually change', () => {
    expect(seatChangeForcesMenuRebuild('player2', 'player2', true)).toBe(false)
  })

  it('does not rebuild when the new seat is null (disconnect/no active seat)', () => {
    expect(seatChangeForcesMenuRebuild('player1', null, true)).toBe(false)
  })

  it('forces a rebuild on the FIRST seat becoming active under an open menu', () => {
    expect(seatChangeForcesMenuRebuild(null, 'player1', true)).toBe(true)
  })
})

// M9's 8 new combat-ability commands (Steps 2/7/8/Mobilize's Recall) — proves the menu tree
// builds leaves for every one of them with zero new client rulebook (they flow through the
// same generic `COMMAND_SPECS`/`buildMenuTree` dispatch every other command uses), and that
// `UseStartOfBattleAbility` — the one payment-bearing new command — is the only one of the
// eight that declares an editable aspect (routing it to `PaymentEditor` via `editorFor`).
describe('M9 combat-ability commands — menu tree + editable aspects', () => {
  const battleOrder: OrderId = { owner: 'player1', type: 'MOBILIZE', special: false, index: 0 }

  const m9Commands: Command[] = [
    { '@type': 'PassStartOfBattleAbilities', player: 'player1', order: battleOrder },
    {
      '@type': 'UseStartOfBattleAbility',
      player: 'player1',
      order: battleOrder,
      ability: 7,
      payment: EMPTY_PAYMENT,
    },
    { '@type': 'UseConsume', player: 'player1', order: battleOrder, ability: 7, unitToDestroy: null },
    {
      '@type': 'WithdrawCloakedUnit',
      player: 'player1',
      order: battleOrder,
      skirmishIndex: 0,
      destAreaIndex: 1,
    },
    {
      '@type': 'DeclineCloakWithdrawal',
      player: 'player1',
      order: battleOrder,
      skirmishIndex: 0,
    },
    {
      '@type': 'ChooseEndOfDestroyUnitsCasualty',
      player: 'player1',
      order: battleOrder,
      skirmishIndex: 0,
      target: { owner: 'player2', type: 'zerg_zergling', index: 1 },
    },
    {
      '@type': 'UseRecall',
      player: 'player1',
      order: battleOrder,
      unit: { owner: 'player1', type: 'protoss_arbiter', index: 1 },
      destAreaIndex: 0,
    },
    {
      '@type': 'ChooseSplashCasualty',
      player: 'player1',
      order: battleOrder,
      target: { owner: 'player1', type: 'terran_marine', index: 2 },
    },
  ]

  it('builds a menu tree — one type per leaf (each has exactly one candidate here) — without throwing', () => {
    // Iteration 5 (Stream 3, doc 03 §5.3) deliberately changed `buildMenuTree`'s top-level
    // grouping: a command type with exactly ONE legal candidate now hoists straight to a
    // top-level LEAF instead of a one-child GROUP — `decline event cards (1)` → enter →
    // `decline event cards` was two keystrokes for no information lost, and it's what keeps
    // `DeclineEventCards` maximally visible per doc 03 §5.3 (it's refused with
    // `EndDrawsNearCardMustBePlayedFirst` exactly when a user needs to see why it's missing, and a
    // leaf is the most visible form of that). Every one of these 8 M9 combat-ability types has
    // exactly one candidate in `m9Commands`, so every top-level node here is a LEAF, not a group —
    // this pins that behavior instead of the pre-iteration-5 "always wrap in a group" shape.
    const root = buildMenuTree(m9Commands, ctx)
    expect(root).toHaveLength(m9Commands.length)
    expect(root.every((n) => n.kind === 'leaf')).toBe(true)

    const seenTypes = new Set<string>()
    for (const node of root) {
      if (node.kind !== 'leaf') continue
      seenTypes.add(node.command['@type'])
    }
    expect(seenTypes).toEqual(new Set(m9Commands.map((c) => c['@type'])))
  })

  it('reports the payment aspect only for UseStartOfBattleAbility', () => {
    for (const command of m9Commands) {
      const aspects = editableAspects(command)
      if (command['@type'] === 'UseStartOfBattleAbility') {
        expect(aspects).toEqual(['payment'])
      } else {
        expect(aspects).toEqual([])
      }
    }
  })

  it('none of the 8 open an editor as a collapsed leaf (no combinatorial list aspect)', () => {
    // Every top-level node is now a plain leaf (see the hoisting test above) — none of them carry
    // `collapsedCount`, since none of these 8 types declares a collapsible editable aspect.
    const root = buildMenuTree(m9Commands, ctx)
    expect(root.length).toBeGreaterThan(0)
    for (const node of root) {
      expect(node.kind).toBe('leaf')
      expect(leafOpensEditor(node)).toBe(false)
    }
  })
})
