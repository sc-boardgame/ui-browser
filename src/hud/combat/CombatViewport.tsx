/** CombatViewport — the full-screen combat modal. */
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Modal } from '../common/Modal'
import { useCombatStore } from '../../state/combatStore'
import { CombatScene } from './CombatScene'
import { CombatChrome } from './CombatChrome'
import { CombatDragProvider } from './CombatDragContext'
// Was `{ CombatRetreatPrompt, CombatRetreatPickBar }`.
import { CombatRetreatNotice } from './CombatRetreatNotice'
import { combatRetreatOwed } from './combatRetreatOwed'
// The Step-7 cloak-withdrawal handoff — its own independent pick flag, sharing this file's
// existing hide mechanism (`hud-combat-modal--picking`, already generic over "some pick is
// running"). See `CombatCloakWithdrawalPrompt.tsx`'s header for why it is a second flag, not a
// reuse of the retreat one.
import {
  CombatCloakWithdrawalPrompt,
  CombatCloakWithdrawalPickBar,
} from './CombatCloakWithdrawalPrompt'
import { COMBAT_PLACEMENT, combatBandVars } from './combatLayout'
import { combatSlots, combatPanLimit } from './combatSceneLayout'
import { combatField } from './combatFocus'
import { useCombatFocusStore } from './combatFocusStore'
import { useFollowBattle } from './useCombatFocus'
import type { CombatLayoutInput, CombatSlotTable } from './combatTypes'
import { useSkipEmptyAbilityStep } from '../../live/emptyAbilityStep'
import { useCombatLifecycle, useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
// The destination-pick flag — see the header's "THE HIDE MECHANISM". Read-only here: this
// component never arms a pick, it only reacts to one.
import {
  endCloakWithdrawalPick,
  cloakWithdrawalPickActive,
  subscribeCloakWithdrawalPick,
} from '../../live/liveGestures'
// `isSpectator` is needed here now that the hide is driven by the retreat obligation itself
// rather than by a pick flag — `combatRetreatOwed` takes it as a parameter so the notice and
// this component can never disagree about who is being asked.
import { isSpectator } from '../../state/combatModel'
import './CombatViewport.css'

/** Stands in for the battle while the viewport is closed. */
const NO_BATTLE: CombatLayoutInput = { rowCount: 0, supportCounts: { viewer: [], opponent: [] } }

/**
 * The live viewport aspect (width/height), read off `window` rather than R3F's `useThree` — this
 * component sits OUTSIDE the `<Canvas>` (it is what decides whether to mount one), so the
 * `useStagingAspect`-style in-canvas hook doc 03 uses for the drag's per-frame maths is not
 * reachable here.
 */
function useViewportAspect(): number {
  const [aspect, setAspect] = useState<number>(() =>
    typeof window === 'undefined' ? 1 : window.innerWidth / Math.max(1, window.innerHeight),
  )
  useEffect(() => {
    function onResize() {
      setAspect(window.innerWidth / Math.max(1, window.innerHeight))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return aspect
}

export function CombatViewport() {
  // ⚠ FIRST, and above the `if (!open) return null` below: the live observer that OPENS this
  // viewport. It has to run while the store is closed — that is the entire point of mounting
  // this component unconditionally.
  const concluded = useCombatLifecycle()
  useSkipEmptyAbilityStep()

  // Whole-store subscription (no selector): this component's OWN job is to react to any battle
  // change and re-derive the geometry, so unlike `selectStaging`/`selectHand` there is no
  // narrower snapshot to take — it needs the current `CombatState` wholesale. Zustand re-renders
  // on every `set`, which is what "re-derive when the battle changes" means here.
  const combat = useCombatStore()
  const { open, close } = combat
  const aspect = useViewportAspect()

  // ⭐⭐ Does this seat owe a retreat right now? This REPLACED a `useSyncExternalStore` read of an
  // armed-pick flag: there is no pick to arm any more, because there is no in-viewport
  // affordance that could arm one.
  useLiveLegalSeq()
  const retreatOwed = combatRetreatOwed(useIsLiveMode(), isSpectator(combat))
  // The Step-7 cloak-withdrawal pick — its own independent flag, read the identical way. The two
  // can never both be `true` at once, but the hide mechanism below does not need to know that —
  // it only needs "is EITHER pick running".
  const pickingCloakWithdrawal = useSyncExternalStore(
    subscribeCloakWithdrawalPick,
    cloakWithdrawalPickActive,
    cloakWithdrawalPickActive,
  )
  // The two reasons this viewport gets out of the way, OR'd exactly as before.
  //
  // ⚠ `retreatOwed` needs NO reconciling disarm, unlike the pick flags: it is not a latch.
  const pickingDestination = retreatOwed || pickingCloakWithdrawal

  // The reconciling disarm, for the one remaining armed pick. `cloakWithdrawalPickActive` is
  // deliberately PURE (`armed && legal still offers the destination`), so when an offer
  // disappears the snapshot goes `false` while the flag is still armed.
  useEffect(() => {
    if (!pickingCloakWithdrawal) endCloakWithdrawalPick()
  }, [pickingCloakWithdrawal])

  useFollowBattle()
  const row = useCombatFocusStore((s) => s.row)
  const stage = useCombatFocusStore((s) => s.stage)
  const table = useMemo<CombatSlotTable>(
    () => (open ? combatField(combat, row, stage, aspect) : combatSlots(NO_BATTLE, aspect)),
    [open, combat, row, stage, aspect],
  )
  const { distance } = table
  const panLimit = useMemo(
    () => (open && !table.focus ? combatPanLimit(table.halfExtentX, aspect, distance) : 0),
    [open, table, aspect, distance],
  )

  if (!open) return null

  return (
    <Modal
      open={open}
      onClose={close}
      ariaLabel="Combat"
      placement={COMBAT_PLACEMENT}
      dismissOnClickAway={false}
      // Escape belongs to the pick bar while a destination pick runs — cancelling a pick must
      // never close the window the battle is about to conclude in.
      dismissOnEscape={!pickingDestination}
      // ⭐ *"There is an unnecessary close button in the top right corner in the combat ui."*
      showClose={false}
      // The hide, and the whole of it: `--picking` is `visibility: hidden` on `.hud-combat` +
      // `pointer-events: none` on this panel. The class is ADDED, never swapped —
      // `hud-combat-modal`'s own placement/z-index/background rules all still apply, and
      // `combatStore.open` is untouched, which is what keeps the terminal latch armed.
      className={
        pickingDestination ? 'hud-combat-modal hud-combat-modal--picking' : 'hud-combat-modal'
      }
    >
      <div
        className={`hud-combat${table.focus ? ' hud-combat--focus' : ''}`}
        style={combatBandVars() as CSSProperties}
      >
        <CombatDragProvider>
          <CombatScene table={table} distance={distance} />
          <CombatChrome panLimit={panLimit} concluded={concluded} />
        </CombatDragProvider>
        {/*
         * `<CombatRetreatPrompt/>` stood here, INSIDE `.hud-combat`. Its replacement is mounted
         * OUTSIDE this div instead, beside the cloak pick bar — see the sibling mount below for
         * why (this subtree is `visibility: hidden` for the whole time a retreat is owed, so a
         * notice rendered here would be invisible in exactly the situation it exists for).
         */}
        {/*
         * The Step-7 cloak-withdrawal handoff. Mounted here for the same reason: floats
         * absolutely over the whole viewport, takes no band flow space, and renders `null` by
         * itself whenever no cloak withdrawal is on offer to this seat, in mock mode, and for a
         * spectator.
         */}
        <CombatCloakWithdrawalPrompt />
      </div>
      {/*
       * ⭐ The retreat notice — mounted as a SIBLING of `.hud-combat`, deliberately OUTSIDE the
       * subtree `hud-combat-modal--picking` hides.
       */}
      <CombatRetreatNotice />
      {/* Same reasoning, own independent pick — see the import comment above. */}
      <CombatCloakWithdrawalPickBar />
    </Modal>
  )
}
