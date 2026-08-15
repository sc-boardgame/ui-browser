/**
 * CombatHeader — band 1: back button, both player names, the centred title (doc 02 §4).
 *
 * Milestone **B.2**. Renders straight off `useCombatStore`/`useGameStore` — **no props** (doc 02
 * §4's own contract: the back button calls `useCombatStore.getState().close()` directly, so
 * threading an `onBack` through `<CombatChrome>` would buy nothing; `<Modal>`'s own `×` calls the
 * same action — one action, not two).
 *
 * ```
 *   [←]        [ Player 1 ]          [ Combat — Tarsonis Area 1 ]          [ Player 2 ]
 *            floating over the scene — no bar, each bracket is its own chip
 * ```
 *
 * > **CORRECTION (Iteration 14, floating-HUD task) — the opaque header BAR is REMOVED; these four
 * > elements now float directly over the combat scene.** Maintainer: *"remove the top bar. Only
 * > leave the combat title and the 2 player names left and right. And leave the back button in the
 * > top left corner. Give the text (title & player names) some background so it remains readable."*
 * >
 * > Two chrome layers used to make this a bar and both are gone: this component's own root
 * > `background: var(--faction-accent, …)` (a full-width tinted strip), and
 * > `.hud-combat__band--header`'s `background: var(--combat-panel-bg)` (`CombatViewport.css`). What
 * > survives is exactly the four things the ask names — the back button, the two names, the title —
 * > nothing else was ever rendered in band 1, so there was nothing further to enumerate away.
 * >
 * > **Pointer-events chain**, the identical pattern item 7 already established for bands 4/5
 * > (`CombatViewport.css`'s own header, §item 7): the band container is `pointer-events: none` (a
 * > click/drag in the now-large empty stretch of band 1 reaches the canvas underneath, same as
 * > everywhere else the scene is visible through the chrome), and each of the four elements
 * > re-enables `auto` on itself. `HEADER_STYLE` carries that `none`; `BACK_BUTTON_STYLE`/
 * > `NAME_CHIP_STYLE` each carry `auto`. The title is the one exception, unchanged from before this
 * > task: it was already `pointer-events: none` (purely decorative text, nothing to click), so it
 * > needs no opt-in.
 * >
 * > **Readable backdrop, and why a chip over each text run rather than a scrim over the whole
 * > band**: the combat backdrops are photographic (`public/assets/combat/backdrops/`), so contrast
 * > varies across the image — a fixed text colour or a `text-shadow` alone can wash out against a
 * > bright patch of art the way none of this app's other chrome ever has to plan for (every other
 * > HUD text sits on an opaque panel). A single scrim across the whole band would solve that too,
 * > but it would ALSO put the chrome bar right back, just translucent — exactly what this task
 * > removes. A small pill behind each text run is the minimal backdrop that (a) guarantees contrast
 * > regardless of the art behind it and (b) leaves every gap between the three chips genuinely
 * > transparent, which is what "no top bar" means. The colour is `--combat-panel-bg` (this file's
 * > own near-black panel tint, already used for the staging panels) through `color-mix(in srgb,
 * > var(--combat-panel-bg) 82%, transparent)` — reusing a token rather than inventing a colour, and
 * > reusing the `color-mix` translucency idiom `src/join/JoinFailed.css` already uses, rather than a
 * > hand-rolled `rgba()` literal that would need its own independent tuning if the token ever
 * > changed. The back button is unaffected — it already had its own `rgba(0, 0, 0, 0.25)` chip
 * > (readable against any backdrop already, being a glyph, not text), so nothing about it changes
 * > here beyond how it is positioned (below).
 * >
 * > **[Live-feedback follow-up, same task] — the two names move off the literal corners.**
 * > *"Also move the player names a little bit further in the center direction (so they are not
 * > directly in the corners)."* Both names are now independently `position: absolute` (no longer
 * > grouped with the back button in one flex row), inset `NAME_EDGE_INSET_PX` (64px) from their own
 * > edge rather than sitting flush against it. The back button itself is UNCHANGED — still pinned at
 * > the literal top-left corner (`BACK_BUTTON_STYLE.left: 16`) per the ask's own explicit "leave the
 * > back button in the top left corner" — so the left name's inset is sized to clear it: the button's
 * > own right edge is `16 (its left) + 32 (its width) = 48px`; two `SPACE_2_PX` steps (16px) beyond
 * > that is 64px, a visible gap rather than a graze. The right name has no button to clear but uses
 * > the same 64px for left/right symmetry — an asymmetric inset would read as an oversight, not a
 * > decision. `SPACE_2_PX` mirrors `index.css`'s `--space-2` as a bare, UNSCALED literal — see that
 * > constant's own doc comment for why that is the correct mirror here (and would NOT be in
 * > `buildLayout.ts`'s shell, which does scale). `CombatHeader.test.tsx`'s inset suite pins both the
 * > 64px insets and the resulting 16px clearance from the back button's own right edge, and is
 * > written to fail against the pre-follow-up code (names flush at the button/edge).
 *
 * > **CORRECTION (Iteration 8, real-backdrop-art task) — the `[PLACEHOLDER]` badge is REMOVED.**
 * > It existed for exactly one reason (the table row below used to state it explicitly): README D5
 * > required it *because* `<CombatBackdrop>` was hardcoded to `textureUrl={null}` — a solid-colour
 * > stand-in with, in the maintainer's own words, "no stock image sourced, generated, or committed".
 * > That is no longer true. `CombatScene.tsx` now resolves a real per-(planet, area) backdrop image
 * > via `combatBackdropArt.ts` and passes it through; `<CombatBackdrop>`'s wall mesh textures from
 * > it. Checked before removing, not assumed: nothing else in this file, doc 02 §4, or
 * > `CombatHeader.test.tsx` ties the badge to any OTHER unfinished piece (card correctness, unit
 * > placement, combat resolution, etc. — those have no badge of their own at all, in this header or
 * > anywhere else in `hud/combat/**`), so removing it does not paper over a still-honest gap. A
 * > planet/area with no mapped backdrop still degrades to the SAME flat colour the badge used to
 * > describe — `CombatBackdrop`'s own `textureUrl={null}` path — but that is now a genuine "unmapped
 * > data" fallback like every other absent-data row in the table below, not a standing "this whole
 * > feature is fake" disclaimer, so it does not get a badge either.
 *
 * ## Centring the title (doc 02 §4's layout rule)
 *
 * A `space-between` flex row (or an `auto 1fr auto` grid with the middle column merely
 * text-aligned) both shift the visual centre whenever the two side widths differ — exactly the
 * "long opponent name on the left" case `EXAMPLE_BATTLE`'s viewer-is-DEFENDER fixture is chosen to
 * stress. Instead the title is taken OUT of that flow entirely: the header root is
 * `position: relative`, back-button+left-name and the right-name sit in normal flex flow, and the
 * title is a sibling with `position: absolute; left: 50%; transform: translate(-50%, -50%)` — its
 * centre is always the container's own centre, independent of either name's width.
 * `CombatHeader.test.tsx` asserts this structurally (the title's own inline `left`/`transform`,
 * unchanged between a short-name and a very-long-name render) rather than by pixel measurement,
 * which jsdom cannot do anyway (no real layout engine).
 *
 * ## Absent-data behaviour (doc 02 §4's table, implemented row for row)
 *
 * | Element | Source | Fallback chain | Never renders |
 * |---|---|---|---|
 * | Back button | — | always present | — |
 * | Left name (opponent) | `PlayerSummary.name` via `gameStore.players`, looked up by the opponent's PlayerId (`combatModel.playerIdForSide(s, 'opponent')`, doc 06 §2's spectator rule) | resolved name → the raw player id → `"Opponent"` | `"undefined"`/`"null"` |
 * | Title | `combatTitle(planetName, areaIndex)` (`combatLayout.ts`, A.4) | `planetName` = `catalog.planetsMeta[planetId(state.planetId)]?.name`; `null`/empty/whitespace-only → `"Combat"` alone | `"Combat — undefined"` |
 * | Right name (viewer) | `PlayerSummary.name` via `gameStore.players`, looked up by `state.viewer` | resolved name → `"You"` (deliberately NO id fallback here, unlike the opponent) | `"undefined"`/`"null"` |
 *
 * ## Player names: reused resolution path
 *
 * `gameStore.players` (a `PlayerSummary[]`) looked up by id is the SAME path `CombatHands.tsx`
 * already uses for the opponent's card-back art (`useGameStore((s) => s.players.find((p) => p.id
 * === opponentId))`), and the opponent's PlayerId comes from `combatModel.ts`'s `playerIdForSide(s,
 * 'opponent')` — consolidated there (post-playtest) from what used to be a two-line function
 * re-derived locally by every consumer (`CombatHands.tsx`, this file, `CombatModulesStrip.tsx`,
 * `CombatCardSlots.tsx`); see that function's own header for the agreement it keeps with
 * `sideOfUnit`.
 *
 * ## Tint — SUPERSEDED (Iteration 14, floating-HUD task)
 *
 * This used to be where the **viewer's faction accent** (`--faction-accent`) was documented as the
 * header's own root `background` — a full-width tinted strip standing in for the Figma mock's
 * orange. That background is deleted outright by this task (see the file header's CORRECTION): the
 * ask removes the bar entirely, chip backgrounds behind the text are what carry readability now,
 * and there is no longer a full-width surface for any accent colour to tint. Nothing reads
 * `--faction-accent` in this file any more; `hud/useFactionTheme.ts`'s `<FactionTheme/>` itself is
 * untouched; it simply has no consumer left here.
 */
