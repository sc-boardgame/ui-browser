/**
 * Shared R3F building blocks for BOTH build modals' 3D content — the single place that maps a
 * "thing to build" (worker / transport / a specific unit) onto a rendered mesh, so the draggable
 * source tiles (building modal) and the free-placed parking pieces render the SAME model for the
 * same thing.
 *
 * Models resolved from REAL committed assets:
 *  - units + workers: the per-unit `.obj` via `unitModelUrl` (worker = the race's builder unit —
 *    scv/probe/drone), painted in the faction color by `<UnitModel>` exactly as on the map.
 *  - transport: the transport coin `coin8.obj` via `useTransportModel`, but painted with a SOLID
 *    faction-color material rather than textured — the per-leader `transport.jpg` is a git-lfs
 *    placeholder in this environment (won't decode), and a solid coin reads cleanly and needs no
 *    texture load. Documented choice per the brief (coin geometry is real; only the skin is
 *    dropped).
 */
import { Suspense } from 'react'
import type { Race } from '../../engine/types'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { useTransportModel } from '../../scene/map/tokens/useTransportModel'
import { unitModelScale, unitModelUrl } from '../../scene/map/tokens/unitModels'
import { TRANSPORT_COIN_DIAMETER } from '../../scene/sceneConstants'
import type { PlacedItemKind } from './buildComposition'

/** Each race's worker (builder) unit's bare model-registry id — the model shown for a `worker`
 *  item. All three are real `.obj`s in `UNIT_MODEL_DEFS`. Local to this module (the only place
 *  that maps a `worker` item onto a model). */
const WORKER_MODEL_BY_RACE: Record<Race, string> = {
  terran: 'scv',
  protoss: 'probe',
  zerg: 'drone',
}

const COIN_MODEL_URL = '/assets/models/coin8.obj'

/** The worker `.obj`s (scv/probe/drone) are flat MARKER discs (raw bbox ~1.9 wide × 0.1 tall), not
 *  standing figures — so `useUnitModel`'s HEIGHT normalization (to `UNIT_MODEL_HEIGHT`) inflates
 *  their width ~19x, rendering a giant slab. This uniform down-scale brings a worker back to a
 *  unit-token-sized flat coin lying on the ground (its natural marker shape), the same way the
 *  transport renders as a flat coin. Chosen so the disc's footprint ≈ a unit's; only workers need
 *  it (units are already correctly proportioned). */
const WORKER_MODEL_SCALE = 0.074

/** The render scale for a build-thing's model: workers get the flat-disc correction above; units
 *  keep their own per-type multiplier; (transport takes the coin path, not this). */
function modelScaleFor(kind: PlacedItemKind, unitDefId: string | undefined): number {
  if (kind === 'worker') return WORKER_MODEL_SCALE
  return unitModelScale(unitDefId)
}

/** How much to enlarge the normalized transport coin (diameter `TRANSPORT_COIN_DIAMETER` ≈ 0.38)
 *  so it reads clearly at the modal cameras. */
const TRANSPORT_RENDER_SCALE = 1.6

/** The transport coin, painted a solid faction color (see the file header for why the texture is
 *  dropped). Stood UPRIGHT (on its edge, cap facing the camera) rather than lying flat — the raw
 *  `coin8.obj` is a flat 2×2×0.1 disc, so on the ground it'd read as a thin sliver indistinguishable
 *  from the flat worker marker; upright it's an unmistakable standing coin. Lifted so its bottom
 *  edge sits at the ground plane. */
function TransportCoin({ color, position }: { color: string; position?: [number, number, number] }) {
  const geometry = useTransportModel(COIN_MODEL_URL)
  return (
    <group position={position}>
      <group
        rotation={[Math.PI / 2, 0, 0]}
        scale={TRANSPORT_RENDER_SCALE}
        position={[0, (TRANSPORT_COIN_DIAMETER / 2) * TRANSPORT_RENDER_SCALE, 0]}
      >
        <mesh geometry={geometry}>
          <meshStandardMaterial color={color} roughness={0.5} metalness={0.2} />
        </mesh>
      </group>
    </group>
  )
}

/** A consistent light rig for the modal canvases (an ambient fill + one key directional), matching
 *  the emphasis `<UnitModel>`'s solid material needs to read its silhouette. */
export function BuildLights() {
  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight position={[3, 5, 4]} intensity={1.1} />
      <directionalLight position={[-3, 2, -2]} intensity={0.35} />
    </>
  )
}

/** Render one build-thing's model at `position` (default origin). Wrapped in its own `<Suspense>`
 *  so an individual model still loading never blanks its whole canvas. `kind: 'unit'` uses its own
 *  per-unit model + size multiplier; `worker` uses the race builder model; `transport` the coin. */
export function ModelView({
  kind,
  unitDefId,
  race,
  color,
  position,
}: {
  kind: PlacedItemKind
  unitDefId?: string
  race: Race
  color: string
  position?: [number, number, number]
}) {
  if (kind === 'transport') {
    return (
      <Suspense fallback={null}>
        <TransportCoin color={color} position={position} />
      </Suspense>
    )
  }
  const modelDefId = kind === 'worker' ? WORKER_MODEL_BY_RACE[race] : unitDefId
  return (
    <Suspense fallback={null}>
      <UnitModel
        modelUrl={unitModelUrl(modelDefId, race)}
        color={color}
        scale={modelScaleFor(kind, unitDefId)}
        position={position}
      />
    </Suspense>
  )
}
