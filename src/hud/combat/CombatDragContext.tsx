/** CombatDragProvider — the combat viewport's one drag controller. */
import { useCallback, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useCombatStore } from '../../state/combatStore'
import { canDropUnitOn, combatLayoutInput, viewerBattleSide } from '../../state/combatModel'
import { combatAcceptsCard } from '../../live/combatBoard'
import { useCombatDragStore } from './combatDragStore'
import { setCombatPointer } from './combatDragPointer'
import { combatGroundAt, combatSnapRadius, currentCombatField } from './combatFocus'
import { useCombatFocusStore } from './combatFocusStore'
import { combatSlots, nearestSlot } from './combatSceneLayout'
import { candidateSlotsFor, resolveCombatRelease } from './combatDrop'
import type { CombatDropGate, CombatRelease } from './combatDrop'
import { CombatDragContext } from './combatDragApi'
import { SELECT_PRESS_MS } from '../common/useLongPressHover'
import type { CombatDragPayload, CombatSlot, CombatState } from './combatTypes'
// The live release branch. `hud/** → live/**` is the allowed import edge
// (`live/importBoundary.test.ts`); `liveGestures.ts`'s functions are all synchronous and all
// internally gated on `liveModeActive`, so nothing here needs its own guard around a call INTO
// them — only around whether to call them at all vs. the mock switch.
import {
  combatAcceptsUnitDrop,
  combatFrontLineRowOf,
  liveModeActive,
  submitCombatAssignSupport,
  submitCombatPairSkirmish,
  submitCombatPlaceCard,
  submitCombatUnassignSupport,
  submitCombatUnpairSkirmish,
  submitCombatUnplaceCard,
} from '../../live/liveGestures'
import { useCombatReseedEpoch } from '../../live/liveReact'
import { confirmedRowCount, useCombatPairDraftStore } from './combatPairDraftStore'
import { ADOPT_FIRST_POINTER_ID, beginPointerSession } from '../common/dnd/pointerSession'
import './CombatDragContext.css'

export interface CombatDragProviderProps {
  children: ReactNode
}

/**
 * Band 2's two opaque staging panels — `CombatStagingArea.tsx`'s own `hud-combat-staging` class
 * (`CombatStagingArea.css`), read live rather than registered through a ref, because (unlike
 * `hud/build/stagingDropTarget.ts`'s cross-PORTAL problem) the panels and this provider are
 * already in the same mounted tree — `<CombatDragProvider>` wraps both `<CombatScene/>` and
 * `<CombatChrome/>` in `CombatViewport.tsx`.
 */
function stagingPanelRects(): DOMRect[] {
  if (typeof document === 'undefined') return []
  return Array.from(document.querySelectorAll<HTMLElement>('.hud-combat-staging')).map((el) =>
    el.getBoundingClientRect(),
  )
}

function pointInRect(rect: DOMRect, clientX: number, clientY: number): boolean {
  return (
    clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
  )
}

/**
 * Whether `(clientX, clientY)` currently lands on one of band 2's opaque staging panels — the
 * exact condition under which `<CombatDragGhost>`'s 3D model, painted BELOW the DOM chrome, is
 * invisible.
 */
function overStagingPanel(clientX: number, clientY: number): boolean {
  return stagingPanelRects().some((rect) => pointInRect(rect, clientX, clientY))
}

/**
 * Move the DOM ghost to the pointer, imperatively (`style.transform`, never React state) — the
 * same `translate(...) translate(-50%, -50%)` idiom `BuildDragContext.tsx`'s own `moveGhostTo`
 * uses, so the node is a real reference to move only when it exists; a `null` ref (the first
 * call inside `startDrag`, before React has mounted the ghost for this gesture — Build's own
 * file has the identical one-frame gap) is a harmless no-op.
 */
function positionDomGhost(el: HTMLDivElement | null, clientX: number, clientY: number): void {
  if (!el) return
  el.style.transform = `translate(${clientX}px, ${clientY}px) translate(-50%, -50%)`
}

