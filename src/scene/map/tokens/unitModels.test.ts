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
// `scene/**` may not import `live/**` — but a TEST may (`live/importBoundary.test.ts` excludes
// `*.test.ts` from its scan, deliberately, for exactly this kind of cross-check). The drift alarm
// at the bottom of this file needs the real wire-id normalization, not a second copy of it.
import { wireUnitTypeToDefId } from '../../../live/projection/unitTypeDefId'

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

  it('has exactly 36 def ids (12 terran + 12 protoss + 12 zerg)', () => {
    // 35 → 36: `archon` was missing (see `UNIT_MODEL_DEFS`'s own note beside it, and the drift
    // alarm below, which is what turns "somebody counted" into "the engine agrees").
    expect(Object.keys(UNIT_MODEL_DEFS)).toHaveLength(36)
  })
})

/**
 * The drift alarm the Archon defect had no equivalent of.
 *
 * `archon` was not mis-mapped, it was **absent** — and absence is exactly what a registry cannot
 * notice about itself. Every test above asks "does each key I have resolve to a real file?", which
 * a missing unit passes trivially. This asks the other direction: **does the engine name a unit I
 * do not have?** `unitModelUrl`'s fallback then quietly draws that unit as its race's
 * representative, which is what shipped, and which no green suite could ever have flagged.
 *
 * The source of truth is the engine's own data file, read from the sibling checkout — never copied
 * in here, since a copied list drifts in precisely the way this exists to catch.
 *
 * **Skipped, not failed, when the sibling is absent.** `../rulesEngine` is a developer checkout,
 * not a dependency of this package: it is missing in CI and in a worktree, and a test that reddened
 * there would be turned off within a week. The trade is stated rather than hidden — this alarm only
 * rings on a machine that has the engine, which is the machine where the fix would be made anyway.
 */
describe('UNIT_MODEL_DEFS — the engine names no unit this registry is missing', () => {
  const UNITS_CSV = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../../../rulesEngine/docs/data/units.csv',
  )
  const available = existsSync(UNITS_CSV)

  it.skipIf(!available)('every unit in rulesEngine/docs/data/units.csv resolves to a model', () => {
    const rows = readFileSync(UNITS_CSV, 'utf8').trim().split('\n').slice(1) // drop the header
    const wireIds = rows.map((line) => line.split(',')[0]!).filter((id) => id.length > 0)
    expect(wireIds.length).toBeGreaterThan(20) // the file parsed as expected, not as one blob

    // The identical normalization the projection applies before the scene ever sees an id — the
    // real function, not a re-spelling of it, or the alarm could pass while the app fails.
    const missing = wireIds.filter((id) => !KNOWN_UNIT_MODEL_DEFS.has(wireUnitTypeToDefId(id)))
    expect(
      missing,
      `these engine units have no entry in UNIT_MODEL_DEFS and will silently render their race's ` +
        `representative model instead: ${missing.join(', ')}`,
    ).toEqual([])
  })
})
