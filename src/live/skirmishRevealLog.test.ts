/**
 * skirmishRevealLog.test.ts, the resolved-skirmish reveal read path.
 * 1. **The parser is total and validating.**
 * 2. **The window is battle-scoped and fails closed.**
 * 3. **⚠⚠ THE GUARD — the log is a read-only DISPLAY path.**
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { LoggedEvent } from 'sc-console/core'
import { cardId } from '../engine/types'
import {
  currentBattleSkirmishReveals,
  currentBattleLosses,
  currentBattleResult,
  currentBattleTrappedCloaks,
  parseRevealedSide,
  parseSkirmishCardsRevealed,
} from './skirmishRevealLog'

// ── payload builders ─────────────────────────────────────────────────────────

/** One `SideResult`, exactly as `OutboundJson` emits it (six keys, bare-scalar ids,
 *  `reinforcement: null` for an empty `Optional` — a present key, never an omitted one). */
function sideResult(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    standard: 47,
    reinforcement: null,
    reinforcementEligible: false,
    majorUsed: true,
    finalAttack: 5,
    finalHealth: 4,
    ...overrides,
  }
}

/** A whole `SkirmishCardsRevealed` event body — `@kind`-tagged (it IS a sealed-union variant),
 *  `skirmishIndex` a bare int, and NO `order` (redaction drops it, `RedactedEvent.java:696`). */
function revealEvent(
  skirmishIndex: number,
  attacker: Record<string, unknown> = sideResult(),
  defender: Record<string, unknown> = sideResult({ standard: 3, majorUsed: false }),
): Record<string, unknown> {
  return { '@kind': 'SkirmishCardsRevealed', skirmishIndex, attacker, defender }
}

let nextSeq = 1
function logged(event: Record<string, unknown>, seq = nextSeq++): LoggedEvent {
  return { seq, event, receivedAt: 0 } as unknown as LoggedEvent
}

/** `RedactedEvent.OrderTokenPlacedInBattle(planet, areaIndex, attacker, defender)` — the window's
 *  opening boundary (`EventRedactor.java:179-180`). Only its presence is read. */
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

function skirmishResolved(skirmishIndex: number, seq?: number): LoggedEvent {
  return logged(
    {
      '@kind': 'SkirmishResolved',
      skirmishIndex,
      returnedToTechnologyDeck: [],
      triggeredSplash: [],
    },
    seq,
  )
}

// ── 1. the parser ────────────────────────────────────────────────────────────

describe('parseRevealedSide — a total, validating parse of the wire SideResult', () => {
  it('parses the real six-component payload, ids unwrapped to bare scalars', () => {
    expect(
      parseRevealedSide(
        sideResult({
          standard: 47,
          reinforcement: 12,
          reinforcementEligible: true,
          majorUsed: true,
        }),
      ),
    ).toEqual({
      standard: cardId(47),
      reinforcement: cardId(12),
      reinforcementEligible: true,
      majorUsed: true,
      finalAttack: 5,
      finalHealth: 4,
    })
  })

  it('accepts `reinforcement: null` — an EMPTY Optional, which is an ordinary payload, not a fault', () => {
    const parsed = parseRevealedSide(sideResult({ reinforcement: null }))
    expect(parsed?.reinforcement).toBeNull()
    expect(parsed?.standard).toBe(cardId(47))
  })

  it('accepts card id 0 and final values of 0 — falsy but perfectly legal (no `??`/truthiness anywhere)', () => {
    const parsed = parseRevealedSide(
      sideResult({ standard: 0, reinforcement: 0, finalAttack: 0, finalHealth: 0 }),
    )
    expect(parsed).toEqual({
      standard: cardId(0),
      reinforcement: cardId(0),
      reinforcementEligible: false,
      majorUsed: true,
      finalAttack: 0,
      finalHealth: 0,
    })
  })

  it('rejects a NON-OBJECT outright, including null and an array', () => {
    for (const bad of [null, undefined, 7, 'SideResult', true, [], [sideResult()]]) {
      expect(parseRevealedSide(bad)).toBeNull()
    }
  })

  it('rejects an ABSENT `reinforcement` key — the codec always emits it, so absence means the shape moved', () => {
    const { reinforcement: _dropped, ...withoutKey } = sideResult()
    expect(parseRevealedSide(withoutKey)).toBeNull()
  })

  it.each([
    ['standard missing', { standard: undefined }],
    ['standard a string', { standard: '47' }],
    ['standard negative', { standard: -1 }],
    ['standard fractional', { standard: 4.5 }],
    ['standard NaN', { standard: Number.NaN }],
    ['standard Infinity', { standard: Number.POSITIVE_INFINITY }],
    ['reinforcement a string', { reinforcement: '12' }],
    ['reinforcement fractional', { reinforcement: 1.5 }],
    ['reinforcementEligible a string', { reinforcementEligible: 'true' }],
    ['reinforcementEligible missing', { reinforcementEligible: undefined }],
    ['majorUsed a number', { majorUsed: 1 }],
    ['majorUsed missing', { majorUsed: undefined }],
    ['finalAttack a string', { finalAttack: '5' }],
    ['finalAttack missing', { finalAttack: undefined }],
    ['finalAttack NaN', { finalAttack: Number.NaN }],
    ['finalHealth a string', { finalHealth: '4' }],
    ['finalHealth missing', { finalHealth: undefined }],
  ])(
    'rejects cleanly when %s — a wrong NUMBER is the failure mode this parser exists to prevent',
    (_label, override) => {
      expect(parseRevealedSide(sideResult(override))).toBeNull()
    },
  )

  it('is ALL-OR-NOTHING: a bad `finalAttack` rejects the whole side, it does not salvage `standard`', () => {
    // The point: if one component is not the type the record declares, this is not the record we
    // think it is, and `standard` cannot be trusted either. Rendering a card from a half-understood
    // payload is exactly the silently-wrong-value failure this file exists to prevent.
    expect(parseRevealedSide(sideResult({ standard: 47, finalAttack: 'lots' }))).toBeNull()
  })
})

