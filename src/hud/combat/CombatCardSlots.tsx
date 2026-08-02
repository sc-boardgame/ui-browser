/**
 * CombatCardSlots — the placed standard/reinforcement cards, as flat quads on the ground
 * (doc 05 §3). Mounted by `<CombatSkirmishRows>` (B.5's composition point; that file never edits
 * this one and this file never edits it back).
 *
 * IMPLEMENTED — milestone **C.2**. Two slots per side per skirmish: `standardCard` (inner,
 * `CBT-BG-120`) and `reinforcementCard` (outer, `CBT-BG-130`), read straight off `table.slots` —
 * every position below is `slot.position`/`slot.half` from the real `combatSlots()` table, never a
 * literal. Each slot renders one of **three** states, decided by the pure `combatCardFace()`
 * (`combatCardFace.ts`) so this file stays a thin switch over a unit-tested seam:
 *
 * | State | Renders | When |
 * |---|---|---|
 * | **Empty** | a dashed ground outline at the slot's footprint | `standard === null` **and** this is the viewer's own side |
 * | **Face-up** | `<CardMarker textureUrl={art} />` with the real face | the id resolves, and it is the viewer's side or `faceUp` |
 * | **Hidden** | `<CardMarker textureUrl={cardBackArt} />` — a card **back** | opponent's side, not face-up |
 *
 * ## ⭐ The honesty rule (doc 05 §3, doc 01 §5) — pinned in `combatCardFace.test.ts`, exercised
 * ## end-to-end here in `CombatCardSlots.test.tsx`
 *
 * `PlayerView.of`'s `withoutHiddenBattleCards` redacts opposing sides' card ids to `null`, so on the
 * opponent's side `standard === null` is **ambiguous** between *not yet placed* and *placed but
 * hidden*. Rendering an empty outline there would be a lie half the time. **On the opponent's side,
 * a card slot always renders a card back, never an empty outline.** A back is honest under both
 * readings. This costs nothing in the prototype (the fixture places every card) and is exactly
 * right the moment part two projects a real frame.
 *
 * ## ⚠ CORRECTION (live smoke run + geometry retune — doc 03 §3.1's "CORRECTION 3")
 *
 * The first version of this file passed `<CardMarker>` only `position`, never `slot.half` — so a
 * placed card silently ignored `CARD_W`/the slot table and sized itself from `CardMarker`'s own
 * private `CARD_MARKER_WIDTH` (tuned for the build overlay's parked technology cards) instead,
 * while `EmptyCardOutline` below *did* use `slot.half`. An empty and a filled slot in the same
 * column rendered at different sizes, and the drop hit-test footprint matched neither — measured
 * live at 83×20px against a predicted 79×65px. Fixed by passing `<CardMarker>`'s new `width` prop
 * as `slot.half[0] * 2` on both call sites below — the exact quantity `EmptyCardOutline` already
 * computed its own rectangle from, so the two are now provably the same size (see this file's own
 * test: `CombatCardSlots.test.tsx`'s "an empty outline and a filled card at the same slot are
 * exactly the same size"). A second, independently-investigated hypothesis (a bug in the
 * texture-aspect path itself, `CardMarker.tsx`'s `height = width / aspect`) did NOT reproduce: fed
 * the actual on-disk combat-card dimensions (1354×2089), that formula computes `height/width ===
 * 1.5428`, matching `CARD_ASPECT` to four decimal places. See `CardMarker.tsx`'s own header for the
 * full note.
 *
 * ## Reuse, not reimplementation (H4)
 *
 * The quad is the extracted `<CardMarker>` (C.1) — kept, not forked: its texture-aspect derivation
 * and its `fallbackColor` degrade path (`textureUrl={null}` renders an untextured faction-coloured
 * quad, never a broken texture) are exactly what a card whose art doesn't resolve needs. Card art
 * comes from the ordinary `gameStore.catalog.cards[id].art`, exactly as `<Card>`/`StagingCanvas` do.
 * Card backs come from `state/cardBackArt.ts#cardBackArtFromHeroArt`, resolved from the OWNING
 * player's own `PlayerSummary.heroArt` (never the shared generic fallback unless that player is
 * itself unresolvable) — the same per-leader identity cue, and the same "resolve, then degrade,
 * never throw" two-step shape, `CombatHands.tsx` already uses for the opponent's hand backs.
 * `playerColor()` (`state/palette.ts`) tints an unresolved-art face-up card by its OWNING player's
 * faction colour, mirroring `buildModels.tsx`'s technology branch (`fallbackColor={color}`) rather
 * than a hand-picked hex.
 *
 * ## The rotation decision (doc 05 §2 — read carefully, it settles the C.1 geometry trap)
 *
 * `<CardMarker>`'s new `rotationY` prop composes as `v' = Rx(-90°) · (Ry(rotationY) · v)` under
 * THREE's default XYZ Euler order — the Y-rotation spins the card while it is still a STANDING quad,
 * before the flatten, so a naive `rotationY={side === 'opponent' ? Math.PI : 0}` would NOT put the
 * opponent's card "facing the other way" in any legible sense: C.1 measured that at 180° the card's
 * top edge stays at the FAR side and is mirrored left-right, not flipped near/far.
 *
 * That measurement turns out not to matter here, because **doc 05 §2 does not ask for opposite
 * facings at all** — its own words: *"The build overlay always wants a card facing 'up-screen'; a
 * combat card on the opponent's side should read the same way, **so both sides use the same
 * rotation**."* Neither doc 05 §3 (this file's actual spec) nor doc 03 §3 says the two sides' cards
 * face opposite ways; that phrasing does not appear in either. So: **every card slot below passes no
 * `rotationY` at all**, on both sides — `CardMarker`'s own default (`0`) already produces "top edge
 * away from the camera", which is legible for both a viewer card and an opponent card under this
 * scene's single fixed, non-orbiting camera (unlike the build overlay's staging panel, nothing here
 * ever looks at the board from the opponent's point of view). No outer wrapping `<group
 * rotation={[0, rotationY, 0]}>` is needed because no rotation is being applied in the first place —
 * the prop exists, per doc 05 §2, so a LATER "cards face their owner" tweak is a prop change, and
 * that tweak is explicitly out of scope for this milestone.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { PlayerSummary } from '../../engine/types'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { useCombatStore } from '../../state/combatStore'
import { viewerBattleSide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { playerColor } from '../../state/palette'
import { CardMarker } from '../common/CardMarker'
import { combatCardFace } from './combatCardFace'
import type {
  CombatBattleSide,
  CombatCardPlacement,
  CombatSide,
  CombatSkirmish,
  CombatSlotTable,
  CombatState,
} from './combatTypes'

export interface CombatCardSlotsProps {
  table: CombatSlotTable
}

/** Transient-only tint: `<CardMarker fallbackColor>` is what a card slot shows for the instant
 *  before its real texture (art or back) resolves, or — degenerately — if that texture never does.
 *  A neutral, faction-agnostic grey rather than a guessed hex, kept separate from the per-owner
 *  `playerColor()` tint used for a face-up card's OWN degrade (see the header's H4 note). */
