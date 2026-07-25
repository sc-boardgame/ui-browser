# 01 — Stream B: the resource modal opens with the build overlay

**Item 1.** Opening the build overlay must also open the resource overview modal, because
Iteration 4 makes the resource modal the place where the *payment* for a build is composed
(Stream C). A build overlay without it is a dead end.

## 1. Where the state lives today

`src/hud/bottom/ResourceSummaryPanel.tsx:96`

```tsx
const [open, setOpen] = useState(false)
…
<Modal open={open} onClose={() => setOpen(false)} ariaLabel="Resources detail" …>
  <ResourceModal />
</Modal>
```

The open flag is **component-local**, so nothing outside that component can open it. The build
overlay is a sibling three levels away (`BottomBar → BuildableUnits → BuildOverlay`), so prop
drilling is not an option.

## 2. Lift it into `uiStore`

`src/state/uiStore.ts` is the documented home for client-local interaction state (focus, hover,
drag, selection) — a modal's open flag belongs there, not in `gameStore` (server-owned) and not in
`buildStore` (which is scoped to the build cart).

Add:

```ts
/** [Iter. 4, item 1] Whether the resource detail modal is open. Lifted out of
 *  ResourceSummaryPanel's local state so the build overlay can open it too — the build
 *  overlay's payment staging (see docs .../iteration4/03) happens INSIDE that modal, so the
 *  two are opened together. */
resourceModalOpen: boolean
/** True when the CURRENT open was initiated by the build overlay rather than by the user
 *  clicking the compact panel. Closing the build overlay closes the resource modal only in
 *  that case, so a modal the user opened themselves survives the build overlay closing. */
resourceModalOpenedByBuild: boolean

openResourceModal: (source?: 'user' | 'build') => void   // default 'user'
closeResourceModal: () => void
/** Close only if `resourceModalOpenedByBuild` — the build overlay's unmount path. */
closeResourceModalIfBuildOwned: () => void
```

Semantics (all three are pure `set` calls, unit-testable in `uiStore.test.ts`):

| Call | `resourceModalOpen` | `resourceModalOpenedByBuild` |
|---|---|---|
| `openResourceModal('user')` | `true` | `false` |
| `openResourceModal('build')` when already open | `true` (no change) | **unchanged** — a user-opened modal stays user-owned |
| `openResourceModal('build')` when closed | `true` | `true` |
| `closeResourceModal()` | `false` | `false` |
| `closeResourceModalIfBuildOwned()` | `false` **iff** owned-by-build, else unchanged | `false` |

That table is the whole spec — write it as `src/state/uiStore.test.ts` cases before the wiring.
**`uiStore.test.ts` does not exist yet** (verified — `gameStore.test.ts` does, `uiStore.test.ts`
doesn't); this creates it. Follow `gameStore.test.ts`'s shape: reset the store between cases via
`useUiStore.setState(initialState, true)` rather than mocking.

## 3. `ResourceSummaryPanel` reads the store

```tsx
const open = useUiStore((s) => s.resourceModalOpen)
const openResourceModal = useUiStore((s) => s.openResourceModal)
const closeResourceModal = useUiStore((s) => s.closeResourceModal)
…
onClick={() => openResourceModal('user')}
…
<Modal open={open} onClose={closeResourceModal} … />
```

Narrow selectors only (repo rule). No other behaviour changes: `dismissOnClickAway={false}` /
`dismissOnEscape={false}` stay as they are — with three modals on screen an Escape or a stray
click must not close one of them out from under a drag.

## 4. The build overlay drives it from its own lifecycle

Do **not** call `openResourceModal` from inside `buildStore.openOverlay`'s `set` — a zustand
setter reaching into another store is the kind of hidden coupling this repo has avoided
everywhere else. Drive it from `BuildOverlay`'s mount/unmount instead, which is also the
StrictMode-safe shape (both calls are idempotent):

```tsx
// src/hud/build/BuildOverlay.tsx
useEffect(() => {
  if (!open) return
  useUiStore.getState().openResourceModal('build')
  return () => useUiStore.getState().closeResourceModalIfBuildOwned()
}, [open])
```

`BuildOverlay` already early-returns `null` when `!open`, so hoist the hook above that return (or
keep the `if (!open) return` guard inside the effect, as written) — React hook order must not
depend on `open`.

## 5. Re-place all three modals

With three panels on screen at once the current placements collide and, more importantly, they
cover the map — which Stream D needs as a drop surface. `BuildOverlay.tsx` currently declares:

```ts
const BUILDING_PLACEMENT = { top: '7vh', left: 'auto', right: '1.5vw', width: '26vw', height: '85vh' }
const PARKING_PLACEMENT  = { top: '2.5vh', left: '31vw', right: 'auto', width: '38vw', height: '42vh' }
```

and the resource modal uses `Modal.css`'s default (`--modal-inset` / `--modal-w` = 25vw /
`--modal-h` = 80vh, far-left / far-top).

