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
 * [REGRESSION FIX #2] The first fix for that fell back to the single shared
 * `arcturusmengsk/specialorder.jpg` for EVERY leader's face-down orders — which "fixed" the
 * texture-mapping crash but reintroduced a different, worse bug: since ALL orders are face-down
 * in live mode, EVERY order marker on the map rendered Mengsk's red art. Fixed by having
 * face-down orders reuse that SAME leader's own `build.jpg` (see `ORDER_MARKER_BACK_SOURCE_KIND`)
 * — no new asset — with `OrderSlots.tsx` rotating the marker's mesh so hexagon.obj's OTHER cap
 * (the leader-colored generic back that's ALSO packed into every `build.jpg`/`mobilize.jpg`/
 * `research.jpg`, confirmed pixel-identical across a leader's own kinds via `magick compare`)
 * faces the camera instead of the type-icon cap.
 *
 * [REGRESSION FIX #3, this pass] Fix #2 shipped with the rotation BACKWARDS: it rotated
 * face-down orders and left revealed orders unrotated, on the (unverified) assumption that
 * hexagon.obj's default/unrotated pose shows the icon cap. A real headless-Chromium screenshot
 * of the running mock app proved the OPPOSITE: Tarsonis's revealed `research` order (unrotated)
 * rendered Aldaris's GENERIC BACK glyph, and Vyctor V's face-down `unknown` order (rotated)
 * rendered Aldaris's BUILD ICON — exactly the reported symptom ("tokens are always revealed when
 * placed" / "always shows the build icon"). Direct parsing of `hexagon.obj` (not re-derived UV
 * math) shows why: the model's +Y cap (faces f3/f4, unrotated/default-facing-camera) uses UV
 * `v` in [0.0047, 0.467] — the LOW half — and three.js's default `Texture.flipY = true` (no
 * override anywhere in this codebase, confirmed by grep) means low `v` samples the source JPG's
 * BOTTOM raster rows, which is where the generic back art lives (confirmed separately by
 * cropping the raw JPGs) — not the top, where the icon lives. So it's the ROTATED pose (Z 180°,
 * bringing the -Y cap — UV `v` in [0.500, 0.963], the source JPG's TOP raster rows — to face the
 * camera) that shows the icon, and the UNROTATED pose that shows the back. `orderMarkerRotationZ`
 * below encodes this (now screenshot-verified, not assumed) mapping; see `OrderSlots.tsx`'s
 * header comment for the full evidence trail and the geometry/winding argument for why a Z
 * rotation (not X) is the right axis regardless of which pose shows which cap.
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
 *  `ORDER_MARKER_BACK_SOURCE_KIND` file, rendered with a different mesh rotation by
 *  `OrderSlots.tsx` (see `orderMarkerRotationZ`) so its OTHER (generic, leader-colored,
 *  non-type-revealing) cap faces the camera — see header comment (REGRESSION FIX #2/#3). */
export const ORDER_MARKER_KINDS = ['build', 'mobilize', 'research', 'unknown'] as const
export type OrderMarkerKind = (typeof ORDER_MARKER_KINDS)[number]

/** Which per-leader file's "back" (hexagon.obj's non-icon cap) supplies the face-down render.
 *  Arbitrary among build/mobilize/research — verified pixel-identical on that half within a
 *  leader (see header comment) — 'build' picked simply because every leader has it. */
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
 *  colors) — `OrderSlots.tsx` renders it with a different rotation so the generic back cap
 *  shows, not the type icon (see `orderMarkerRotationZ`). */
export function orderMarkerArt(leader: OrderMarkerLeader, kind: OrderMarkerKind): string {
  const file = kind === 'unknown' ? ORDER_MARKER_BACK_SOURCE_KIND : kind
  return `/assets/markers/orders/${leader}/${file}.jpg`
}

/** True when `kind` is the face-down/mystery state (`'unknown'`) rather than a revealed type. */
export function isOrderMarkerFaceDown(kind: OrderMarkerKind): boolean {
  return kind === 'unknown'
}