const COMBAT_CARD_NEUTRAL_FALLBACK = '#3a3f4d'

/** The dashed empty-slot outline's colour and dash rhythm. Deliberately translucent (`opacity`
 *  below 1, no `alphaTest`) — doc 08 §5.3's trap is `transparent` combined with a hard `alphaTest`,
 *  which discards fragments outright; this material only ever sets `transparent`, never
 *  `alphaTest`, so it stays merely faint, not invisible. */
const EMPTY_CARD_OUTLINE_COLOR = '#f4f1ea'
const EMPTY_CARD_OUTLINE_OPACITY = 0.55
const EMPTY_CARD_OUTLINE_DASH = 0.08
const EMPTY_CARD_OUTLINE_GAP = 0.06

/** Lift above the `y = 0` ground plane (`CombatBackdrop`'s ground mesh sits exactly there) so the
 *  outline never z-fights with it — the same class of coplanar-mesh concern `CombatBackdrop.tsx`'s
 *  own header discusses for the ground/wall pair, applied here to a ground/line pair instead. */
const EMPTY_CARD_OUTLINE_LIFT = 0.01

/**
 * A dashed rectangle lying flat on the ground at `position`, sized from the slot's own footprint
 * (`half`) — never a hand-picked size, so a retune of `CARD_W`/`CARD_ASPECT` in
 * `combatSceneLayout.ts` resizes this outline automatically.
 *
 * `THREE.LineDashedMaterial` needs a per-vertex `lineDistance` attribute, which `THREE.Line`'s own
 * `computeLineDistances()` normally supplies — but that is an INSTANCE method on a mounted
 * `Line`/`LineSegments` object, reachable only through a ref into a real R3F reconciler. This file
 * (like every other combat-scene file with no `@react-three/fiber` hooks of its own —
 * `CardMarker.tsx`, `CombatBackdrop.tsx`) must stay mountable through PLAIN `react-dom` too, where a
 * ref onto a `<lineSegments>` intrinsic resolves to a generic DOM node with no such method
 * (`CombatCardSlots.test.tsx` mounts it exactly that way, the same trick `CardMarker.test.tsx`/
 * `CombatBackdrop.test.tsx` already established). So the distances are computed by hand, in the
 * `useMemo` below, mirroring `Line.computeLineDistances()`'s own algorithm (cumulative distance
 * between consecutive vertices) rather than calling it on an object that may not exist yet.
 */
