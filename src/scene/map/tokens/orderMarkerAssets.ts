/**
 * [Live-testing bug fix] Per-LEADER order-marker asset paths (pure, three-independent,
 * unit-tested) — fixes the "every order marker shows Arcturus Mengsk's art regardless of the
 * order's actual owner" bug. `scripts/prep-assets.mjs` copies each of the six base-game
 * leaders' `build.jpg`/`mobilize.jpg`/`research.jpg` order-marker JPGs into
 * `public/assets/markers/orders/<leaderSlug>/<kind>.jpg` — verified with `cmp` that leaders of
 * the SAME race do NOT share identical files (e.g. Arcturus Mengsk's and Jim Raynor's build.jpg
 * differ — different faction colors/iconography), so this is keyed by LEADER, not by race.
 *
 * The leader slug is derived from `PlayerSummary.heroArt` (e.g.
 * `/assets/heroes/arcturusmengsk.png` -> `arcturusmengsk`) rather than `PlayerSummary.leader`
 * (which is a human-readable display string in mock mode — `'Arcturus Mengsk'` — and the raw
 * wire `PlayerId` in live mode — e.g. `'raynor'`, which is NOT the asset-folder slug). `heroArt`
 * is the one field already using the exact `<leaderSlug>.png` naming convention consistently in
 * both mock and live (see `HERO_ART_BY_FACTION` in `src/live/projection/projectView.ts` and the
 * mock fixture's `heroArt` values in `src/engine/fixtures/playerView.ts`), so its basename is a
 * free, always-in-sync leader identifier — no new `PlayerSummary` field needed.
 *
 * [REGRESSION FIX #1] An earlier live-testing pass re-keyed face-down (`kind: 'unknown'`, ALL
 * orders in live mode) from the pre-existing `specialorder.jpg` to a new per-leader `defend.jpg`
 * — which broke every order marker's texture mapping (`defend.jpg` turned out to be a totally
 * different token's art, 672x280 round faces, not hexagon.obj's 2048x2048 double-hex-cap
 * layout).
 *
 * [REGRESSION FIX #2, this pass] The first fix for that regression fell back to the single
 * shared `arcturusmengsk/specialorder.jpg` for EVERY leader's face-down orders — which "fixed"
 * the texture-mapping crash but reintroduced a different, worse bug reported from real play:
 * since ALL orders are face-down in live mode, EVERY order marker on the map rendered Mengsk's
 * red art, exactly the ownership bug Bug 2 originally fixed. A physical order token's back is
 * generic in TYPE but still shows the owner's OWN colors — that's what's needed here.
 *
 * The fix: each leader's own `build.jpg`/`mobilize.jpg`/`research.jpg` ALREADY packs a
 * leader-colored, non-type-revealing back on hexagon.obj's OTHER cap (the one that normally
 * faces away from the camera) — confirmed by viewing every leader's files and diffing the
 * bottom-cap image region across build/mobilize/research/(specialorder for mengsk) with
 * `magick compare`: identical (RMSE ~0-400 out of 65535, i.e. pure JPEG re-encode noise) within
 * each leader, but visually distinct (color + emblem) ACROSS leaders — e.g. Mengsk's is a
 * red/yellow swirl, Jim Raynor's a blue skull-and-wings, Aldaris's an orange circular glyph, The
 * Overmind's a green creature face, Queen of Blades's a magenta face. So face-down orders use
 * the OWNER's OWN `build.jpg` (arbitrary pick among build/mobilize/research — documented here as
 * the canonical face-down source, since which specific kind is used doesn't matter, they're
 * pixel-identical on this half) with `OrderSlots.tsx` rotating that marker's MESH 180° about the
 * Z axis so hexagon.obj's normally-hidden cap (which samples that generic-back region) faces the
 * camera instead — no texture surgery, no new source files, no dependency on Mengsk's
 * `specialorder.jpg` (which is no longer referenced anywhere). (A first attempt rotated about X
 * instead; that flips Y and Z, and this scene's camera treats world Z as screen-vertical, not
 * depth, so it rendered the back upside-down — Z was picked instead, which flips Y and X, a
 * left/right mirror.) See `OrderSlots.tsx`'s header comment for the full mesh-flip reasoning
 * (why it's geometrically valid, and the one cosmetic trade-off — the left/right mirror — it
 * accepts).
 *
 * Gold variants (`buildgold.jpg`/`mobilizegold.jpg`/`researchgold.jpg`) exist per leader too — an
 * upgraded-order visual state the ui `OrderSlot` type has no field for yet (`kind` has no
 * `special`/`gold` flag). Deliberately out of scope: not copied by prep-assets.mjs, noted here
 * for whoever adds that field later.
 */

/** The six base-game leaders, keyed by their asset-folder slug (== `heroes/<slug>.png`'s
 *  basename). Order matches `docs/design/ui-design/12-live-map.md`'s hero-art table. */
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

/** The four order-marker kinds the `OrderSlot.kind` union maps to. All four resolve to a real
 *  per-leader file (see `orderMarkerArt`); 'unknown' (face-down) reuses that leader's own
 *  `ORDER_MARKER_BACK_SOURCE_KIND` file, rendered mesh-flipped by `OrderSlots.tsx` so its
 *  OTHER (generic, leader-colored, non-type-revealing) cap faces the camera — see header
 *  comment (REGRESSION FIX #2). */
export const ORDER_MARKER_KINDS = ['build', 'mobilize', 'research', 'unknown'] as const
export type OrderMarkerKind = (typeof ORDER_MARKER_KINDS)[number]

/** Which per-leader file's "back" (hexagon.obj's non-camera-facing cap) supplies the face-down
 *  render. Arbitrary among build/mobilize/research — verified pixel-identical on that half
 *  within a leader (see header comment) — 'build' picked simply because every leader has it. */
export const ORDER_MARKER_BACK_SOURCE_KIND = 'build' as const

/** `PlayerSummary.heroArt` (e.g. `/assets/heroes/arcturusmengsk.png`) -> its leader slug, or the
 *  default when absent/unrecognized. Never throws. */
export function orderMarkerLeaderSlug(heroArt: string | undefined): OrderMarkerLeader {
  if (!heroArt) return DEFAULT_ORDER_MARKER_LEADER
  const base = heroArt.split('/').pop() ?? ''
  const slug = base.replace(/\.[^./]+$/, '')
  return ORDER_MARKER_LEADER_SET.has(slug) ? (slug as OrderMarkerLeader) : DEFAULT_ORDER_MARKER_LEADER
}

/** `(leaderSlug, kind)` -> the public asset path `scripts/prep-assets.mjs` copies it to.
 *  'unknown' resolves to that SAME leader's `ORDER_MARKER_BACK_SOURCE_KIND` file (own art, own
 *  colors) — `OrderSlots.tsx` renders it mesh-flipped so the generic back cap shows, not the
 *  type icon. */
export function orderMarkerArt(leader: OrderMarkerLeader, kind: OrderMarkerKind): string {
  const file = kind === 'unknown' ? ORDER_MARKER_BACK_SOURCE_KIND : kind
  return `/assets/markers/orders/${leader}/${file}.jpg`
}

/** True when `kind` should render mesh-flipped (face-down / mystery back) rather than face-up
 *  (the real type icon). Pure re-export of the one place this predicate is defined, so
 *  `OrderSlots.tsx` and tests share it instead of re-deriving `kind === 'unknown'` ad hoc. */
export function isOrderMarkerFaceDown(kind: OrderMarkerKind): boolean {
  return kind === 'unknown'
}