Target layout — the three panels hug the top and the two edges, leaving a **contiguous map band**
across the centre-bottom:

| Panel | Placement |
|---|---|
| Resources (build mode) | `{ top: '2.5vh', left: '1vw', right: 'auto', width: '27vw', height: '92vh' }` |
| Parking Space | `{ top: '2.5vh', left: '30vw', right: 'auto', width: '38vw', height: '42vh' }` |
| Build | `{ top: '2.5vh', left: 'auto', right: '1.5vw', width: '26vw', height: '92vh' }` |

⇒ free map band ≈ `x ∈ [30vw, 68vw] × y ∈ [45vh, 100vh]`, plus everything below the two side
panels' own bottom edges. That is where a unit gets dropped.

Implementation: export a `RESOURCE_BUILD_PLACEMENT` from `BuildOverlay.tsx` (or, better, a shared
`src/hud/build/buildLayout.ts` so `ResourceSummaryPanel` doesn't import a component module) and
have `ResourceSummaryPanel` pass `placement={buildOpen ? RESOURCE_BUILD_PLACEMENT : undefined}`,
reading `buildOpen` from `useBuildStore((s) => s.open)`. When the build overlay is closed the
resource modal keeps its existing default placement — no regression to the standalone flow.

> These are starting values. They **must** be checked against a real screenshot at 16:9 and at a
> narrow window; the free map band shrinking to nothing is a silent Stream-D breakage.

## 6. Pointer-events during a placement drag

Stream D fades and disables the modals while a unit is being dragged to the map (see
[`04`](./04-parking-to-map-placement.md) §4.3). That is a single CSS class toggled on
`.hud-modal`; nothing in this stream needs to anticipate it beyond *not* adding new
`pointer-events` rules that would fight it.

## 7. Files touched

| File | Change |
|---|---|
| `src/state/uiStore.ts` | + `resourceModalOpen`, `resourceModalOpenedByBuild`, 3 actions |
| `src/state/uiStore.test.ts` ***(new file — does not exist today)*** | the §2 transition table |
| `src/hud/bottom/ResourceSummaryPanel.tsx` | local `useState` → store selectors; conditional `placement` |
| `src/hud/build/BuildOverlay.tsx` | + the mount/unmount effect; placement constants moved out |
| `src/hud/build/buildLayout.ts` *(new)* | the three placement constants, so nothing imports a component for them |

## 8. Acceptance

- Clicking **Build** opens three panels: Resources (left), Parking Space (centre-top), Build (right).
- Closing any panel's `×` closes the build overlay *and* the resource modal — unless the user had
  opened the resource modal first, in which case it stays open.
- Opening the resource modal on its own (clicking the compact panel, no build overlay) behaves
  exactly as before, including its original placement.
- A screenshot shows a usable, unobstructed map band in the centre-bottom.