function EmptyCardOutline({
  position,
  half,
}: {
  position: [number, number, number]
  half: [number, number]
}) {
  const [hx, hz] = half

  const geometry = useMemo(() => {
    const corners: [number, number][] = [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ]
    const points: number[] = []
    for (let i = 0; i < corners.length; i++) {
      const [x0, z0] = corners[i]
      const [x1, z1] = corners[(i + 1) % corners.length]
      points.push(x0, 0, z0, x1, 0, z1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))

    // Hand-computed cumulative per-vertex distance — see this function's header for why this
    // can't be `line.computeLineDistances()` on a ref.
    const vertexCount = points.length / 3
    const distances: number[] = [0]
    for (let i = 1; i < vertexCount; i++) {
      const dx = points[i * 3] - points[(i - 1) * 3]
      const dy = points[i * 3 + 1] - points[(i - 1) * 3 + 1]
      const dz = points[i * 3 + 2] - points[(i - 1) * 3 + 2]
      distances.push(distances[i - 1] + Math.hypot(dx, dy, dz))
    }
    geo.setAttribute('lineDistance', new THREE.Float32BufferAttribute(distances, 1))
    return geo
  }, [hx, hz])

  const material = useMemo(
    () =>
      new THREE.LineDashedMaterial({
        color: EMPTY_CARD_OUTLINE_COLOR,
        dashSize: EMPTY_CARD_OUTLINE_DASH,
        gapSize: EMPTY_CARD_OUTLINE_GAP,
        transparent: true,
        opacity: EMPTY_CARD_OUTLINE_OPACITY,
      }),
    [],
  )

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  return (
    <lineSegments
      geometry={geometry}
      material={material}
      position={[position[0], position[1] + EMPTY_CARD_OUTLINE_LIFT, position[2]]}
    />
  )
}

/**
 * The opponent's `PlayerId` — mirrors `CombatHands.tsx`'s own `opponentPlayerId` VERBATIM in shape
 * (not imported: `combatModel.ts`, A.1's file, exports no player-id resolver, only
 * `viewerBattleSide`, and this file may not reach into `hud/combat/CombatHands.tsx`, C.3's file, for
 * a private helper). Same spectator fallback: a spectator sees the ATTACKER on the right/viewer
 * side, so the opponent — left — is the DEFENDER.
 */