describe('parseSkirmishCardsRevealed — total over any LoggedEvent', () => {
  it('parses a real reveal, both sides, on the ENGINE axis (attacker/defender, not viewer/opponent)', () => {
    const parsed = parseSkirmishCardsRevealed(
      logged(
        revealEvent(
          2,
          sideResult({ standard: 47, reinforcement: 12, reinforcementEligible: true }),
          sideResult({ standard: 3, majorUsed: false, finalAttack: 2, finalHealth: 2 }),
        ),
        99,
      ),
    )
    expect(parsed).not.toBeNull()
    expect(parsed?.seq).toBe(99)
    expect(parsed?.row).toBe(2)
    expect(parsed?.attacker.standard).toBe(cardId(47))
    expect(parsed?.attacker.reinforcement).toBe(cardId(12))
    expect(parsed?.defender.standard).toBe(cardId(3))
    expect(parsed?.defender.reinforcement).toBeNull()
    expect(parsed?.defender.majorUsed).toBe(false)
  })

  it('parses skirmishIndex 0 — the first row is not an absent row', () => {
    expect(parseSkirmishCardsRevealed(logged(revealEvent(0)))?.row).toBe(0)
  })

  it('rejects a DIFFERENT @kind, including the neighbouring battle events', () => {
    for (const other of [
      skirmishResolved(0),
      battleOpened(),
      battleConcluded(),
      logged({ '@kind': 'SkirmishTargetChoiceAwaited', skirmishIndex: 0, awaiting: ['ATTACKER'] }),
    ]) {
      expect(parseSkirmishCardsRevealed(other)).toBeNull()
    }
  })

  it.each([
    ['no @kind at all', { skirmishIndex: 0, attacker: sideResult(), defender: sideResult() }],
    [
      'skirmishIndex missing',
      { '@kind': 'SkirmishCardsRevealed', attacker: sideResult(), defender: sideResult() },
    ],
    ['skirmishIndex a string', revealEvent('2' as unknown as number)],
    ['skirmishIndex negative', revealEvent(-1)],
    ['skirmishIndex fractional', revealEvent(1.5)],
    [
      'attacker missing',
      { '@kind': 'SkirmishCardsRevealed', skirmishIndex: 0, defender: sideResult() },
    ],
    [
      'defender missing',
      { '@kind': 'SkirmishCardsRevealed', skirmishIndex: 0, attacker: sideResult() },
    ],
    ['attacker malformed', revealEvent(0, sideResult({ standard: null }))],
    ['defender malformed', revealEvent(0, sideResult(), sideResult({ majorUsed: 'yes' }))],
    ['attacker a scalar', revealEvent(0, 47 as unknown as Record<string, unknown>)],
  ])('rejects cleanly when %s, and never throws', (_label, event) => {
    expect(() => parseSkirmishCardsRevealed(logged(event as Record<string, unknown>))).not.toThrow()
    expect(parseSkirmishCardsRevealed(logged(event as Record<string, unknown>))).toBeNull()
  })

  it('rejects a malformed ENVELOPE (no event, non-object event) without throwing', () => {
    for (const bad of [
      { seq: 1, receivedAt: 0 },
      { seq: 1, event: null, receivedAt: 0 },
      { seq: 1, event: 'SkirmishCardsRevealed', receivedAt: 0 },
      { seq: 'one', event: revealEvent(0), receivedAt: 0 },
    ]) {
      expect(() => parseSkirmishCardsRevealed(bad as unknown as LoggedEvent)).not.toThrow()
      expect(parseSkirmishCardsRevealed(bad as unknown as LoggedEvent)).toBeNull()
    }
  })
})

