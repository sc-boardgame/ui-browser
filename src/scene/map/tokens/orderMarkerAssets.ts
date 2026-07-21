/**
 * [Live-testing bug fix] Per-LEADER order-marker asset paths (pure, three-independent,
 * unit-tested) — fixes the "every order marker shows Arcturus Mengsk's art regardless of the
 * order's actual owner" bug. `scripts/prep-assets.mjs` copies each of the six base-game
 * leaders' `build.jpg`/`mobilize.jpg`/`research.jpg`/`defend.jpg` order-marker JPGs into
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
 * Face-down / `kind: 'unknown'` orders (ALL orders in live mode, per doc 12 §12.2.3): there is no
 * universal "order back" asset on disk (only arcturusmengsk has a `specialorder.jpg`, and
 * inspecting it shows a real Mengsk-colored icon, not a neutral back). Of the four files every
 * leader DOES have, `defend.jpg`'s shield icon reads as the most "closed/generic" of the set
 * (build/mobilize/research all show an active-looking icon; the shield reads passively) and is
 * shared by all six leaders, so it is the face-down stand-in for every leader — see
 * `ORDER_KIND_ART` in `OrderSlots.tsx`.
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

/** The four order-marker kinds actually shipped per leader (mirrors `OrderSlot.kind`, with
 *  'unknown' mapped to 'defend' — see this file's header comment). */
export const ORDER_MARKER_KINDS = ['build', 'mobilize', 'research', 'unknown'] as const
export type OrderMarkerKind = (typeof ORDER_MARKER_KINDS)[number]

/** `PlayerSummary.heroArt` (e.g. `/assets/heroes/arcturusmengsk.png`) -> its leader slug, or the
 *  default when absent/unrecognized. Never throws. */
export function orderMarkerLeaderSlug(heroArt: string | undefined): OrderMarkerLeader {
  if (!heroArt) return DEFAULT_ORDER_MARKER_LEADER
  const base = heroArt.split('/').pop() ?? ''
  const slug = base.replace(/\.[^./]+$/, '')
  return ORDER_MARKER_LEADER_SET.has(slug) ? (slug as OrderMarkerLeader) : DEFAULT_ORDER_MARKER_LEADER
}

/** `(leaderSlug, kind)` -> the public asset path `scripts/prep-assets.mjs` copies it to. */
export function orderMarkerArt(leader: OrderMarkerLeader, kind: OrderMarkerKind): string {
  const file = kind === 'unknown' ? 'defend' : kind
  return `/assets/markers/orders/${leader}/${file}.jpg`
}
