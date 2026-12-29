/**
 * Per-LEADER order-marker asset paths (pure, three-independent, unit-tested) — fixes the "every
 * order marker shows Arcturus Mengsk's art regardless of the order's actual owner" bug.
 *
 * The leader slug is derived from `PlayerSummary.heroArt` (e.g.
 * `/assets/heroes/arcturusmengsk.png` -> `arcturusmengsk`) rather than `PlayerSummary.leader`
 * (which is a human-readable display string in mock mode — `'Arcturus Mengsk'` — and the raw
 * wire `PlayerId` in live mode — e.g. `'raynor'`, which is NOT the asset-folder slug).
 */

/**
 * The six base-game leaders, keyed by their asset-folder slug (== `heroes/<slug>.png`'s
 * basename).
 */
export const ORDER_MARKER_LEADERS = [
  'arcturusmengsk',
  'jimraynor',
  'aldaris',
  'tassadar',
  'queenofblades',
  'theovermind',
] as const

export type OrderMarkerLeader = (typeof ORDER_MARKER_LEADERS)[number]

const ORDER_MARKER_LEADER_SET: ReadonlySet<string> = new Set(ORDER_MARKER_LEADERS)

/** Fallback leader when an owner's `heroArt` is missing/unrecognized (defensive only — every
 *  faction in `HERO_ART_BY_FACTION` resolves to a real leader slug in practice). */
export const DEFAULT_ORDER_MARKER_LEADER: OrderMarkerLeader = 'arcturusmengsk'

/** The order-marker kinds the `OrderSlot.kind` union maps to. */
export const ORDER_MARKER_KINDS = ['build', 'mobilize', 'research', 'star', 'unknown'] as const
export type OrderMarkerKind = (typeof ORDER_MARKER_KINDS)[number]

/** The only leader with a Star order token (The Sons Of Korhal). */
export const STAR_ORDER_LEADER: OrderMarkerLeader = 'arcturusmengsk'

/** The kinds `leader` has tokens of. */
export function orderMarkerKindsOf(leader: OrderMarkerLeader): readonly OrderMarkerKind[] {
  return ORDER_MARKER_KINDS.filter((kind) => kind !== 'star' || leader === STAR_ORDER_LEADER)
}

/**
 * Which per-leader file's "back" (hexagon.obj's non-icon cap) supplies the face-down render.
 * Arbitrary among build/mobilize/research — verified pixel-identical on that half within a
 * leader — 'build' picked simply because every leader has it.
 */
export const ORDER_MARKER_BACK_SOURCE_KIND = 'build' as const

/** `PlayerSummary.heroArt` (e.g. `/assets/heroes/arcturusmengsk.png`) -> its leader slug, or the
 *  default when absent/unrecognized. Never throws. */
export function orderMarkerLeaderSlug(heroArt: string | undefined): OrderMarkerLeader {
  if (!heroArt) return DEFAULT_ORDER_MARKER_LEADER
  const base = heroArt.split('/').pop() ?? ''
  const slug = base.replace(/\.[^./]+$/, '')
  return ORDER_MARKER_LEADER_SET.has(slug)
    ? (slug as OrderMarkerLeader)
    : DEFAULT_ORDER_MARKER_LEADER
}

/** `(leaderSlug, kind)` -> the public asset path `scripts/prep-assets.mjs` copies it to.
 *  'unknown' resolves to that SAME leader's `ORDER_MARKER_BACK_SOURCE_KIND` file (own art, own
 *  colors) — `OrderSlots.tsx` renders it with a different rotation so the generic back cap
 *  shows, not the type icon (see `orderMarkerRotationZ`). A special order has a golden icon, but
 *  the same back as any other. The Star order has no golden token. */
export function orderMarkerArt(
  leader: OrderMarkerLeader,
  kind: OrderMarkerKind,
  special = false,
): string {
  const face = special && kind !== 'star' ? `${kind}gold` : kind
  const file = kind === 'unknown' ? ORDER_MARKER_BACK_SOURCE_KIND : face
  return `/assets/markers/orders/${leader}/${file}.jpg`
}

/** True when `kind` is the face-down/mystery state (`'unknown'`) rather than a revealed type. */
export function isOrderMarkerFaceDown(kind: OrderMarkerKind): boolean {
  return kind === 'unknown'
}

/**
 * The mesh's Z-axis Euler rotation (radians) `OrderSlots.tsx` applies for a given `kind`, so
 * hexagon.obj shows the RIGHT cap — the type icon for a revealed order, the generic
 * leader-colored back for a face-down (`'unknown'`) one.
 */
export function orderMarkerRotationZ(kind: OrderMarkerKind): number {
  return isOrderMarkerFaceDown(kind) ? 0 : Math.PI
}

/**
 * Leaders whose face-down BACK cap is drawn with asymmetric art that reads UPSIDE-DOWN in the
 * default (`rotationZ === 0`) pose, and therefore needs an in-plane 180° correction (a spin
 * about the cap's own normal, the mesh's local +Y).
 */
export const ORDER_MARKER_FACEDOWN_INVERTED_BACK_LEADERS: ReadonlySet<OrderMarkerLeader> =
  new Set<OrderMarkerLeader>(['jimraynor', 'aldaris', 'tassadar', 'queenofblades', 'theovermind'])

/**
 * The in-plane (about the cap normal, mesh-local +Y) correction spin, in radians, for a leader's
 * FACE-DOWN back cap: `Math.PI` for leaders in `ORDER_MARKER_FACEDOWN_INVERTED_BACK_LEADERS`,
 * else `0`.
 */
export function orderMarkerFaceDownSpinY(leader: OrderMarkerLeader): number {
  return ORDER_MARKER_FACEDOWN_INVERTED_BACK_LEADERS.has(leader) ? Math.PI : 0
}

/**
 * The full rest-pose Euler `[x, y, z]` (radians) `OrderSlots.tsx` applies to a marker's mesh for
 * a given `(leader, kind)` — the single source of truth for BOTH the static render and the two
 * endpoints of the reveal FLIP animation (user request #3), so the flip's start/end always match
 * whatever orientation this function settles on.
 * - Revealed kinds: `[0, 0, π]` — the screenshot-verified pose (REGRESSION FIX #3) that brings
 *   the type-icon cap (source-JPG top raster) to face the camera.
 * - Face-down (`'unknown'`): `[0, spinY(leader), 0]` — the default pose showing the generic back
 *   cap, plus the per-leader in-plane correction from `orderMarkerFaceDownSpinY`.
 */
export function orderMarkerPose(
  leader: OrderMarkerLeader,
  kind: OrderMarkerKind,
): readonly [number, number, number] {
  return isOrderMarkerFaceDown(kind) ? [0, orderMarkerFaceDownSpinY(leader), 0] : [0, 0, Math.PI]
}