// ── 2. the window ────────────────────────────────────────────────────────────

describe('currentBattleTrappedCloaks', () => {
  const trapped = (skirmishIndex: number, side: string, seq: number): LoggedEvent =>
    logged({ '@kind': 'CloakWithdrawalImpossible', skirmishIndex, side }, seq)

  it('names the skirmish sides of this battle only', () => {
    const keys = currentBattleTrappedCloaks([
      battleOpened(1),
      trapped(3, 'ATTACKER', 2),
      battleOpened(10),
      trapped(1, 'DEFENDER', 11),
    ])
    expect([...keys]).toEqual(['1:DEFENDER'])
  })
})

describe('currentBattleResult', () => {
  const ended = (outcome: string, seq: number): LoggedEvent =>
    logged({ '@kind': 'BattleOutcomeDetermined', outcome }, seq)

  it('is the last battle’s, and nothing while that is still open', () => {
    const first = [battleOpened(1), ended('MUTUAL_DESTRUCTION', 2)]
    expect(currentBattleResult([])).toBeNull()
    expect(currentBattleResult(first)).toBe('NOBODY')
    expect(currentBattleResult([...first, battleOpened(3)])).toBeNull()
    expect(currentBattleResult([...first, battleOpened(3), ended('BOTH_SURVIVE', 4)])).toBe(
      'DEFENDER',
    )
  })

  it('is known after a reload in the middle of the battle', () => {
    expect(currentBattleResult([ended('ATTACKER_WINS', 7)])).toBe('ATTACKER')
  })
})