/** Show/hide the DOM ghost by `visibility`, never `display` (no reflow on a per-move write) and
 *  never React state (this component's own render-frequency rule — see the header's continuous vs.
 *  discrete table). A `null` ref is a no-op, matching `positionDomGhost` above. */
function setDomGhostOccluded(el: HTMLDivElement | null, occluded: boolean): void {
  if (!el) return
  el.style.visibility = occluded ? 'visible' : 'hidden'
}

/**
 * The viewport's own aspect, read off `window` — valid because the combat canvas is full-bleed
 * (`inset: 0`) inside a full-viewport modal (`COMBAT_PLACEMENT`), so the canvas's aspect and the
 * window's are the same number by construction — the same reasoning `CombatViewport.tsx`'s own
 * `useViewportAspect` states, applied here outside React for the same reason `resolveReleaseAt`
 * below reads `combatLayoutInput` off `getState` rather than a memoized prop.
 */
function viewportAspect(): number {
  if (typeof window === 'undefined') return 1
  return window.innerWidth / Math.max(1, window.innerHeight)
}

/** The pointerup hit test — doc 04 §2's `resolve:` step. */
function resolveReleaseAt(
  payload: CombatDragPayload,
  clientX: number,
  clientY: number,
): CombatRelease {
  const state = useCombatStore.getState()
  const listed = listedRowAt(clientX, clientY)
  if (listed !== null)
    return resolveCombatRelease(payload, slotInRow(payload, listed, state), state)
  const table = currentCombatField(state, viewportAspect())
  const ground = combatGroundAt(table, clientX, clientY, window.innerWidth, window.innerHeight)
  const candidates = candidateSlotsFor(payload, table, state, unitGate(state))
  const slot = nearestSlot({ x: ground[0], z: ground[2] }, candidates, combatSnapRadius(table))
  return resolveCombatRelease(payload, slot, state)
}

/**
 * Which battle side `unitId` belongs to, or `null` for an unknown/dangling id — a plain data
 * comparison against `CombatState.attacker`/`defender`, used only to file a `'pair'` release's
 * unit into the right half of {@link useCombatPairDraftStore}'s row.
 */
function unitBattleSide(state: CombatState, unitId: string): 'ATTACKER' | 'DEFENDER' | null {
  const unit = state.units[unitId]
  if (!unit) return null
  if (unit.owner === state.attacker) return 'ATTACKER'
  if (unit.owner === state.defender) return 'DEFENDER'
  return null
}

/**
 * Never calls a `combatStore` action; only reads it (`useCombatStore.getState`, for the
 * unit-owner lookup a `'pair'` release needs) and writes only the LOCAL {@link
 * useCombatPairDraftStore}. Every other kind routes straight through one of
 * `live/liveGestures.ts`'s `submitCombat*` functions, which are themselves the only thing that
 * ever reaches the wire.
 */
function applyLiveRelease(release: CombatRelease): void {
  switch (release.kind) {
    case 'pair': {
      const side = unitBattleSide(useCombatStore.getState(), release.unitId)
      if (!side) break // dangling/unknown id — degrade, never throw
      const draft = useCombatPairDraftStore.getState()
      draft.place(release.row, release.unitId, side)
      // Re-read AFTER place — `rows` was just replaced, so a stale local binding of `draft`
      // would still be correct here since `place` returns void and we re-derive from `getState`.
      const row = useCombatPairDraftStore.getState().rows[release.row]
      if (row?.attackerUnit && row?.defenderUnit) {
        // `PairSkirmish` appends, so the pair will land at the next confirmed row — move the draft
        // there first, so the other rows' drafted halves stay where the player put them (#104).
        draft.moveRow(release.row, confirmedRowCount(useCombatStore.getState().skirmishes))
        submitCombatPairSkirmish(row.attackerUnit, row.defenderUnit)
      }
      break
    }
    case 'unpair': {
      const draft = useCombatPairDraftStore.getState()
      const draftedRow = draft.rows.findIndex(
        (r) => r.attackerUnit === release.unitId || r.defenderUnit === release.unitId,
      )
      if (draftedRow !== -1) {
        // A pairing that never left this client — nothing to unpair on the server, so nothing is
        // submitted; only the local aim is withdrawn.
        draft.remove(release.unitId)
        break
      }
      const serverRow = combatFrontLineRowOf(release.unitId)
      if (serverRow !== null) submitCombatUnpairSkirmish(serverRow)
      break
    }
    case 'assign':
      submitCombatAssignSupport(release.unitId, release.row)
      break
    case 'unassign':
      submitCombatUnassignSupport(release.unitId)
      break
    case 'placeCard':
      submitCombatPlaceCard(release.row, release.cardId, release.slot)
      break
    case 'returnCard':
      submitCombatUnplaceCard(release.row, release.slot)
      break
    case 'none':
      break
  }
}