/** The mesh's Z-axis Euler rotation (radians) `OrderSlots.tsx` applies for a given `kind`, so
 *  hexagon.obj shows the RIGHT cap — the type icon for a revealed order, the generic
 *  leader-colored back for a face-down (`'unknown'`) one.
 *
 *  THIS MAPPING WAS ESTABLISHED EMPIRICALLY (a real headless-Chromium screenshot of the running
 *  mock app — see the commit message for the exact evidence), not re-derived from UV math a
 *  third time: two prior passes assumed the unrotated pose shows the icon and got it backwards
 *  both times. The screenshot proved unrotated (`0`) shows the GENERIC BACK and rotated (`Math.PI`
 *  about Z) shows the ICON — see this file's header comment (REGRESSION FIX #3) for the full
 *  trail, including the direct `hexagon.obj` UV parse that explains WHY (three.js's default
 *  `Texture.flipY = true` makes the model's default-facing +Y cap, whose UVs sit in the source
 *  JPG's low-v/bottom-raster half, sample the back art, not the icon). */
export function orderMarkerRotationZ(kind: OrderMarkerKind): number {
  return isOrderMarkerFaceDown(kind) ? 0 : Math.PI
}

/**
 * [Face-down orientation fix — user request #2] Leaders whose face-down BACK cap is drawn with
 * asymmetric art that reads UPSIDE-DOWN in the default (`rotationZ === 0`) pose, and therefore
 * needs an in-plane 180° correction (a spin about the cap's own normal, the mesh's local +Y).
 *
 * Why per-leader and not global: the back cap is generic-but-leader-COLORED and each leader's
 * back art differs. Arcturus Mengsk's back is a near-rotationally-symmetric swirl, so ANY in-plane
 * spin is invisible on it and it already reads correctly today (the reference the user calls
 * "correct"). The Overmind's (zerg) back is an asymmetric face — horns up / mandibles down in the
 * source JPG — so the default pose renders it visibly inverted (the reported "green markers are
 * the wrong way around"). An in-plane 180° spin is a pure point-reflection of the cap in its own
 * plane; on the roughly bilaterally-symmetric zerg face that reads as a clean vertical flip that
 * rights it, and on Mengsk's symmetric swirl it changes nothing — so it cannot regress Mengsk.
 *
 * The exact membership below was established EMPIRICALLY (headless-Chromium screenshots of the
 * running mock app, face-down markers for every leader compared side by side), NOT assumed — see
 * `orderMarkerFaceDownSpinY`'s doc comment and the commit message. Adding/removing a leader here
 * is the whole knob for this fix; nothing else in the pose changes.
 */
export const ORDER_MARKER_FACEDOWN_INVERTED_BACK_LEADERS: ReadonlySet<OrderMarkerLeader> = new Set<
  OrderMarkerLeader
>(['jimraynor', 'aldaris', 'tassadar', 'queenofblades', 'theovermind'])

/**
 * The in-plane (about the cap normal, mesh-local +Y) correction spin, in radians, for a leader's
 * FACE-DOWN back cap: `Math.PI` for leaders in `ORDER_MARKER_FACEDOWN_INVERTED_BACK_LEADERS`, else
 * `0`. Invisible on rotationally-symmetric back art (e.g. Mengsk) by construction — a 180° in-plane
 * spin is a point-reflection that a symmetric image maps onto itself — so applying it can only fix
 * an inverted asymmetric back, never regress a correct symmetric one. Only the face-down pose is
 * corrected; the revealed (icon) cap keeps the uniform `[0, 0, π]` pose.
 */
export function orderMarkerFaceDownSpinY(leader: OrderMarkerLeader): number {
  return ORDER_MARKER_FACEDOWN_INVERTED_BACK_LEADERS.has(leader) ? Math.PI : 0
}

/**
 * The full rest-pose Euler `[x, y, z]` (radians) `OrderSlots.tsx` applies to a marker's mesh for a
 * given `(leader, kind)` — the single source of truth for BOTH the static render and the two
 * endpoints of the reveal FLIP animation (user request #3), so the flip's start/end always match
 * whatever orientation this function settles on.
 *
 * - Revealed kinds: `[0, 0, π]` — the screenshot-verified pose (REGRESSION FIX #3) that brings the
 *   type-icon cap (source-JPG top raster) to face the camera. Leader-independent.
 * - Face-down (`'unknown'`): `[0, spinY(leader), 0]` — the default pose showing the generic back
 *   cap, plus the per-leader in-plane correction from `orderMarkerFaceDownSpinY`. The extra spin is
 *   about mesh-local +Y (the cap normal), so it keeps the SAME cap facing the camera and only
 *   re-orients its art (see that function's doc comment).
 */
export function orderMarkerPose(
  leader: OrderMarkerLeader,
  kind: OrderMarkerKind,
): readonly [number, number, number] {
  return isOrderMarkerFaceDown(kind) ? [0, orderMarkerFaceDownSpinY(leader), 0] : [0, 0, Math.PI]
}