describe('currentBattleSkirmishReveals — battle-scoped, and it FAILS CLOSED', () => {
  it('collects every reveal after the battle opened, keyed by row', () => {
    const reveals = currentBattleSkirmishReveals([
      battleOpened(10),
      logged(revealEvent(0), 11),
      skirmishResolved(0, 12),
      logged(revealEvent(1), 13),
      skirmishResolved(1, 14),
    ])
    expect([...reveals.keys()].sort()).toEqual([0, 1])
    expect(reveals.get(0)?.row).toBe(0)
    expect(reveals.get(1)?.seq).toBe(13)
  })

  it('⭐ reveals from a PREVIOUS battle do not leak into a new one', () => {
    const reveals = currentBattleSkirmishReveals([
      battleOpened(10),
      logged(revealEvent(0, sideResult({ standard: 900 })), 11),
      logged(revealEvent(1, sideResult({ standard: 901 })), 12),
      battleConcluded(13),
      battleOpened(20), // ← the new battle
      logged(revealEvent(0, sideResult({ standard: 5 })), 21),
    ])
    expect([...reveals.keys()]).toEqual([0])
    expect(reveals.get(0)?.attacker.standard).toBe(cardId(5)) // the NEW battle's card
    expect(reveals.get(1)).toBeUndefined()
  })

  it('⭐ a battle that has CONCLUDED keeps its reveals — the terminal latch still has a viewport to fill', () => {
    // The plan's windowing rule says "up to the matching BattleConcluded". The latch keeps
    // `<CombatViewport>` mounted past the conclude; blanking every card at exactly that moment
    // defeats the whole point of latching it.
    const reveals = currentBattleSkirmishReveals([
      battleOpened(10),
      logged(revealEvent(0), 11),
      skirmishResolved(0, 12),
      logged({ '@kind': 'BattleOutcomeDetermined', outcome: 'ATTACKER_WINS' }, 13),
      battleConcluded(14),
    ])
    expect(reveals.get(0)?.attacker.standard).toBe(cardId(47))
  })

  it('⭐ FAILS CLOSED: no OrderTokenPlacedInBattle in the tail (evicted by the 200 cap) ⇒ NO reveals', () => {
    // Under-showing is invisible — it is exactly today's behaviour. Showing a previous battle's
    // cards on the current battle's board is the leak the acceptance criteria forbid.
    const reveals = currentBattleSkirmishReveals([
      logged(revealEvent(0), 11),
      logged(revealEvent(1), 12),
      skirmishResolved(0, 13),
    ])
    expect(reveals.size).toBe(0)
  })

  it('an empty tail yields an empty map, and does not throw', () => {
    expect(currentBattleSkirmishReveals([]).size).toBe(0)
  })

  it('sorts by seq first — arrival order is NOT guaranteed (consoleStore merges POST + SSE)', () => {
    // Same tail, shuffled arrival order. A positional window is order-sensitive in a way "keep the
    // max" is not, which is why the sort is mandatory (orderRevealSignal.ts:160 states the rule).
    const shuffled = [
      logged(revealEvent(0, sideResult({ standard: 5 })), 21),
      battleOpened(10),
      logged(revealEvent(0, sideResult({ standard: 900 })), 11),
      battleOpened(20),
      battleConcluded(13),
    ]
    const reveals = currentBattleSkirmishReveals(shuffled)
    expect(reveals.get(0)?.attacker.standard).toBe(cardId(5))
  })

  it('LAST reveal wins for a row — a Cancel replacement can re-reveal the same skirmish', () => {
    // `continueSkirmishResolution` (BattleDecider.java:1229-1240) is shared by ResolveSkirmish's
    // straight-through path and its Cancel-replacement continuation, so one skirmish can emit
    // SkirmishCardsRevealed more than once; the newest reflects the final card set.
    const reveals = currentBattleSkirmishReveals([
      battleOpened(10),
      logged(revealEvent(0, sideResult({ standard: 47 })), 11),
      logged(
        {
          '@kind': 'CombatCardCanceled',
          skirmishIndex: 0,
          side: 'ATTACKER',
          slot: 'STANDARD',
          card: 47,
        },
        12,
      ),
      logged(revealEvent(0, sideResult({ standard: 88 })), 13),
    ])
    expect(reveals.get(0)?.attacker.standard).toBe(cardId(88))
  })

  it('a MALFORMED reveal is skipped, and does not take the well-formed ones down with it', () => {
    const reveals = currentBattleSkirmishReveals([
      battleOpened(10),
      logged(revealEvent(0), 11),
      logged(revealEvent(1, sideResult({ finalAttack: 'lots' })), 12), // malformed
      logged(revealEvent(2), 13),
    ])
    expect([...reveals.keys()].sort()).toEqual([0, 2])
    expect(reveals.get(1)).toBeUndefined() // never a wrong card — no card
  })

  it('ignores every unrelated event kind inside the window', () => {
    const reveals = currentBattleSkirmishReveals([
      battleOpened(10),
      logged({ '@kind': 'BattleStepAdvanced', step: 'RESOLVE_SKIRMISHES' }, 11),
      logged(
        {
          '@kind': 'StandardCardPlaced',
          player: 'p1',
          side: 'ATTACKER',
          skirmishIndex: 0,
          card: null,
          faceUp: false,
        },
        12,
      ),
      logged({ '@kind': 'UnitDestroyed', unit: 'u1' }, 13),
    ])
    expect(reveals.size).toBe(0)
  })

  it("does not mutate the caller's array (the seq sort works on a copy)", () => {
    const events = [logged(revealEvent(0), 11), battleOpened(10)]
    const before = events.map((e) => e.seq)
    currentBattleSkirmishReveals(events)
    expect(events.map((e) => e.seq)).toEqual(before)
  })
})