const unitGate = (state: CombatState): CombatDropGate =>
  liveModeActive() ? combatAcceptsUnitDrop : (u, s) => canDropUnitOn(state, u, s)

/** Everywhere the piece may go, whichever skirmish is on show. */
function slotsAnywhere(payload: CombatDragPayload, state: CombatState): CombatSlot[] {
  const table = combatSlots(combatLayoutInput(state), viewportAspect())
  return candidateSlotsFor(payload, table, state, unitGate(state))
}

/** The skirmish whose entry in the list lies under the pointer. */
function listedRowAt(clientX: number, clientY: number): number | null {
  const entry = document.elementFromPoint?.(clientX, clientY)?.closest('[data-skirmish]')
  return entry ? Number(entry.getAttribute('data-skirmish')) : null
}

/** The place a piece takes when it is dropped on a skirmish as a whole. */
function slotInRow(payload: CombatDragPayload, row: number, state: CombatState): CombatSlot | null {
  const slots = slotsAnywhere(payload, state).filter((s) => s.row === row)
  if (payload.kind === 'combatUnit') return slots[0] ?? null
  const { cardId } = payload
  if (cardId === null) return null
  const free = slots.find(({ kind }) => {
    const slot = kind === 'standardCard' ? 'standard' : 'reinforcement'
    if (liveModeActive()) return combatAcceptsCard(row, cardId, slot)
    const { attackerCards, defenderCards } = state.skirmishes[row]!
    return (viewerBattleSide(state) === 'DEFENDER' ? defenderCards : attackerCards)[slot] === null
  })
  return free ?? null
}

/** A press that travels no further than this is a tap. Fingers wobble more than a mouse. */
const TAP_TRAVEL_PX = 8

/** Whether a tap may pick this piece: it can go somewhere right now, and it is not a card already
 *  lying on the field (tapping that one shows it large). */
function canPick(payload: CombatDragPayload): boolean {
  const state = useCombatStore.getState()
  if (payload.kind === 'combatCard') {
    const { cardId, from } = payload
    if (from.kind !== 'hand' || cardId === null || !state.hands.viewer.includes(cardId))
      return false
  }
  if (payload.kind === 'combatUnit' && !state.units[payload.unitId]) return false
  return slotsAnywhere(payload, state).length > 0
}