function opponentPlayerId(s: CombatState): string {
  const rightSide = viewerBattleSide(s) ?? 'ATTACKER'
  return rightSide === 'ATTACKER' ? s.defender : s.attacker
}

/**
 * Which `CombatCardPlacement` belongs to which SCREEN side, for one skirmish — the same
 * engine-axis-to-screen-axis bridge `combatModel.ts`'s `sideOfUnit`/`supportersBySide` apply to
 * units, applied here to a skirmish's two card placements instead. Not itself in `combatModel.ts`
 * (A.1's file, which exports no card-placement resolver), so this is a small local port of the same
 * spectator rule, parameterised on the already-resolved `rightBattleSide` so it isn't recomputed
 * per slot.
 */
function cardsBySide(
  rightBattleSide: CombatBattleSide,
  skirmish: CombatSkirmish,
): Record<CombatSide, CombatCardPlacement> {
  return rightBattleSide === 'ATTACKER'
    ? { viewer: skirmish.attackerCards, opponent: skirmish.defenderCards }
    : { viewer: skirmish.defenderCards, opponent: skirmish.attackerCards }
}

export function CombatCardSlots({ table }: CombatCardSlotsProps) {
  const skirmishes = useCombatStore((s) => s.skirmishes)
  const viewerId = useCombatStore((s) => s.viewer)
  const rightBattleSide = useCombatStore((s) => viewerBattleSide(s) ?? 'ATTACKER')
  const opponentId = useCombatStore((s) => opponentPlayerId(s))
  const catalogCards = useGameStore((s) => s.catalog.cards)
  const players = useGameStore((s) => s.players)

  const playerById = useMemo(
    () => new Map<string, PlayerSummary>(players.map((p) => [p.id as string, p])),
    [players],
  )

  const cardSlots = useMemo(
    () =>
      table.slots.filter((slot) => slot.kind === 'standardCard' || slot.kind === 'reinforcementCard'),
    [table],
  )

  return (
    <>
      {cardSlots.map((slot) => {
        const skirmish = skirmishes[slot.row]
        if (!skirmish) return null

        const placement = cardsBySide(rightBattleSide, skirmish)[slot.side]
        const slotCardId = slot.kind === 'standardCard' ? placement.standard : placement.reinforcement
        const face = combatCardFace(slot.side, slotCardId, placement.faceUp)

        if (face === 'empty') {
          return <EmptyCardOutline key={slot.id} position={slot.position} half={slot.half} />
        }

        const ownerId = slot.side === 'viewer' ? viewerId : opponentId
        const ownerPlayer = playerById.get(ownerId)

        // Sized from the SAME `slot.half` `EmptyCardOutline` uses above — the live-smoke fix (see
        // this file's header CORRECTION). `slot.half[0]` is a half-extent, so the full width is
        // double it; never re-import `CARD_W` here, the slot table is the one source of truth.
        const width = slot.half[0] * 2

        if (face === 'back') {
          return (
            <CardMarker
              key={slot.id}
              textureUrl={cardBackArtFromHeroArt(ownerPlayer?.heroArt)}
              fallbackColor={COMBAT_CARD_NEUTRAL_FALLBACK}
              position={slot.position}
              width={width}
            />
          )
        }

        // face === 'faceUp' — combatCardFace only ever returns this when `slotCardId` resolves.
        const art = slotCardId !== null ? (catalogCards[slotCardId]?.art ?? null) : null
        const fallbackColor = ownerPlayer ? playerColor(ownerPlayer.colorIndex) : COMBAT_CARD_NEUTRAL_FALLBACK
        return (
          <CardMarker
            key={slot.id}
            textureUrl={art}
            fallbackColor={fallbackColor}
            position={slot.position}
            width={width}
          />
        )
      })}
    </>
  )
}
