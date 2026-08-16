/**
 * CombatViewport — the full-screen combat modal (Iteration 8 part one, doc 02 §1 / §3 / §5).
 *
 * Milestone **B.1**. Owns this file, `CombatChrome.tsx` and `CombatViewport.css`.
 *
 * ## The architecture, in one sentence
 *
 * **The combat viewport is the app's own architecture, scaled down into a modal:** one full-bleed
 * `<Canvas>` for the 3D battlefield, with a `pointer-events: none` DOM overlay on top of it
 * carrying the header, the staging panels, the modules strip and the hands — each of which
 * re-enables `pointer-events: auto` on itself. That is exactly what `src/App.tsx` does
 * (`<MapViewport/>` + `<HudOverlay/>`), and it is what makes the ask's *"3d scope: main area,
 * skirmishes, placed cards"* fall out naturally: the things in 3D are the things in the canvas.
 *
 * ```
 * ┌─ CombatViewport ─────────────────────────────── (Modal, full-screen) ─┐
 * │  <CombatScene/>    ONE <Canvas>, position:absolute; inset:0; z:0      │
 * │  <CombatChrome/>   DOM overlay, inset:0; pointer-events:none          │
 * └───────────────────────────────────────────────────────────────────────┘
 * ```
 *
 * ## Why the geometry derivation is skipped while closed
 *
 * `combatSlots`/`combatCameraDistance`/`combatPanLimit` (`combatSceneLayout.ts`, A.3) derive the
 * battlefield's 3D geometry. There is no reason to run that derivation for a modal nobody can see,
 * so it is gated on `open` inside each `useMemo`'s BODY (the hooks themselves still run
 * unconditionally, every render, same order — the closed path never becomes a *conditional hook
 * call*, only a conditional computation). One consequence worth stating: this also means the closed
 * path never depends on A.3's implementation being present, which is what keeps this component
 * (and `HudOverlay`, which mounts it unconditionally) renderable throughout Wave 2 regardless of
 * A.3's own landing order.
 *
 * ## Mount point and layering (doc 02 §5)
 *
 * Mounted in `src/hud/HudOverlay.tsx` as a sibling after `<FactionPicker/>`, **inside**
 * `<PopLayerProvider>` — it must be inside for `Modal`'s portal to find the pop-layer node.
 *
 * Follows the same discipline `<BuildOverlay>`, `<SetupStaging>` and `<FactionPicker>` all state in
 * their own headers: **mounted unconditionally, renders `null` itself** when the store is closed.
 * ⚠ That is also doc 08 §8's second named crash class — *a component gated on a condition that was
 * never true never appears at all*, which Iteration 7's live smoke run caught and no unit test did.
 * `CombatViewport.test.tsx`'s zero-DOM-footprint test is this milestone's guard against exactly
 * that: it mounts the component with the store OPEN and asserts real DOM is produced, not just that
 * the closed path renders nothing.
 *
 * ## ⚠⚠ The unconditional mount is now LOAD-BEARING (Iteration 9, milestone E.1, doc 02 §E.2)
 *
 * Part one's header called the unconditional mount *"consistency"* rather than necessity — the debug
 * button needed nothing observed. **That is no longer true.** This component mounts
 * `useCombatLifecycle()` (`live/liveReact.ts`, A.4), the observer that opens the viewport when the
 * server pushes a frame whose top entry is a `BattleFrame` and reseeds it on every subsequent frame.
 * **That hook must run while `open === false`** — an observer mounted behind the state it observes
 * can never observe it, which is exactly doc 08 §8's crash class one level up. So the hook is called
 * BEFORE this component's `if (!open) return null`, unconditionally, on every render, and
 * `CombatViewport.test.tsx` asserts a closed store is opened by a frame rather than merely asserting
 * the open path works.
 *
 * **Do not move `useCombatLifecycle()` below the early return, and do not gate this component's
 * mount in `HudOverlay.tsx`.** Either change compiles, passes every geometry test, and makes the
 * viewport never appear in a real game.
 *
 * The hook is a no-op outside live mode (it never calls `openCombat` there), so the mock/debug path
 * and the byte-identical-closed-DOM guarantee are both unchanged.
 *
 * ## ⚠⚠⚠ The terminal latch (this task) — the battle concluding no longer CLOSES the viewport
 *
 * `useCombatLifecycle()` used to close the viewport the instant a reseed carried no open
 * `BattleFrame` — which, because the engine can auto-transition a battle all the way through its
 * last three steps and straight to conclusion inside ONE command response (see that hook's own
 * CORRECTION for the full citation), meant a player who clicked to resolve their FINAL skirmish saw
 * the combat window vanish instantly, showing them nothing. It no longer closes on its own: it now
 * also returns `concluded: boolean` — `true` once a battle this hook was showing has left the wire,
 * `false` again the moment a fresh `BattleFrame` lands. This component reads that return value (see
 * `const concluded = useCombatLifecycle()` below) and renders a small, honest "battle concluded"
 * indication over the LAST state the store held — never a fabricated outcome; see the render body's
 * own comment for why nothing more than that indication is shown. Dismissing (Escape / the × button)
 * is unchanged — it still just calls `combatStore.close()` — and this hook never re-opens on its
 * own, so a dismissed, concluded battle stays dismissed.
 *
 * **CORRECTION (this task) — `concluded` also reaches the button area, by the same route.** The
 * banner above told the player the battle was over; the button area one screen element down did not
 * know that and kept showing turn-6's resolve count, frozen mid-cascade (see
 * `CombatCommands.tsx`'s own header CORRECTION for why that count could never be trusted once
 * latched). `concluded` is now also passed to `<CombatChrome/>` (`concluded={concluded}` below,
 * alongside `panLimit` — the same composition-point precedent), which forwards it straight to
 * `<CombatCommands/>`, which swaps its entire content for a single "Leave combat area" button in
 * that state. This is the SAME `concluded` value driving the banner two lines below — one hook call,
 * one boolean, two consumers — never a second `useCombatLifecycle()` call from deeper in the tree.
 *
 * ## ⭐⭐⭐ CORRECTION (retreat task) — the viewport steps aside for a retreat after all, and the
 * ## in-viewport affordance is gone; read this BEFORE the two sections below
 *
 * The maintainer: *"When retreating units there still is the option IN the combat ui to select where
 * to retreat to — remove that! Retreating should only be happening via the map (drag and drop)."*
 *
 * `<CombatRetreatPrompt/>` (R.1's `[Choose where to retreat]` button, rewired by R.2 to arm a map
 * pick) and `<CombatRetreatPickBar/>` (its Cancel) are **deleted**, along with the pick flag,
 * `scene/map/RetreatDestinationMarkers.tsx`, and `liveGestures`' whole retreat-pick section. The
 * surviving way to retreat is the map drag that has shipped since Iteration 6 and was never part of
 * either.
 *
 * **The two sections below still hold, with one word changed: what TRIGGERS the hide.** It used to be
 * "the player armed a destination pick"; it is now "the server owes this seat a `Retreat` at all"
 * (`combatRetreatOwed`, shared with `<CombatRetreatNotice/>` so the two can never disagree). That
 * substitution is why removing the affordance did not re-open the defect R.1 was built to close: this
 * viewport is a full-screen modal over the map, so a player owed a retreat with no affordance and no
 * hide would be looking at a battle screen that cannot answer it, over a map they cannot reach.
 *
 * Everything the "HIDE, NEVER CLOSE" section says about the terminal latch is UNCHANGED and is now
 * load-bearing for the ordinary path rather than for a button press — `combatStore.open` is `true` on
 * the way in, `true` throughout, and `true` when the retreat's own response concludes the battle.
 *
 * ⚠ One simplification worth noting: `retreatOwed` needs **no reconciling disarm**, unlike the pick
 * flag it replaced. It is not a latch — it is a pure read of the current `legal`, so it falls to
 * `false` on its own the moment the offer goes. The hazard the disarm existed for (an armed flag
 * outliving its offer and opening the NEXT battle's viewport pre-hidden) was deleted with the flag.
 * The cloak-withdrawal pick below is still a real armed pick and still has its own disarm.
 *
 * ## ⚠⚠ The retreat handoff (milestone R.1) — and why it does NOT close this viewport
 * ## (SUPERSEDED in its conclusion by the CORRECTION above; its ARGUMENT is still exactly right)
 *
 * `<CombatRetreatPrompt/>` is mounted below as a sibling of `<CombatChrome/>`. It renders `null`
 * unless this seat's `legal` is currently offering a `Retreat`, and it answers one without leaving
 * the viewport (its own header has the full flow, and names the shipped `RetreatPicker` it reuses).
 *
 * **Doc 02 §F.4 chose the opposite — the viewport stepping aside so the shipped MAP drag could be
 * reached — and that choice is now self-defeating, because of the terminal latch immediately
 * above.** `decideRetreat` ends in `concludeBattle` in the same call (`BattleDecider.java:2430`), so
 * answering a retreat is what makes the frame vanish; and `useCombatLifecycle` latches only if
 * `combatStore.open` was `true` at that instant. A viewport that had stepped aside would be closed
 * exactly then — no latch, no final position, and no battle marker left to reopen from either.
 * **Anything that closes or suppresses this viewport while a retreat is owed re-opens that hole.**
 * The map drag is untouched and remains the path for a player who dismissed the viewport by hand.
 *
 * ## ⚠⚠⚠ THE HIDE MECHANISM (this task) — the map opens, and `open` never passes through `false`
 *
 * The maintainer's ask: *"'Choose where to retreat' should open the map instead of selectable
 * buttons."* The paragraph immediately above is why that cannot mean CLOSING this viewport. It does
 * not have to: **a viewport can get out of the way without going away.**
 *
 * While a destination pick is running — read the trigger through the CORRECTION at the top of this
 * file: for a **retreat** it is now simply *"the server owes this seat one"* (no arming, no clearing,
 * no flag), and for the **cloak withdrawal** it is still a genuine armed pick, cleared by the map
 * click, by Cancel/Escape, or by the offer disappearing — this component renders **exactly the same
 * tree**, with two additions and nothing removed:
 *
 *  1. `hud-combat-modal--picking` on the modal panel. That class (`CombatViewport.css` §4) is the
 *     whole of the hiding: `visibility: hidden` on `.hud-combat` and `pointer-events: none` on the
 *     panel, i.e. the shipped `.hud-modal--placement-drag` recipe (`Modal.css`) applied for a second
 *     reason. `visibility: hidden` is the load-bearing half — it makes every descendant
 *     un-hit-testable **regardless of its own `pointer-events: auto`**, which matters because
 *     `.hud-combat__retreat`, `.hud-combat__commands` and every band's content re-enable exactly
 *     that. The pop layer itself is already `pointer-events: none` (`PopLayer.css`) and `.hud-modal`
 *     is the only thing in it that re-enables input, so with the panel neutralised the map canvas
 *     beneath receives pointer events normally. Nothing unmounts: no canvas teardown, no OBJ/texture
 *     rebuild, no lost camera — the same reason this file's exit-path section gives for never
 *     unmounting `<MapViewport>`.
 *  2. A sibling of `.hud-combat` rather than a child of it — the one thing that must stay visible
 *     while everything else is hidden. **[Retreat task]** For the cloak withdrawal that is still
 *     `<CombatCloakWithdrawalPickBar/>`, which must also stay CLICKABLE because it carries Cancel.
 *     For the retreat it is now `<CombatRetreatNotice/>`, which must stay visible but deliberately
 *     stays `pointer-events: none`: it has nothing to click, a retreat is mandatory so there is
 *     nothing to cancel, and staying transparent is what keeps it from intercepting the map drag
 *     aimed underneath it — which is now the only way to answer the retreat it is describing.
 *
 * **What is deliberately NOT done: `combatStore.close()`, `open: false`, unmounting `<Modal>`,
 * gating this component, or teaching `useCombatLifecycle` about retreats.** `open` is `true` on the
 * way in, `true` throughout, and `true` when the retreat's own response concludes the battle — so
 * the latch above fires exactly as it does for any other ending, and the concluded banner appears
 * over the final position the instant the pick resolves. `CombatViewport.test.tsx` asserts that
 * directly (`open === true` *while hidden*, then the latch across the concluding reseed), because
 * it is the single fact the whole design rests on.
 *
 * Two smaller consequences, both deliberate: `dismissOnEscape` is `false` while a pick runs (the
 * pick bar owns Escape — cancelling a pick must never be able to close the window the battle is
 * about to conclude in), and an effect below calls `endRetreatDestinationPick()` whenever the pick
 * has gone inactive underneath an arm, so a pick can never outlive the offer it was aiming at.
 *
 * > **CORRECTION (this task) — a second, independent pick now shares this same mechanism.** The
 * > Step-7 cloak-withdrawal handoff (`<CombatCloakWithdrawalPrompt/>`, mounted below beside
 * > `<CombatRetreatPrompt/>`) needed the identical hide — the combat viewport occludes the map for
 * > this decision too. `hud-combat-modal--picking` was already written generically (it hides
 * > `.hud-combat` while "a destination pick" runs, naming no specific one), so nothing about the
 * > CLASS changed; what changed is that `pickingDestination` below is now `pickingRetreatDestination
 * > || pickingCloakWithdrawal` — two independent `useSyncExternalStore` reads over two independent
 * > module-scope flags in `live/liveGestures.ts`, each with its own reconciling disarm effect. They
 * > can never both be `true` at once (a `SkirmishResolution`, Step 7, and a `Retreat`, Step 9, never
 * > coexist — `state/combatTypes.ts`'s own header states why), but this component does not rely on
 * > that: it only ORs the two, so a future third pick could join the same way without this file's
 * > hide logic caring which ones are armed.
 *
 * **Z-index:** `Modal` portals into the shared `z-hud-pop` layer; the viewport uses
 * `--z-pop-raised` (applied via the `hud-combat-modal` class in `CombatViewport.css`, since `Modal`
 * has no z-index prop of its own). Two consequences, both deliberate: `<ConfirmModal/>`
 * (`--z-pop-blocking`) still appears OVER the viewport, and `<LiveHud/>`'s toasts (z-index 60,
 * outside the pop layer) do too. **No new z-index constant is introduced** — wanting one means the
 * layering was misread.
 *
 * ## The exit path (doc 02 §4.1)
 *
 * Closing does exactly one thing: `combatStore.close()`. It does **not** touch camera state, the
 * game store, or any live session. The map keeps rendering underneath the whole time (the modal
 * covers it; nothing unmounts), so "exit back to the normal map view" is free. **Do not** unmount
 * `<MapViewport>` while combat is open to save a render loop — that loses the map camera position
 * and pays a real teardown/rebuild cost (OBJ caches, textures).
 */
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Modal } from '../common/Modal'
import { useCombatStore } from '../../state/combatStore'
import { combatLayoutInput } from '../../state/combatModel'
import { CombatScene } from './CombatScene'
import { CombatChrome } from './CombatChrome'
import { CombatDragProvider } from './CombatDragContext'
// [Iteration 10, milestone R.1] The Step-9 retreat handoff — see that file's header, and this
// file's own "the retreat handoff" section below.
// [Retreat task] Was `{ CombatRetreatPrompt, CombatRetreatPickBar }`. Both are gone: the prompt
// carried the "Choose where to retreat" button and the bar carried its Cancel. What is left is a
// non-interactive notice plus the predicate that decides when the viewport gets out of the map's
// way — see that file's header, and this file's own "THE HIDE MECHANISM".
import { CombatRetreatNotice } from './CombatRetreatNotice'
import { combatRetreatOwed } from './combatRetreatOwed'
// [This task] The Step-7 cloak-withdrawal handoff — its own independent pick flag, sharing this
// file's existing hide mechanism (`hud-combat-modal--picking`, already generic over "some pick is
// running"). See `CombatCloakWithdrawalPrompt.tsx`'s header for why it is a second flag, not a reuse
// of the retreat one.
import { CombatCloakWithdrawalPrompt, CombatCloakWithdrawalPickBar } from './CombatCloakWithdrawalPrompt'
import { COMBAT_PLACEMENT, combatBandVars } from './combatLayout'
import { combatSlots, combatCameraDistance, combatPanLimit } from './combatSceneLayout'
import type { CombatLayoutInput, CombatSlotTable } from './combatTypes'
// [Iteration 9, milestone E.1, doc 02 §E.2] The live observer — see this file's header for why it
// is mounted here, unconditionally, and why it must run while the viewport is closed.
// [Retreat task] `useIsLiveMode` joins the two that were already here — the hide is now gated on
// live mode directly (mock's viewport is client-local and has no server offers, so it must never
// step aside), where it used to inherit that gate from the pick flag's own `liveModeActive()` check.
import { useCombatLifecycle, useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
// [This task] The destination-pick flag — see the header's "THE HIDE MECHANISM". Read-only here:
// this component never arms a pick, it only reacts to one (and disarms a stale one, below).
import {
  endCloakWithdrawalPick,
  cloakWithdrawalPickActive,
  subscribeCloakWithdrawalPick,
} from '../../live/liveGestures'
// [Retreat task] `isSpectator` is needed here now that the hide is driven by the retreat obligation
// itself rather than by a pick flag — `combatRetreatOwed` takes it as a parameter so the notice and
// this component can never disagree about who is being asked.
import { isSpectator } from '../../state/combatModel'
import './CombatViewport.css'

/** The closed-viewport placeholder table — never fed to `combatSlots` (see the header's "why the
 *  geometry derivation is skipped while closed"). A plain literal, not `MIN_HALF_EXTENT`-derived:
 *  nothing renders it, so its exact shape only needs to satisfy the type. */
const CLOSED_TABLE: CombatSlotTable = { slots: [], rowCount: 0, halfExtentX: 0 }

/**
 * The live viewport aspect (width/height), read off `window` rather than R3F's `useThree` — this
 * component sits OUTSIDE the `<Canvas>` (it is what decides whether to mount one), so the
 * `useStagingAspect`-style in-canvas hook doc 03 uses for the drag's per-frame maths is not
 * reachable here. The combat canvas is full-bleed (`inset: 0`, doc 02 §2), so the viewport's own
 * aspect and the canvas's are the same number by construction.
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
  // viewport. It has to run while the store is closed — that is the entire point of mounting this
  // component unconditionally (see the header). A no-op in mock mode.
  //
  // `concluded` is the terminal-latch signal (see the header's own CORRECTION): `true` once a
  // battle this hook was showing has left the wire, `false` in mock mode always (the hook never
  // sets it there) and `false` again the instant a fresh battle's frame lands.
  const concluded = useCombatLifecycle()

  // Whole-store subscription (no selector): this component's OWN job is to react to any battle
  // change and re-derive the geometry, so unlike `selectStaging`/`selectHand` (H3, doc 08 §5.1)
  // there is no narrower snapshot to take — it needs the current `CombatState` wholesale. Zustand
  // re-renders on every `set()`, which is what "re-derive when the battle changes" means here.
  const combat = useCombatStore()
  const { open, close } = combat
  const aspect = useViewportAspect()

  // ⭐⭐ [Retreat task] Does this seat owe a retreat right now? See the header's "THE HIDE MECHANISM"
  // and its CORRECTION. This REPLACED a `useSyncExternalStore` read of an armed-pick flag: there is
  // no pick to arm any more, because there is no in-viewport affordance that could arm one. The
  // obligation itself is the trigger — the viewport steps out of the map's way for exactly as long
  // as the server is offering this seat a `Retreat`, so the shipped map drag is reachable without the
  // player having to know to dismiss a full-screen modal first.
  //
  // `useLiveLegalSeq()` is the re-render trigger for the `getState()`-based read inside
  // `combatRetreatOwed` (which is a plain function, not a hook — see its own doc comment), and it is
  // also what un-hides this viewport again: the reseed that concludes the battle empties `legal`, the
  // predicate goes `false`, and the final position paints over the map with nobody clicking anything.
  useLiveLegalSeq()
  const retreatOwed = combatRetreatOwed(useIsLiveMode(), isSpectator(combat))
  // [This task] The Step-7 cloak-withdrawal pick — its own independent flag (see this file's import
  // comment), read the identical way. The two can never both be `true` at once (a `SkirmishResolution`
  // and a `Retreat` never coexist, `state/combatTypes.ts`'s own header states why), but the hide
  // mechanism below does not need to know that — it only needs "is EITHER pick running".
  const pickingCloakWithdrawal = useSyncExternalStore(
    subscribeCloakWithdrawalPick,
    cloakWithdrawalPickActive,
    cloakWithdrawalPickActive,
  )
  // [Retreat task] The two reasons this viewport gets out of the way, OR'd exactly as before. Only
  // the first term changed meaning: it used to be "the player armed a retreat destination pick", it
  // is now "the server owes this seat a retreat at all". The cloak-withdrawal term is untouched — it
  // is still a genuine armed pick, with its own flag and its own map markers, and this task left that
  // whole flow alone.
  //
  // ⚠ `retreatOwed` needs NO reconciling disarm, unlike the pick flags: it is not a latch. It is a
  // pure read of the current `legal`, so it becomes `false` on its own the moment the offer goes —
  // which is the one bookkeeping hazard the pick flags had (an armed flag outliving its offer would
  // open the NEXT battle's viewport pre-hidden). Deleting the flag deleted the hazard with it.
  const pickingDestination = retreatOwed || pickingCloakWithdrawal

  // The reconciling disarm, for the one remaining armed pick. `cloakWithdrawalPickActive()` is
  // deliberately PURE (`armed && legal still offers the destination`), so when an offer disappears
  // the snapshot goes `false` while the flag is still armed. Clearing it here — in an effect, never
  // inside the snapshot — is what stops the NEXT battle's viewport from opening pre-hidden. A no-op
  // whenever nothing is armed, and it runs above the `if (!open) return null` below for the same
  // reason `useCombatLifecycle` does.
  useEffect(() => {
    if (!pickingCloakWithdrawal) endCloakWithdrawalPick()
  }, [pickingCloakWithdrawal])

  // Doc 03 §3's `CombatLayoutInput` — rowCount plus each side's supporter count per row. Built from
  // `combatModel.combatLayoutInput` (consolidated post-playtest onto A.1's `supportersBySide`) in a
  // `useMemo`, never in a selector — it allocates, which is fine here and would NOT be fine read
  // straight off a zustand selector (the exact H3 shape).
  const layoutInput = useMemo<CombatLayoutInput>(() => combatLayoutInput(combat), [combat])

  const table = useMemo<CombatSlotTable>(
    () => (open ? combatSlots(layoutInput) : CLOSED_TABLE),
    [open, layoutInput],
  )
  const distance = useMemo(
    () => (open ? combatCameraDistance(table.rowCount) : 0),
    [open, table.rowCount],
  )
  const panLimit = useMemo(
    () => (open ? combatPanLimit(table.halfExtentX, aspect, distance) : 0),
    [open, table.halfExtentX, aspect, distance],
  )

  if (!open) return null

  return (
    <Modal
      open={open}
      onClose={close}
      ariaLabel="Combat"
      placement={COMBAT_PLACEMENT}
      dismissOnClickAway={false}
      // [This task] Escape belongs to the pick bar while a destination pick runs — cancelling a
      // pick must never close the window the battle is about to conclude in (see the header).
      dismissOnEscape={!pickingDestination}
      // ⭐ [The combat-hand unification task] *"There is an unnecessary close button in the top
      // right corner in the combat ui."* Verified redundant before removing, not assumed: this
      // viewport has THREE other ways out, and every one of them calls the same
      // `combatStore.close()` this × did — `<CombatHeader/>`'s "Back to map" button (band 1, top
      // LEFT, documented in its own header as *always present*, on every path and for every
      // viewer including a spectator), Escape (`dismissOnEscape` above, on unless a destination
      // pick is running — and while one IS running the × was already `display: none`, so it was
      // never the exit on that path either), and, once the battle latches, `<CombatCommands/>`'s
      // "Leave combat area". Nothing was removed from the exit path; a duplicate control for it
      // was. `CombatViewport.test.tsx`'s exit-path suite now drives the header button instead of
      // the ×, and additionally asserts the × is absent.
      showClose={false}
      // [This task] The hide, and the whole of it: `--picking` is `visibility: hidden` on
      // `.hud-combat` + `pointer-events: none` on this panel (`CombatViewport.css` §4). The class is
      // ADDED, never swapped — `hud-combat-modal`'s own placement/z-index/background rules all still
      // apply, and `combatStore.open` is untouched, which is what keeps the terminal latch armed.
      className={pickingDestination ? 'hud-combat-modal hud-combat-modal--picking' : 'hud-combat-modal'}
    >
      <div className="hud-combat" style={combatBandVars() as CSSProperties}>
        <CombatDragProvider>
          <CombatScene table={table} distance={distance} />
          <CombatChrome panLimit={panLimit} concluded={concluded} />
        </CombatDragProvider>
        {/* [Retreat task] `<CombatRetreatPrompt/>` stood here, INSIDE `.hud-combat`. Its replacement
            is mounted OUTSIDE this div instead, beside the cloak pick bar — see the sibling mount
            below for why (this subtree is `visibility: hidden` for the whole time a retreat is owed,
            so a notice rendered here would be invisible in exactly the situation it exists for). */}
        {/* [This task] The Step-7 cloak-withdrawal handoff. Mounted here for the same reason:
            floats absolutely over the whole viewport, takes no band flow space (H7), and renders
            `null` by itself whenever no cloak withdrawal is on offer to this seat, in mock mode, and
            for a spectator. See `CombatCloakWithdrawalPrompt.tsx`'s own header. */}
        <CombatCloakWithdrawalPrompt />
        {concluded && (
          // The terminal latch's one visible consequence: an honest, modest statement that the
          // battle has ended and everything below is its LAST held position — never a result. The
          // real outcome (`BattleOutcome`, revealed cards, final attack/health) lives only on the
          // event stream and is not available to project here (see `useCombatLifecycle`'s own
          // CORRECTION) — showing one would be fabricating it, which this deliberately does not do.
          // Styled inline rather than via `CombatViewport.css`: this task's owned-files list does
          // not include that stylesheet, and a two-line banner does not need a shared class to earn
          // its keep. `pointer-events: none` so it never steals the × button / Escape dismiss path.
          <div
            className="hud-combat__concluded-banner"
            role="status"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              zIndex: 5,
              padding: '10px 16px',
              textAlign: 'center',
              background: 'rgba(12, 12, 16, 0.85)',
              color: '#fff',
              fontSize: '0.85rem',
              letterSpacing: '0.02em',
              pointerEvents: 'none',
            }}
          >
            Battle concluded — showing the final position.
          </div>
        )}
      </div>
      {/* ⭐ [Retreat task] The retreat notice — mounted as a SIBLING of `.hud-combat`, deliberately
          OUTSIDE the subtree `hud-combat-modal--picking` hides. It inherits `CombatRetreatPickBar`'s
          mount point and the reason for it: anything inside `.hud-combat` is `visibility: hidden`
          while the viewport is stepped aside, so a notice rendered in there would be invisible in
          precisely the situation it exists for. What it does NOT inherit is the bar's
          `pointer-events: auto` — it has nothing to click, and staying transparent to the pointer is
          what keeps it from intercepting a map drag aimed underneath it, which is now the only way to
          answer the retreat it is describing. Mounted unconditionally and gates itself to `null`
          (this repo's standing shape, doc 08 §8), so it adds nothing to the DOM in every ordinary
          frame. */}
      <CombatRetreatNotice />
      {/* [This task] Same reasoning, own independent pick — see the import comment above. */}
      <CombatCloakWithdrawalPickBar />
    </Modal>
  )
}