export function CombatDragProvider({ children }: CombatDragProviderProps) {
  const begin = useCombatDragStore((s) => s.begin)
  const endDrag = useCombatDragStore((s) => s.end)
  const pairSkirmish = useCombatStore((s) => s.pairSkirmish)
  const unpairSkirmish = useCombatStore((s) => s.unpairSkirmish)
  const assignSupport = useCombatStore((s) => s.assignSupport)
  const unassignSupport = useCombatStore((s) => s.unassignSupport)
  const placeCombatCard = useCombatStore((s) => s.placeCombatCard)
  const unplaceCombatCard = useCombatStore((s) => s.unplaceCombatCard)
  // Discrete reads (once per gesture — `begin`/`end` are the only writers), exactly the same
  // shape `<CombatDragGhost>` already reads this store with for ITS OWN render decision. Drives
  // only whether the DOM ghost node exists at all; its per-move position/visibility are
  // imperative writes below, never React state.
  const dragging = useCombatDragStore((s) => s.dragging)
  const payload = useCombatDragStore((s) => s.payload)

  const payloadRef = useRef<CombatDragPayload | null>(null)
  // The floating DOM ghost's own node — imperatively positioned/shown by `onMove`/`startDrag`
  // below, never through React state.
  const domGhostRef = useRef<HTMLDivElement | null>(null)
  // `null` whenever no gesture is in flight.
  const teardownRef = useRef<(() => void) | null>(null)
  const picked = useCombatDragStore((s) => s.picked)
  const pick = useCombatDragStore((s) => s.pick)
  const clearPick = useCombatDragStore((s) => s.clearPick)

  // `'none'` is silent: the dragged unit/card's disappearance from its source is a render-time
  // filter, not a state mutation (`StagingCanvas.ParkedItem`'s pattern, and `CombatHands.tsx`'s
  // equivalent for cards), so a plain miss has nothing in the store to undo.
  const applyRelease = useCallback(
    (release: CombatRelease) => {
      clearPick()
      if ('row' in release) useCombatFocusStore.getState().show(release.row)
      if (liveModeActive()) {
        applyLiveRelease(release)
        return
      }
      switch (release.kind) {
        case 'pair':
          pairSkirmish(release.unitId, release.row)
          break
        case 'unpair':
          unpairSkirmish(release.unitId)
          break
        case 'assign':
          assignSupport(release.unitId, release.row)
          break
        case 'unassign':
          unassignSupport(release.unitId)
          break
        case 'placeCard':
          placeCombatCard(release.cardId, release.row, release.slot)
          break
        case 'returnCard':
          unplaceCombatCard(release.row, release.slot)
          break
        case 'none':
          break
      }
    },
    [
      clearPick,
      pairSkirmish,
      unpairSkirmish,
      assignSupport,
      unassignSupport,
      placeCombatCard,
      unplaceCombatCard,
    ],
  )

  // The pair draft's ONLY clear trigger — this file's header. `useCombatReseedEpoch`
  // (`live/liveReact.ts`) is a `useSyncExternalStore` read of `liveGestures.ts`'s module-scope
  // reseed counter, bumped once per ACCEPTED frame by `useCombatLifecycle`, immediately before
  // `openCombat`.
  const reseedEpoch = useCombatReseedEpoch()
  useEffect(() => {
    const combat = useCombatStore.getState()
    const draft = useCombatPairDraftStore.getState()
    if (!combat.open || combat.step !== 'ESTABLISH_SKIRMISHES') {
      draft.clear()
      return
    }
    draft.reconcile(combat.skirmishes, new Set(Object.keys(combat.units)))
  }, [reseedEpoch])

  const startDrag = useCallback(
    (payload: CombatDragPayload, clientX: number, clientY: number, onClick?: () => void) => {
      // Defensive: tear down a STALE previous gesture's listeners first, so a re-entrant startDrag
      // (should not happen with one pointer, but a misbehaving caller could) cannot leak them.
      teardownRef.current?.()

      const startedAt = performance.now()
      payloadRef.current = payload
      begin(payload)
      setCombatPointer(clientX, clientY)
      // Best-effort: `domGhostRef.current` is still `null` here on the very first gesture (React has
      // not yet committed the `dragging`-gated mount from `begin()` above) — a harmless no-op, the
      // same one-frame gap `BuildDragContext.tsx`'s own `startDrag` accepts for its `moveGhostTo`
      // call. It self-heals on the first real `pointermove`, below.
      positionDomGhost(domGhostRef.current, clientX, clientY)
      setDomGhostOccluded(domGhostRef.current, overStagingPanel(clientX, clientY))

      const onMove = (ev: PointerEvent) => {
        // Continuous value only — no React state, no store write.
        setCombatPointer(ev.clientX, ev.clientY)
        // Also continuous, also imperative: the DOM ghost tracks the pointer directly and shows
        // itself only while occluding opaque staging chrome, so the two ghosts read as one
        // continuous object as the pointer crosses the band boundary — whichever one is
        // currently hidden costs nothing extra to keep updating underneath.
        positionDomGhost(domGhostRef.current, ev.clientX, ev.clientY)
        const listed = listedRowAt(ev.clientX, ev.clientY)
        setDomGhostOccluded(
          domGhostRef.current,
          listed !== null || overStagingPanel(ev.clientX, ev.clientY),
        )
        if (listed !== null) useCombatFocusStore.getState().show(listed)
      }

      const finish = (release: CombatRelease) => {
        teardownRef.current = null
        payloadRef.current = null
        endDrag()
        applyRelease(release)
      }

      const onUp = (ev: PointerEvent) => {
        const active = payloadRef.current
        if (active && Math.hypot(ev.clientX - clientX, ev.clientY - clientY) <= TAP_TRAVEL_PX) {
          teardownRef.current = null
          payloadRef.current = null
          endDrag()
          // A long press reads the card; only a short one picks it.
          if (onClick) onClick()
          else if (performance.now() - startedAt < SELECT_PRESS_MS && canPick(active)) pick(active)
          return
        }
        finish(active ? resolveReleaseAt(active, ev.clientX, ev.clientY) : { kind: 'none' })
      }

      const onCancel = () => {
        const active = payloadRef.current
        // "Treated as a miss" — resolved with slot=null directly, bypassing the ground
        // computation entirely.
        finish(
          active ? resolveCombatRelease(active, null, useCombatStore.getState()) : { kind: 'none' },
        )
      }

      // Follows one pointer, so a second finger lifting cannot end this drag.
      teardownRef.current = beginPointerSession(document.body, ADOPT_FIRST_POINTER_ID, {
        onMove,
        onUp,
        onCancel,
      })
    },
    [begin, endDrag, applyRelease, pick],
  )

  // The second tap of a tap-tap placement may land on the battlefield itself, not only on the board.
  useEffect(() => {
    if (!picked) return
    let down: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      const onField = e.target instanceof Element && e.target.closest('.hud-combat canvas') !== null
      const inPanel =
        e.target instanceof Element && e.target.closest('.hud-combat__chrome') !== null
      // A click beside a card shown large only closes it.
      const reading = document.querySelector('.hud-card-enlarged') !== null
      down = onField && !inPanel && !reading ? { x: e.clientX, y: e.clientY } : null
    }
    const onUp = (e: PointerEvent) => {
      const start = down
      down = null
      if (!start || payloadRef.current) return
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_TRAVEL_PX) return
      const release = resolveReleaseAt(picked, e.clientX, e.clientY)
      if (release.kind === 'pair' || release.kind === 'assign' || release.kind === 'placeCard') {
        applyRelease(release)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      clearPick()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', onUp)
    // Capture on window: ahead of the battle window's own Escape, which would close it.
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [picked, applyRelease, clearPick])

  // A picked piece stays picked only while it can still go somewhere.
  const step = useCombatStore((s) => s.step)
  useEffect(() => {
    if (picked && !canPick(picked)) clearPick()
  }, [picked, reseedEpoch, step, clearPick])

  // Unmount mid-drag (this file's header): remove any still-attached listeners and reset the
  // discrete drag state, but resolve NOTHING — `assignSupport`/`unassignSupport` are never called
  // here, because `combatStore` was never touched mid-gesture in the first place.
  useEffect(() => {
    return () => {
      teardownRef.current?.()
      payloadRef.current = null
      endDrag()
      clearPick()
    }
  }, [endDrag, clearPick])

  return (
    <CombatDragContext.Provider value={{ startDrag, release: applyRelease }}>
      {children}
      {/*
       * The DOM ghost — mounted whenever a gesture is live, regardless of payload kind;
       * `positionDomGhost`/`setDomGhostOccluded` above are what decide whether it is actually
       * VISIBLE at any given pointer position. `aria-hidden`: purely a visual stand-in for the
       * 3D ghost, which already carries the drag's real semantics.
       */}
      {dragging && payload && (
        <div ref={domGhostRef} className="hud-combat-drag-ghost" aria-hidden="true">
          {payload.kind === 'combatUnit' ? (
            <span className="hud-combat-drag-ghost__unit" style={{ background: payload.color }} />
          ) : (
            <span
              className="hud-combat-drag-ghost__card"
              style={
                payload.art
                  ? { backgroundImage: `url(${payload.art})` }
                  : { background: payload.color }
              }
            />
          )}
        </div>
      )}
    </CombatDragContext.Provider>
  )
}
