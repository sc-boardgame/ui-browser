/**
 * `unitModelUrl` resolution + a file-existence tie-in: for EVERY def id in
 * `KNOWN_UNIT_MODEL_DEFS` we assert the corresponding `public/assets/models/units/<id>.obj`
 * exists on disk and is real geometry (contains a `v ` line and an `f ` line), so the
 * registry (`unitModels.ts`) and the files actually copied by `prep-assets.mjs` can never
 * silently drift apart. Mirrors `scripts/unitModels.test.ts`'s existing file-existence pattern.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { UNIT_MODEL_BY_RACE } from '../../../state/factions'
import { UNIT_FOOTPRINT_BASE_RADIUS } from '../../sceneConstants'
import {
  KNOWN_UNIT_MODEL_DEFS,
  UNIT_MODEL_DEFS,
  unitFootprintRadius,
  unitModelScale,
  unitModelUrl,
} from './unitModels'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PUBLIC_ASSETS = resolve(__dirname, '..', '..', '..', '..', 'public', 'assets')

describe('unitModelUrl', () => {
  it('resolves a known def id to its own model url, regardless of owner race', () => {
    expect(unitModelUrl('siegetank', 'terran')).toBe('/assets/models/units/siegetank.obj')
    expect(unitModelUrl('dragoon', 'protoss')).toBe('/assets/models/units/dragoon.obj')
    expect(unitModelUrl('hydralisk', 'zerg')).toBe('/assets/models/units/hydralisk.obj')
    expect(unitModelUrl('carrier', 'protoss')).toBe('/assets/models/units/carrier.obj')
    expect(unitModelUrl('ultralisk', 'zerg')).toBe('/assets/models/units/ultralisk.obj')
  })

  it('falls back to the race representative when unitDefId is undefined', () => {
    expect(unitModelUrl(undefined, 'terran')).toBe(UNIT_MODEL_BY_RACE.terran)
    expect(unitModelUrl(undefined, 'protoss')).toBe(UNIT_MODEL_BY_RACE.protoss)
    expect(unitModelUrl(undefined, 'zerg')).toBe(UNIT_MODEL_BY_RACE.zerg)
  })

  it('falls back to the race representative when unitDefId is unknown', () => {
    expect(unitModelUrl('not-a-real-unit', 'terran')).toBe(UNIT_MODEL_BY_RACE.terran)
    expect(unitModelUrl('not-a-real-unit', 'protoss')).toBe(UNIT_MODEL_BY_RACE.protoss)
    expect(unitModelUrl('not-a-real-unit', 'zerg')).toBe(UNIT_MODEL_BY_RACE.zerg)
  })

  it('race representative urls match the terran/protoss/zerg defaults', () => {
    expect(UNIT_MODEL_BY_RACE.terran).toBe('/assets/models/units/marine.obj')
    expect(UNIT_MODEL_BY_RACE.protoss).toBe('/assets/models/units/zealot.obj')
    expect(UNIT_MODEL_BY_RACE.zerg).toBe('/assets/models/units/zergling.obj')
  })
})

describe('unitModelScale', () => {
  it('resolves the exact multiplier for listed ids', () => {
    expect(unitModelScale('defiler')).toBe(1 / 3)
    expect(unitModelScale('vulture')).toBe(0.5)
    expect(unitModelScale('zergling')).toBe(0.5)
    expect(unitModelScale('dragoon')).toBe(0.85)
    expect(unitModelScale('goliath')).toBe(1.5)
    expect(unitModelScale('valkyrie')).toBe(1.5)
    expect(unitModelScale('sciencevessel')).toBe(1.5)
    expect(unitModelScale('carrier')).toBe(1.7)
    expect(unitModelScale('battlecruiser')).toBe(2)
  })

  it('defaults to 1 for an unlisted (but known) def id', () => {
    expect(unitModelScale('marine')).toBe(1)
    expect(unitModelScale('siegetank')).toBe(1)
  })

  it('defaults to 1 for an unrecognized def id', () => {
    expect(unitModelScale('not-a-real-unit')).toBe(1)
  })

  it('defaults to 1 for undefined', () => {
    expect(unitModelScale(undefined)).toBe(1)
  })
})

describe('unitFootprintRadius', () => {
  it('a scale-1 unit gets exactly the base footprint radius', () => {
    expect(unitFootprintRadius('marine')).toBe(UNIT_FOOTPRINT_BASE_RADIUS)
    expect(unitFootprintRadius(undefined)).toBe(UNIT_FOOTPRINT_BASE_RADIUS)
  })

  it('scales proportionally with unitModelScale for known ids', () => {
    expect(unitFootprintRadius('battlecruiser')).toBeCloseTo(UNIT_FOOTPRINT_BASE_RADIUS * 2, 9)
    expect(unitFootprintRadius('vulture')).toBeCloseTo(UNIT_FOOTPRINT_BASE_RADIUS * 0.5, 9)
    expect(unitFootprintRadius('defiler')).toBeCloseTo(UNIT_FOOTPRINT_BASE_RADIUS * (1 / 3), 9)
  })

  it('a bigger-scale unit always has a strictly larger footprint than a smaller one', () => {
    expect(unitFootprintRadius('battlecruiser')).toBeGreaterThan(unitFootprintRadius('vulture'))
    expect(unitFootprintRadius('carrier')).toBeGreaterThan(unitFootprintRadius('marine'))
  })

  it('never throws for an unrecognized def id', () => {
    expect(unitFootprintRadius('not-a-real-unit')).toBe(UNIT_FOOTPRINT_BASE_RADIUS)
  })
})

describe('UNIT_MODEL_DEFS — every def id has a real copied .obj on disk', () => {
  for (const id of KNOWN_UNIT_MODEL_DEFS) {
    const relPath = `models/units/${id}.obj`

    it(`${relPath} exists`, () => {
      const fsPath = resolve(PUBLIC_ASSETS, relPath)
      expect(existsSync(fsPath), `expected public/assets/${relPath} to exist`).toBe(true)
    })

    it(`${relPath} contains vertex and face lines`, () => {
      const fsPath = resolve(PUBLIC_ASSETS, relPath)
      const content = readFileSync(fsPath, 'utf8')
      expect(/^v /m.test(content), `${id}.obj: no vertex lines found (^v )`).toBe(true)
      expect(/^f /m.test(content), `${id}.obj: no face lines found (^f )`).toBe(true)
    })
  }

  it('has exactly 35 def ids (12 terran + 11 protoss + 12 zerg)', () => {
    expect(Object.keys(UNIT_MODEL_DEFS)).toHaveLength(35)
  })
})
