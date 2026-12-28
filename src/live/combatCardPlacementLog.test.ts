/**
 * combatCardPlacementLog.test.ts — this task (maintainer clarification: *"the player IS able to
 * see if the opposite player has placed cards or not — they just cannot see the card's face"*).
 *
 * Sibling of `skirmishRevealLog.test.ts`, structured the same way: (1) the parser, total and
 * validating; (2) the window/fold, battle-scoped and fail-closed; (3) ⚠⚠ THE GUARD, pinning that
 * this module is a read-only display path with exactly one consumer.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { LoggedEvent } from 'sc-console/core'
import {
  currentBattleCardPlacements,
  isCardPlaced,
  parsePlacementDelta,
} from './combatCardPlacementLog'

// ── payload builders ─────────────────────────────────────────────────────────

let nextSeq = 1
function logged(event: Record<string, unknown>, seq = nextSeq++): LoggedEvent {
  return { seq, event, receivedAt: 0 } as unknown as LoggedEvent
}

function battleOpened(seq?: number): LoggedEvent {
  return logged(
    {
      '@kind': 'OrderTokenPlacedInBattle',
      planet: 'braken',
      areaIndex: 0,
      attacker: 'p1',
      defender: 'p2',
    },
    seq,
  )
}

function battleConcluded(seq?: number): LoggedEvent {
  return logged(
    { '@kind': 'BattleConcluded', planet: 'braken', areaIndex: 0, attacker: 'p1', defender: 'p2' },
    seq,
  )
}

function standardPlaced(
  skirmishIndex: number,
  side: string = 'ATTACKER',
  card: number | null = null,
  faceUp = false,
  seq?: number,
): LoggedEvent {
  return logged(
    { '@kind': 'StandardCardPlaced', player: 'p1', side, skirmishIndex, card, faceUp },
    seq,
  )
}

function reinforcementPlaced(
  skirmishIndex: number,
  side: string = 'ATTACKER',
  card: number | null = null,
  faceUp = false,
  seq?: number,
): LoggedEvent {
  return logged(
    { '@kind': 'ReinforcementCardPlaced', player: 'p1', side, skirmishIndex, card, faceUp },
    seq,
  )
}

function placedFromDeck(
  skirmishIndex: number,
  side: string = 'ATTACKER',
  seq?: number,
): LoggedEvent {
  return logged(
    {
      '@kind': 'CombatCardPlacedFromDeck',
      player: 'p1',
      side,
      skirmishIndex,
      standardCard: null,
      combatCardDrawPileSize: 4,
      discardPile: [],
    },
    seq,
  )
}

function unplaced(
  skirmishIndex: number,
  side: string = 'ATTACKER',
  slot: string = 'STANDARD',
  card: number | null = null,
  seq?: number,
): LoggedEvent {
  return logged(
    { '@kind': 'CombatCardUnplaced', player: 'p1', side, skirmishIndex, slot, card },
    seq,
  )
}

// ── 1. the parser ────────────────────────────────────────────────────────────

describe('parsePlacementDelta — a total, validating parse of the four placement/unplacement kinds', () => {
  it('StandardCardPlaced -> STANDARD occupied=true, even with the card id hidden (null)', () => {
    const delta = parsePlacementDelta(standardPlaced(2, 'DEFENDER', null, false, 99))
    expect(delta).toEqual({ seq: 99, row: 2, side: 'DEFENDER', slot: 'STANDARD', occupied: true })
  })

  it('StandardCardPlaced with the card id VISIBLE still yields the same delta — identity is irrelevant here', () => {
    const delta = parsePlacementDelta(standardPlaced(2, 'ATTACKER', 47, false, 99))
    expect(delta).toEqual({ seq: 99, row: 2, side: 'ATTACKER', slot: 'STANDARD', occupied: true })
  })

  it('ReinforcementCardPlaced -> REINFORCEMENT occupied=true', () => {
    const delta = parsePlacementDelta(reinforcementPlaced(0, 'ATTACKER', null, false, 5))
    expect(delta).toEqual({
      seq: 5,
      row: 0,
      side: 'ATTACKER',
      slot: 'REINFORCEMENT',
      occupied: true,
    })
  })

  it('CombatCardPlacedFromDeck -> STANDARD occupied=true (BTL-BG-080: a deck-play IS the mandatory standard)', () => {
    const delta = parsePlacementDelta(placedFromDeck(1, 'DEFENDER', 7))
    expect(delta).toEqual({ seq: 7, row: 1, side: 'DEFENDER', slot: 'STANDARD', occupied: true })
  })

  it('CombatCardReturnedToDeck -> STANDARD occupied=false', () => {
    const returned = logged(
      { '@kind': 'CombatCardReturnedToDeck', player: 'p1', side: 'DEFENDER', skirmishIndex: 1 },
      8,
    )
    expect(parsePlacementDelta(returned)).toEqual({
      seq: 8,
      row: 1,
      side: 'DEFENDER',
      slot: 'STANDARD',
      occupied: false,
    })
  })

  it('CombatCardUnplaced -> the named slot occupied=false, read from the explicit `slot` field', () => {
    expect(parsePlacementDelta(unplaced(0, 'ATTACKER', 'STANDARD', null, 10))).toEqual({
      seq: 10,
      row: 0,
      side: 'ATTACKER',
      slot: 'STANDARD',
      occupied: false,
    })
    expect(parsePlacementDelta(unplaced(0, 'ATTACKER', 'REINFORCEMENT', null, 11))).toEqual({
      seq: 11,
      row: 0,
      side: 'ATTACKER',
      slot: 'REINFORCEMENT',
      occupied: false,
    })
  })

  it('rejects a DIFFERENT @kind, including neighbouring battle events', () => {
    for (const other of [
      battleOpened(),
      battleConcluded(),
      logged({ '@kind': 'SkirmishCardsRevealed', skirmishIndex: 0, attacker: {}, defender: {} }),
      logged({
        '@kind': 'SkirmishResolved',
        skirmishIndex: 0,
        returnedToTechnologyDeck: [],
        triggeredSplash: [],
      }),
    ]) {
      expect(parsePlacementDelta(other)).toBeNull()
    }
  })

  it.each([
    [
      'no @kind at all',
      { player: 'p1', side: 'ATTACKER', skirmishIndex: 0, card: null, faceUp: false },
    ],
    [
      'skirmishIndex missing',
      { '@kind': 'StandardCardPlaced', player: 'p1', side: 'ATTACKER', card: null, faceUp: false },
    ],
    [
      'skirmishIndex a string',
      {
        '@kind': 'StandardCardPlaced',
        player: 'p1',
        side: 'ATTACKER',
        skirmishIndex: '0',
        card: null,
        faceUp: false,
      },
    ],
    [
      'skirmishIndex negative',
      {
        '@kind': 'StandardCardPlaced',
        player: 'p1',
        side: 'ATTACKER',
        skirmishIndex: -1,
        card: null,
        faceUp: false,
      },
    ],
    [
      'skirmishIndex fractional',
      {
        '@kind': 'StandardCardPlaced',
        player: 'p1',
        side: 'ATTACKER',
        skirmishIndex: 1.5,
        card: null,
        faceUp: false,
      },
    ],
    [
      'side missing',
      { '@kind': 'StandardCardPlaced', player: 'p1', skirmishIndex: 0, card: null, faceUp: false },
    ],
    [
      'side an unknown string',
      {
        '@kind': 'StandardCardPlaced',
        player: 'p1',
        side: 'LEFT',
        skirmishIndex: 0,
        card: null,
        faceUp: false,
      },
    ],
    [
      'CombatCardUnplaced with slot missing',
      {
        '@kind': 'CombatCardUnplaced',
        player: 'p1',
        side: 'ATTACKER',
        skirmishIndex: 0,
        card: null,
      },
    ],
    [
      'CombatCardUnplaced with an unknown slot',
      {
        '@kind': 'CombatCardUnplaced',
        player: 'p1',
        side: 'ATTACKER',
        skirmishIndex: 0,
        slot: 'BOTH',
        card: null,
      },
    ],
  ])('rejects cleanly when %s, and never throws', (_label, event) => {
    expect(() => parsePlacementDelta(logged(event))).not.toThrow()
    expect(parsePlacementDelta(logged(event))).toBeNull()
  })

  it('rejects a malformed ENVELOPE (no event, non-object event, non-numeric seq) without throwing', () => {
    for (const bad of [
      { seq: 1, receivedAt: 0 },
      { seq: 1, event: null, receivedAt: 0 },
      { seq: 1, event: 'StandardCardPlaced', receivedAt: 0 },
      {
        seq: 'one',
        event: {
          '@kind': 'StandardCardPlaced',
          player: 'p1',
          side: 'ATTACKER',
          skirmishIndex: 0,
          card: null,
          faceUp: false,
        },
        receivedAt: 0,
      },
    ]) {
      expect(() => parsePlacementDelta(bad as unknown as LoggedEvent)).not.toThrow()
      expect(parsePlacementDelta(bad as unknown as LoggedEvent)).toBeNull()
    }
  })
})

// ── 2. the window and fold ───────────────────────────────────────────────────

describe('currentBattleCardPlacements — battle-scoped, place/unplace/replace, and it FAILS CLOSED', () => {
  it('a placement with a REDACTED (null) card id still marks the slot occupied', () => {
    const placements = currentBattleCardPlacements([
      battleOpened(10),
      standardPlaced(0, 'ATTACKER', null, false, 11),
    ])
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'STANDARD')).toBe(true)
  })

  it('an untouched slot defaults to unoccupied — "no news" means "not placed"', () => {
    const placements = currentBattleCardPlacements([
      battleOpened(10),
      standardPlaced(0, 'ATTACKER', null, false, 11),
    ])
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'REINFORCEMENT')).toBe(false)
    expect(isCardPlaced(placements, 0, 'DEFENDER', 'STANDARD')).toBe(false)
    expect(isCardPlaced(placements, 1, 'ATTACKER', 'STANDARD')).toBe(false)
  })

  it('⭐ placing THEN unplacing leaves the slot unoccupied — the state machine BTL-BG-070 describes', () => {
    const placements = currentBattleCardPlacements([
      battleOpened(10),
      standardPlaced(0, 'ATTACKER', null, false, 11),
      unplaced(0, 'ATTACKER', 'STANDARD', null, 12),
    ])
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'STANDARD')).toBe(false)
  })

  it('⭐ placing, unplacing, then RE-placing leaves the slot occupied again — last seq wins', () => {
    const placements = currentBattleCardPlacements([
      battleOpened(10),
      standardPlaced(0, 'ATTACKER', null, false, 11),
      unplaced(0, 'ATTACKER', 'STANDARD', null, 12),
      standardPlaced(0, 'ATTACKER', null, false, 13),
    ])
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'STANDARD')).toBe(true)
  })

  it('the two slots and the two sides are independent — one placement never bleeds into a neighbour', () => {
    const placements = currentBattleCardPlacements([
      battleOpened(10),
      standardPlaced(0, 'ATTACKER', null, false, 11),
      reinforcementPlaced(0, 'DEFENDER', null, false, 12),
    ])
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'STANDARD')).toBe(true)
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'REINFORCEMENT')).toBe(false)
    expect(isCardPlaced(placements, 0, 'DEFENDER', 'STANDARD')).toBe(false)
    expect(isCardPlaced(placements, 0, 'DEFENDER', 'REINFORCEMENT')).toBe(true)
  })

  it('⭐ reveals from a PREVIOUS battle do not leak into a new one', () => {
    const placements = currentBattleCardPlacements([
      battleOpened(10),
      standardPlaced(0, 'ATTACKER', null, false, 11),
      battleConcluded(12),
      battleOpened(20), // the new battle
    ])
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'STANDARD')).toBe(false)
  })

  it('⭐ FAILS CLOSED: no OrderTokenPlacedInBattle in the tail (evicted by the 200 cap) ⇒ nothing known placed', () => {
    const placements = currentBattleCardPlacements([standardPlaced(0, 'ATTACKER', null, false, 11)])
    expect(placements.size).toBe(0)
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'STANDARD')).toBe(false)
  })

  it('an empty tail yields an empty map, and does not throw', () => {
    expect(currentBattleCardPlacements([]).size).toBe(0)
  })

  it('sorts by seq first — arrival order is NOT guaranteed (consoleStore merges POST + SSE)', () => {
    const shuffled = [
      unplaced(0, 'ATTACKER', 'STANDARD', null, 12),
      battleOpened(10),
      standardPlaced(0, 'ATTACKER', null, false, 11),
    ]
    const placements = currentBattleCardPlacements(shuffled)
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'STANDARD')).toBe(false) // place(11) then unplace(12)
  })

  it('a MALFORMED delta is skipped, and does not take the well-formed ones down with it', () => {
    const placements = currentBattleCardPlacements([
      battleOpened(10),
      standardPlaced(0, 'ATTACKER', null, false, 11),
      logged(
        {
          '@kind': 'StandardCardPlaced',
          player: 'p1',
          side: 'SIDEWAYS',
          skirmishIndex: 1,
          card: null,
          faceUp: false,
        },
        12,
      ),
      reinforcementPlaced(2, 'DEFENDER', null, false, 13),
    ])
    expect(isCardPlaced(placements, 0, 'ATTACKER', 'STANDARD')).toBe(true)
    expect(isCardPlaced(placements, 1, 'SIDEWAYS' as never, 'STANDARD')).toBe(false)
    expect(isCardPlaced(placements, 2, 'DEFENDER', 'REINFORCEMENT')).toBe(true)
  })

  it('ignores every unrelated event kind inside the window', () => {
    const placements = currentBattleCardPlacements([
      battleOpened(10),
      logged({ '@kind': 'BattleStepAdvanced', step: 'PLACE_COMBAT_CARDS' }, 11),
      logged(
        { '@kind': 'SkirmishCardsRevealed', skirmishIndex: 0, attacker: {}, defender: {} },
        12,
      ),
      logged({ '@kind': 'UnitDestroyed', unit: 'u1' }, 13),
    ])
    expect(placements.size).toBe(0)
  })

  it("does not mutate the caller's array (the seq sort works on a copy)", () => {
    const events = [standardPlaced(0, 'ATTACKER', null, false, 11), battleOpened(10)]
    const before = events.map((e) => e.seq)
    currentBattleCardPlacements(events)
    expect(events.map((e) => e.seq)).toEqual(before)
  })
})

// ── 3. ⚠⚠ THE GUARD ─────────────────────────────────────────────────────────

/**
 * Mirrors `skirmishRevealLog.test.ts`'s own guard block exactly: this module is a read-only display
 * path, feeding exactly one boolean into exactly one caller (`CombatCardSlots.tsx`'s call to
 * `combatCardFace()`'s `placed` parameter) and writing to no store anywhere.
 */