describe('currentBattleLosses', () => {
  const unit = (index: number) => ({ owner: 'p2', type: 'zerg_zergling', index })
  const key = (index: number) => `bu-p2|zerg_zergling|${index}`
  const over = { '@kind': 'OverUnitLimit' }
  const given = { '@kind': 'GivenUp', forNewUnits: false }
  const destroyed = (index: number, cause: unknown, seq: number) =>
    logged({ '@kind': 'UnitDestroyed', player: 'p2', unit: unit(index), cause }, seq)

  it('gives the reasons of the current battle, the newest first', () => {
    const losses = currentBattleLosses([
      destroyed(3, over, 9),
      battleOpened(10),
      destroyed(1, over, 11),
      destroyed(1, given, 12),
      battleConcluded(13),
    ])
    expect([...losses]).toEqual([[key(1), given]])
  })

  it('works without the opening, after a reload in the middle of a battle', () => {
    expect(currentBattleLosses([destroyed(1, over, 11)]).get(key(1))).toEqual(over)
  })

  it('has nothing from a server that gives no reasons', () => {
    expect(currentBattleLosses([battleOpened(10), destroyed(1, undefined, 11)]).size).toBe(0)
  })
})

// ── 3. ⚠⚠ THE GUARD ─────────────────────────────────────────────────────────

/**
 * The hookup guide §2.4 forbids a second writer of game state, and `live/liveWiring.ts` inherits
 * *"no client-side event folding"* wholesale.
 *
 * A comment cannot enforce that; a scan can.
 */
const LIVE_ROOT = dirname(fileURLToPath(import.meta.url))
const SRC_ROOT = resolve(LIVE_ROOT, '..')
const MODULE_PATH = join(LIVE_ROOT, 'skirmishRevealLog.ts')
/** What draws the battle: the board, its numbers, how it ended and the cards on the battlefield. */
const CONSUMERS = [
  'CombatCardSlots.tsx',
  'CombatCommands.tsx',
  'CombatMotion.tsx',
  'combatBoardModel.ts',
  'combatTask.ts',
  'useCombatBoard.ts',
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

describe('⚠⚠ THE GUARD — the battle log is a READ-ONLY DISPLAY path, never a second writer', () => {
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
      "the event log may feed the renderer and NOTHING else — see this block's header before adding a consumer",
    ).toEqual(CONSUMERS.map((f) => relative(SRC_ROOT, f)).sort())
  })

  it('⭐ specifically: no store, projection, gate, gesture or command builder imports it', () => {
    // Named explicitly (and so redundantly with the test above) so a failure says WHY, and so a
    // future rename of the renderer cannot silently widen the allowed set.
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
      expect(text.includes('skirmishRevealLog'), `${rel} must not read the battle log`).toBe(false)
    }
  })

  it('⭐ the module itself can reach no writer — its import list is a fixed allowlist', () => {
    const specs = importSpecifiers(readFileSync(MODULE_PATH, 'utf8')).sort()
    expect(specs).toEqual([
      '../console/consoleStore',
      '../engine/types',
      '../engine/types',
      './liveMode',
      './projection/projectBattle', // only for a unit's id
      'react',
      'sc-console/core',
    ])
  })

  it('⭐ the module writes to nothing — no setState, no getState, no store mutation at all', () => {
    const text = readFileSync(MODULE_PATH, 'utf8')
    // Comments in this file legitimately QUOTE `consoleStore.ts:245-253`'s guard, so strip block
    // comments and line comments before scanning for real calls.
    const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const forbidden of ['setState', 'getState', '.set(', 'useCombatStore', 'useLiveStore']) {
      // `.set(` would catch the local `Map.set` too, so exclude that one deliberately below.
      if (forbidden === '.set(') continue
      expect(code.includes(forbidden), `skirmishRevealLog.ts must not call ${forbidden}`).toBe(
        false,
      )
    }
    // The only `.set(` in the module is on a local `Map` built and returned by a pure function.
    const setCalls = [...code.matchAll(/(\w+)\.set\(/g)].map((m) => m[1])
    expect(setCalls.every((receiver) => receiver === 'result')).toBe(true)
  })

  it('lives inside the live import boundary (no scene/**, no hud/**, no console/** but consoleStore)', () => {
    // `importBoundary.test.ts` already enforces this for every `live/**` file and must pass
    // UNMODIFIED; asserted here too so this module's own test fails first with a clearer message.
    for (const spec of importSpecifiers(readFileSync(MODULE_PATH, 'utf8'))) {
      if (!spec.startsWith('.')) continue
      const top = relative(SRC_ROOT, resolve(LIVE_ROOT, spec)).split(sep)[0]
      expect(top).not.toBe('scene')
      expect(top).not.toBe('hud')
      if (top === 'console') expect(spec.endsWith('consoleStore')).toBe(true)
    }
  })
})
