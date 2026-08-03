/**
 * CombatHeader — band 1: back button, both player names, the centred title (doc 02 §4).
 *
 * Milestone **B.2**. Renders straight off `useCombatStore`/`useGameStore` — **no props** (doc 02
 * §4's own contract: the back button calls `useCombatStore.getState().close()` directly, so
 * threading an `onBack` through `<CombatChrome>` would buy nothing; `<Modal>`'s own `×` calls the
 * same action — one action, not two).
 *
 * ```
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ [←]  Player 1                Combat — Tarsonis Area 1               Player 2 │
 * └──────────────────────────────────────────────────────────────────────────┘
 * ```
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
 * ## Tint
 *
 * The header is tinted with the **viewer's faction accent** (`--faction-accent`, kept in sync
 * globally by `hud/useFactionTheme.ts`'s `<FactionTheme/>`), *not* the orange of the Figma mock —
 * that orange is placeholder chrome and the repo has one accent system already. Set as this
 * component's own root background (falling back to `--panel-accent` then a literal teal so a jsdom
 * test with no `<FactionTheme/>` mounted still renders something), not on `.hud-combat__band--header`
 * — B.1 owns that band container's CSS and this milestone must not edit `CombatViewport.css`.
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

const HEADER_STYLE: CSSProperties = {
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  width: '100%',
  height: '100%',
  boxSizing: 'border-box',
  padding: '0 16px',
  background: 'var(--faction-accent, var(--panel-accent, #3ad0b0))',
  color: '#fff',
  overflow: 'hidden',
}

const SIDE_GROUP_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--space-2, 8px)',
  minWidth: 0,
  flex: '0 1 auto',
}

const BACK_BUTTON_STYLE: CSSProperties = {
  flex: '0 0 auto',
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

const NAME_STYLE: CSSProperties = {
  fontSize: 16,
  fontWeight: 600,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  maxWidth: '32vw',
  minWidth: 0,
}

/** The title's centring rule, in full (see this file's own header for why): taken out of flow
 *  entirely and pinned to the header root's own centre, independent of either name's width. */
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
      <div className="hud-combat-header__side hud-combat-header__side--left" style={SIDE_GROUP_STYLE}>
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
          style={NAME_STYLE}
          title={leftName}
        >
          {leftName}
        </span>
      </div>

      <div className="hud-combat-header__title" style={TITLE_STYLE}>
        <span className="hud-combat-header__title-text" style={TITLE_TEXT_STYLE} title={title}>
          {title}
        </span>
      </div>

      <span
        className="hud-combat-header__name hud-combat-header__name--viewer"
        style={NAME_STYLE}
        title={rightName}
      >
        {rightName}
      </span>
    </div>
  )
}
