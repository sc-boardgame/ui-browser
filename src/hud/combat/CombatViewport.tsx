/** CombatViewport — the full-screen combat modal. */
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Modal } from '../common/Modal'
import { useCombatStore } from '../../state/combatStore'
import { CombatScene } from './CombatScene'
import { CombatChrome } from './CombatChrome'
import { CombatDragProvider } from './CombatDragContext'
// The Step-7 cloak-withdrawal handoff — its own independent pick flag, with the
// hide mechanism (`hud-combat-modal--picking`, already generic over "some pick is
// running").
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
import { useCombatLifecycle, useLiveLegalSeq } from '../../live/liveReact'
// The destination-pick flag — see the header's "THE HIDE MECHANISM". Read-only here: this
// component never arms a pick, it only reacts to one.
import {
  endCloakWithdrawalPick,
  cloakWithdrawalPickActive,
  subscribeCloakWithdrawalPick,
} from '../../live/liveGestures'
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

  useLiveLegalSeq()
  // The Step-7 cloak-withdrawal pick, answered on the map: the viewport steps aside for it.
  const pickingCloakWithdrawal = useSyncExternalStore(
    subscribeCloakWithdrawalPick,
    cloakWithdrawalPickActive,
    cloakWithdrawalPickActive,
  )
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
      dismissOnEscape={!pickingCloakWithdrawal}
      // ⭐ *"There is an unnecessary close button in the top right corner in the combat ui."*
      showClose={false}
      // The hide, and the whole of it: `--picking` is `visibility: hidden` on `.hud-combat` +
      // `pointer-events: none` on this panel. The class is ADDED, never swapped —
      // `hud-combat-modal`'s own placement/z-index/background rules all still apply, and
      // `combatStore.open` is untouched, which is what keeps the terminal latch armed.
      className={
        pickingCloakWithdrawal ? 'hud-combat-modal hud-combat-modal--picking' : 'hud-combat-modal'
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
         * The Step-7 cloak-withdrawal handoff. Floats
         * absolutely over the whole viewport, takes no band flow space, and renders `null` by
         * itself whenever no cloak withdrawal is on offer to this seat, in mock mode, and for a
         * spectator.
         */}
        <CombatCloakWithdrawalPrompt />
      </div>
      {/* Outside `.hud-combat`, which is hidden while the pick runs. */}
      <CombatCloakWithdrawalPickBar />
    </Modal>
  )
}