import type { CSSProperties } from 'react'
import { planetId } from '../../engine/types'
import type { PlayerSummary } from '../../engine/types'
import { useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { playerIdForSide } from '../../state/combatModel'
import { combatTitle } from './combatLayout'

/** Left header name (doc 02 §4's table): resolved `PlayerSummary.name` → the raw player id →
 *  `"Opponent"`. A blank/whitespace-only stored name is treated as absent, same discipline
 *  `combatTitle` uses for the planet name. */
function opponentDisplayName(id: string, players: readonly PlayerSummary[]): string {
  const name = players.find((p) => p.id === id)?.name?.trim()
  if (name) return name
  if (id) return id
  return 'Opponent'
}

/** Right header name (doc 02 §4's table): resolved `PlayerSummary.name` → `"You"`. Deliberately no
 *  id fallback — the viewer is always "you", never a raw id string. */
function viewerDisplayName(id: string, players: readonly PlayerSummary[]): string {
  const name = players.find((p) => p.id === id)?.name?.trim()
  return name || 'You'
}

/** [This task] No background, no padding box, no flex row — see the file header's CORRECTION.
 *  `pointer-events: none` so the (now large) empty stretch of band 1 click/drag-throughs to the
 *  scene beneath, the identical pattern `CombatViewport.css`'s `.hud-combat__band--modules`/
 *  `--hands` already use (item 7); every child below re-enables `auto` on itself. */
const HEADER_STYLE: CSSProperties = {
  position: 'relative',
  width: '100%',
  height: '100%',
  boxSizing: 'border-box',
  color: '#fff',
  pointerEvents: 'none',
}

/** `index.css`'s `--space-2` at `--ui-scale: 1` (8px), mirrored as a bare UNSCALED literal —
 *  deliberately, not a shortcut. `buildLayout.ts`'s `space2Px(scale)` exists because THAT shell
 *  scales with `--ui-scale`, so a bare mirror there silently drifts the moment the token's scale
 *  factor changes (hazard H1, that file's own header). The combat shell is the one part of this app
 *  that deliberately does NOT scale (`combatLayout.ts`'s `COMBAT_HEADER_H` doc comment) — at every
 *  resolution `--space-2`'s fixed-px term already resolves to exactly 8, so there is no `scale`
 *  parameter to thread through and this literal IS the resolved value, not a design-time input. */
const SPACE_2_PX = 8

/** Back button — pinned at the literal top-left corner, unchanged position from before this task
 *  (the ask is explicit that it stays there while the bar around it disappears). Independently
 *  `position: absolute` now rather than a flex-row child (the row it used to share with the left
 *  name is gone — see `NAME_EDGE_INSET_PX` for what replaced it), with `pointer-events: auto` to
 *  re-enable input under the now-`none` header root. */
const BACK_BUTTON_STYLE: CSSProperties = {
  position: 'absolute',
  left: 16,
  top: '50%',
  transform: 'translateY(-50%)',
  pointerEvents: 'auto',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 32,
  height: 32,
  border: 'none',
  borderRadius: 6,
  background: 'rgba(0, 0, 0, 0.25)',
  color: 'inherit',
  fontSize: 18,
  lineHeight: 1,
  cursor: 'pointer',
  padding: 0,
}

/** [Live-feedback follow-up, same task] Both names' inset from their own edge — see the file
 *  header's CORRECTION for the full derivation. `48` is the back button's own right edge
 *  (`BACK_BUTTON_STYLE.left` 16 + its own width 32); `2 * SPACE_2_PX` (16) clears it with a visible
 *  gap. The right name has no button to clear but shares the number for left/right symmetry. */
const NAME_EDGE_INSET_PX = 48 + 2 * SPACE_2_PX

/** Shared chip behind each name — see the file header's CORRECTION for why a per-text chip (not a
 *  band-wide scrim or a bare `text-shadow`) is the readability fix, and why `--combat-panel-bg`
 *  through `color-mix` rather than a new colour. `position: absolute` + `pointer-events: auto`:
 *  each name is now independently placed and independently re-enables input, no longer a flex-row
 *  sibling of the back button. */
const NAME_CHIP_STYLE: CSSProperties = {
  position: 'absolute',
  top: '50%',
  transform: 'translateY(-50%)',
  pointerEvents: 'auto',
  boxSizing: 'border-box',
  fontSize: 16,
  fontWeight: 600,
  color: '#fff',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  maxWidth: '32vw',
  minWidth: 0,
  padding: '4px 10px',
  borderRadius: 'var(--radius-md, 6px)',
  background: 'color-mix(in srgb, var(--combat-panel-bg, #0b0d12) 82%, transparent)',
}

const LEFT_NAME_STYLE: CSSProperties = { ...NAME_CHIP_STYLE, left: NAME_EDGE_INSET_PX }
const RIGHT_NAME_STYLE: CSSProperties = { ...NAME_CHIP_STYLE, right: NAME_EDGE_INSET_PX }

/** The title's centring rule, in full (see this file's own header for why): taken out of flow
 *  entirely and pinned to the header root's own centre, independent of either name's width.
 *  [This task] Now also carries the same chip backdrop the names use — see the file header's
 *  CORRECTION. Still `pointer-events: none`: purely decorative text, nothing to click, unchanged
 *  from before this task. */
const TITLE_STYLE: CSSProperties = {
  position: 'absolute',
  left: '50%',
  top: '50%',
  transform: 'translate(-50%, -50%)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 2,
  textAlign: 'center',
  pointerEvents: 'none',
  maxWidth: '40vw',
  boxSizing: 'border-box',
  padding: '4px 12px',
  borderRadius: 'var(--radius-md, 6px)',
  background: 'color-mix(in srgb, var(--combat-panel-bg, #0b0d12) 82%, transparent)',
}

const TITLE_TEXT_STYLE: CSSProperties = {
  fontSize: 18,
  fontWeight: 700,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  maxWidth: '100%',
}

function handleBack(): void {
  useCombatStore.getState().close()
}

export function CombatHeader() {
  const rawPlanetId = useCombatStore((s) => s.planetId)
  const areaIndex = useCombatStore((s) => s.areaIndex)
  const viewerId = useCombatStore((s) => s.viewer)
  const opponentId = useCombatStore((s) => playerIdForSide(s, 'opponent'))

  // Plain field reads, not selectors that allocate — the H3 discipline (doc 08 §5.1): `players` and
  // `planetsMeta` are only ever replaced wholesale by `gameStore.seed()`, never rebuilt per render.
  const players = useGameStore((s) => s.players)
  const planetsMeta = useGameStore((s) => s.catalog.planetsMeta)

  const leftName = opponentDisplayName(opponentId, players)
  const rightName = viewerDisplayName(viewerId, players)
  const planetName = planetsMeta[planetId(rawPlanetId)]?.name ?? null
  const title = combatTitle(planetName, areaIndex)

  return (
    <div className="hud-combat-header" style={HEADER_STYLE}>
      <button
        type="button"
        className="hud-combat-header__back"
        aria-label="Back to map"
        onClick={handleBack}
        style={BACK_BUTTON_STYLE}
      >
        ←
      </button>

      <span
        className="hud-combat-header__name hud-combat-header__name--opponent"
        style={LEFT_NAME_STYLE}
        title={leftName}
      >
        {leftName}
      </span>

      <div className="hud-combat-header__title" style={TITLE_STYLE}>
        <span className="hud-combat-header__title-text" style={TITLE_TEXT_STYLE} title={title}>
          {title}
        </span>
      </div>

      <span
        className="hud-combat-header__name hud-combat-header__name--viewer"
        style={RIGHT_NAME_STYLE}
        title={rightName}
      >
        {rightName}
      </span>
    </div>
  )
}
