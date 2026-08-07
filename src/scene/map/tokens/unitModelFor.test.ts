/**
 * Regression coverage for the "parking→map drag always shows the default unit" bug: a WIRE id
 * (`terran_marine`) must resolve the SAME model as its bare form (`marine`), never the race
 * fallback that a raw, unstripped wire id would silently fall back to (`unitModelUrl`/
 * `unitModelScale` never throw on an unrecognized id — that's exactly how this bug hid: it
 * degraded to a default model instead of erroring).
 */
import { describe, expect, it } from 'vitest'
import { UNIT_MODEL_BY_RACE } from '../../../state/factions'
import { unitModelFor } from './unitModelFor'

describe('unitModelFor', () => {
  it('resolves a wire id to the SAME model as its bare form, not the race default', () => {
    const wire = unitModelFor('terran_marine', 'terran')
    const bare = unitModelFor('marine', 'terran')
    expect(wire).toEqual(bare)
    expect(wire.url).toBe('/assets/models/units/marine.obj')
    // The race default for terran IS marine.obj, so this alone wouldn't catch a raw pass-through
    // regression — the compound-name case below is the one that would fail loudly.
    expect(wire.url).not.toBe(UNIT_MODEL_BY_RACE.zerg)
  })

  it('resolves a wire id whose bare model clearly differs from the race default (loud failure case)', () => {
    // If a future regression re-introduces a raw pass-through (skipping wireUnitTypeToDefId),
    // this falls back to UNIT_MODEL_BY_RACE.terran ('marine.obj') instead — a wrong-but-plausible
    // result the compound-name check below catches unambiguously.
    const wire = unitModelFor('terran_siege_tank', 'terran')
    expect(wire.url).toBe('/assets/models/units/siegetank.obj')
    expect(wire.url).not.toBe(UNIT_MODEL_BY_RACE.terran)
    expect(wire.scale).toBe(1)

    const protoss = unitModelFor('protoss_high_templar', 'protoss')
    expect(protoss.url).toBe('/assets/models/units/hightemplar.obj')
    expect(protoss.url).not.toBe(UNIT_MODEL_BY_RACE.protoss)

    const zerg = unitModelFor('zerg_ultralisk', 'zerg')
    expect(zerg.url).toBe('/assets/models/units/ultralisk.obj')
    expect(zerg.scale).toBe(2)
    expect(zerg.url).not.toBe(UNIT_MODEL_BY_RACE.zerg)
  })

  it('resolves a per-unit scale multiplier through the wire id too, not just the url', () => {
    expect(unitModelFor('terran_vulture', 'terran').scale).toBe(0.5)
    expect(unitModelFor('vulture', 'terran').scale).toBe(0.5)
  })

  it('a bare id still resolves unchanged (mock-mode guarantee: no recognized race prefix, no-op)', () => {
    expect(unitModelFor('marine', 'terran')).toEqual({ url: '/assets/models/units/marine.obj', scale: 1 })
    expect(unitModelFor('zergling', 'zerg')).toEqual({ url: '/assets/models/units/zergling.obj', scale: 0.5 })
  })

  it('an undefined unitDefId falls back to the race representative, exactly like unitModelUrl/unitModelScale', () => {
    expect(unitModelFor(undefined, 'terran')).toEqual({ url: UNIT_MODEL_BY_RACE.terran, scale: 1 })
    expect(unitModelFor(undefined, 'protoss')).toEqual({ url: UNIT_MODEL_BY_RACE.protoss, scale: 1 })
  })

  it('never throws for an unrecognized id, falling back to the race default', () => {
    expect(unitModelFor('not-a-real-unit', 'zerg')).toEqual({ url: UNIT_MODEL_BY_RACE.zerg, scale: 1 })
  })
})

// ── Iteration 11, M7: the Event card unit gift's model list (doc ─────────────────────────────────
//    `.../iteration11/03-resolution-kinds/01-gainUnits.md`) ────────────────────────────────────────
// Appended block; nothing above is touched.
import { grantedUnitModelIds } from './unitModelFor'

describe('grantedUnitModelIds (iteration 11 M7)', () => {
  it('flattens by count, in printed order', () => {
    expect(
      grantedUnitModelIds([
        { unitDefId: 'terran_marine', count: 2 },
        { unitDefId: 'terran_siege_tank', count: 1 },
      ]),
    ).toEqual(['terran_marine', 'terran_marine', 'terran_siege_tank'])
  })

  it('keeps another race’s unit — a gift is not restricted to the player’s own roster', () => {
    // Scouting Party offers 2 Zerglings to a Terran player. The id is what decides the model; the
    // owner's race is only `unitModelUrl`'s fallback, which a known id never reaches.
    expect(grantedUnitModelIds([{ unitDefId: 'zerg_zergling', count: 2 }])).toEqual([
      'zerg_zergling',
      'zerg_zergling',
    ])
  })

  it('DROPS an id with no shipped model rather than falling back to the race representative', () => {
    // This is the whole point of the function, and the one place this gesture must not reuse
    // `unitModelUrl`'s fallback: drawing a race-representative silhouette would state a unit type
    // the card never printed (`06-open-questions.md` Q2 — never guess a unit type).
    expect(grantedUnitModelIds([{ unitDefId: 'terran_not_a_real_unit', count: 3 }])).toEqual([])
    expect(
      grantedUnitModelIds([
        { unitDefId: 'terran_not_a_real_unit', count: 1 },
        { unitDefId: 'protoss_zealot', count: 1 },
      ]),
    ).toEqual(['protoss_zealot'])
  })

  it('is empty for an empty branch — a label-only tile is a real, honest state', () => {
    expect(grantedUnitModelIds([])).toEqual([])
  })

  it('a zero or negative count contributes nothing rather than looping', () => {
    expect(grantedUnitModelIds([{ unitDefId: 'terran_marine', count: 0 }])).toEqual([])
    expect(grantedUnitModelIds([{ unitDefId: 'terran_marine', count: -1 }])).toEqual([])
  })
})
