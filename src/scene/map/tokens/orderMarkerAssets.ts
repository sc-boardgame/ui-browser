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
 * [REGRESSION FIX, this pass] The live-testing pass above ALSO re-keyed face-down (`kind:
 * 'unknown'`, ALL orders in live mode) from the pre-existing (and correct) `specialorder.jpg` to
 * a new per-leader `defend.jpg` — which broke every order marker's texture mapping, in BOTH
 * modes (mock leaders carry real `heroArt`, so mock silently picked up the per-leader `defend`
 * set too). Root cause, confirmed by actually viewing the files: `hexagon.obj`'s authored UVs
 * map its top/bottom caps onto a SQUARE 2048x2048 canvas holding two hexagon-shaped cap images
 * stacked vertically (verified: `build`/`mobilize`/`research`/`specialorder.jpg` are all
 * 2048x2048 in exactly that layout, for every leader). `defend.jpg` is a DIFFERENT token's art
 * entirely — 672x280, two ROUND (not hexagonal) faces side by side, the same layout as the
 * unrelated `marker/special/{conquest,hero,transport}.jpg` set — so painting it onto
 * `hexagon.obj`'s hex-cap UVs slices/stretches it into nonsense. No leader has a hex-cap-shaped
 * "generic back" of its own (`specialorder.jpg` only exists for arcturusmengsk — the other five
 * leader folders have no such file), so face-down orders fall back, for EVERY leader, to the
 * single known-good `arcturusmengsk/specialorder.jpg` (its top face is a plain star icon, not
 * anything Mengsk-specific) copied to the shared, leader-independent
 * `/assets/markers/orders/specialorder.jpg` path — byte-for-byte the same texture every order
 * marker rendered before either live-testing pass, restoring the pre-regression mock-mode look.
 * `defend.jpg` is no longer copied or referenced anywhere.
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

/** The four order-marker kinds the `OrderSlot.kind` union maps to. Build/mobilize/research are
 *  real per-leader art; 'unknown' (face-down) is the single shared `specialorder.jpg` — see
 *  `ORDER_MARKER_UNKNOWN_ART` and this file's header comment (REGRESSION FIX section). */
export const ORDER_MARKER_KINDS = ['build', 'mobilize', 'research', 'unknown'] as const
export type OrderMarkerKind = (typeof ORDER_MARKER_KINDS)[number]

/** Face-down/`'unknown'` art: NOT per-leader (no leader has a hex-cap-shaped generic back —
 *  see header comment). Shared by every leader, matching pre-regression behavior exactly. */
export const ORDER_MARKER_UNKNOWN_ART = '/assets/markers/orders/specialorder.jpg'

/** `PlayerSummary.heroArt` (e.g. `/assets/heroes/arcturusmengsk.png`) -> its leader slug, or the
 *  default when absent/unrecognized. Never throws. */
export function orderMarkerLeaderSlug(heroArt: string | undefined): OrderMarkerLeader {
  if (!heroArt) return DEFAULT_ORDER_MARKER_LEADER
  const base = heroArt.split('/').pop() ?? ''
  const slug = base.replace(/\.[^./]+$/, '')
  return ORDER_MARKER_LEADER_SET.has(slug) ? (slug as OrderMarkerLeader) : DEFAULT_ORDER_MARKER_LEADER
}

/** `(leaderSlug, kind)` -> the public asset path `scripts/prep-assets.mjs` copies it to.
 *  'unknown' ignores `leader` and always resolves to the shared `ORDER_MARKER_UNKNOWN_ART`. */
export function orderMarkerArt(leader: OrderMarkerLeader, kind: OrderMarkerKind): string {
  if (kind === 'unknown') return ORDER_MARKER_UNKNOWN_ART
  return `/assets/markers/orders/${leader}/${kind}.jpg`
}