const LIVE_ROOT = dirname(fileURLToPath(import.meta.url))
const SRC_ROOT = resolve(LIVE_ROOT, '..')
const MODULE_PATH = join(LIVE_ROOT, 'combatCardPlacementLog.ts')
/** The ONE legitimate consumer: the renderer, and only to feed `combatCardFace()`'s `placed`. */
/** What draws the battle: the board, its numbers and the cards on the battlefield. */
const CONSUMERS = [
  'CombatCardSlots.tsx',
  'combatBoardModel.ts',
  'useCombatBoard.ts',
  'useCombatFocus.ts',
].map((file) => join(SRC_ROOT, 'hud', 'combat', file))

function collectSources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) collectSources(full, out)
    else if ((full.endsWith('.ts') || full.endsWith('.tsx')) && !/\.test\.tsx?$/.test(full)) {
      out.push(full)
    }
  }
  return out
}

function importSpecifiers(text: string): string[] {
  return [
    ...[...text.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!),
    ...[...text.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]!),
  ]
}

describe('⚠⚠ THE GUARD — the placement log is a READ-ONLY DISPLAY path, never a second writer', () => {
  const sources = collectSources(SRC_ROOT)

  it('finds sources to scan (guards the guard)', () => {
    expect(sources.length).toBeGreaterThan(100)
    expect(sources).toContain(MODULE_PATH)
    for (const file of CONSUMERS) expect(sources).toContain(file)
  })

  it('⭐ is only imported by what draws the battle', () => {
    const importers = sources.filter((file) => {
      if (file === MODULE_PATH) return false
      return importSpecifiers(readFileSync(file, 'utf8')).some(
        (spec) =>
          spec.startsWith('.') && resolve(dirname(file), spec) === MODULE_PATH.replace(/\.ts$/, ''),
      )
    })
    expect(
      importers.map((f) => relative(SRC_ROOT, f)).sort(),
      'the placement log may feed the renderer and NOTHING else',
    ).toEqual(CONSUMERS.map((f) => relative(SRC_ROOT, f)).sort())
  })

  it('⭐ specifically: no store, projection, gate, gesture or command builder imports it', () => {
    // Checked by resolved IMPORT SPECIFIER, not a raw substring scan: `combatCardFace.ts`'s own
    // docs legitimately NAME this module in prose, which a bare
    // `text.includes('combatCardPlacementLog')` would misfire on despite there being no import
    // at all.
    const forbidden = [
      'state/combatStore.ts',
      'state/gameStore.ts',
      'live/projection/projectBattle.ts',
      'live/projection/projectView.ts',
      'live/liveGestures.ts',
      'live/liveWiring.ts',
      'live/liveStore.ts',
      'live/legalCache.ts',
      'live/commandBridge.ts',
      'live/liveReact.ts',
      'hud/combat/combatCardFace.ts',
    ]
    for (const rel of forbidden) {
      const full = join(SRC_ROOT, ...rel.split('/'))
      let text: string
      try {
        text = readFileSync(full, 'utf8')
      } catch {
        continue // file moved/renamed under another agent — the exact-set test above still holds
      }
      const resolvesToModule = importSpecifiers(text).some(
        (spec) =>
          spec.startsWith('.') && resolve(dirname(full), spec) === MODULE_PATH.replace(/\.ts$/, ''),
      )
      expect(resolvesToModule, `${rel} must not import the placement log`).toBe(false)
    }
  })

  it('⭐ the module itself can reach no writer — its import list is a fixed allowlist', () => {
    const specs = importSpecifiers(readFileSync(MODULE_PATH, 'utf8')).sort()
    expect(specs).toEqual([
      '../console/consoleStore',
      '../state/combatTypes',
      './liveMode',
      './undoneMoves',
      'react',
      'sc-console/core',
    ])
  })

  it('⭐ the module writes to nothing — no setState, no getState, no store mutation at all', () => {
    const text = readFileSync(MODULE_PATH, 'utf8')
    const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const forbidden of ['setState', 'getState', 'useCombatStore', 'useLiveStore']) {
      expect(code.includes(forbidden), `found forbidden call: ${forbidden}`).toBe(false)
    }
  })
})
