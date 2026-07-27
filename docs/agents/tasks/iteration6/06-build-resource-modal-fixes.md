# 06 — Stream D: the build & resource modals — auto-open, and stop overlapping the bottom bar

Two small, independent fixes to the already-shipped build overlay + resource detail modal. Neither
adds a command; both are pure UI-lifecycle/layout work, and both are file-disjoint from Streams A–C.

---

## 1. D1 — open automatically when a Build order is executed

### 1.1 Today

The overlay opens **only** from a manual trigger: `BuildableUnits.tsx:104`'s
`openBuildOverlay = useBuildStore((s) => s.openOverlay)`. Executing a Build order on the map opens
nothing; the player must go and click the Build button themselves.

The **closing** half already works the way we want the opening half to
(`BuildOverlay.tsx:120-129`):

```ts
const changed = handleBuildStepChange(prev, page, { … })
// doc 09 §1: no BuildFrame came back after a real transition ⇒ the order closed ⇒ close the
// overlay too. Only on an ACTUAL transition (`changed`) …
if (changed && page === null) closeOverlay()
```

### 1.2 The fix: make that effect symmetric

`useBuildPage()` (`live/liveReact.ts:112`) already returns a `BuildPage | null` derived from the
live wire view's `BuildFrame.step` — non-`null` **exactly when this player has an open Build
order**, and `null` unconditionally in mock mode. That is precisely the "a build command is being
executed" signal, and it is already computed, already subscribed, and already in scope in this
component. So:

```ts
if (changed && page === null) closeOverlay()
if (changed && prev === null && page !== null) openOverlay()   // ← D1, the mirror image
```

**Three properties this gets for free, all of which matter:**

1. **It fires on a real transition only** (`changed`), never on steady state. So if the player
   closes the overlay with its `×` while the Build order is still open, it does **not** immediately
   spring back — the page hasn't changed, so nothing fires. Getting this wrong would make the
   overlay impossible to dismiss, which is exactly the kind of bug an "auto-open" invites.
2. **The resource modal comes along automatically.** `BuildOverlay.tsx`'s other effect
   (`:105-113`) already opens the resource detail modal whenever `open` becomes true
   (`openResourceModal('build')`) and closes it again on cleanup. So D1's one line satisfies *both*
   halves of "build & resource overview modal should open automatically" — no second change.
3. **Mock mode is untouched.** `useBuildPage()` is gated on `useIsLiveMode()` at the hook's own
   entry, so `page` is permanently `null` in mock and this branch can never fire there.

The effect already runs while the overlay is closed (its own header comment: *"Runs whether or not
the overlay is currently open (the ref must stay live…)"*), so no remounting or lifting is needed.
Confirm `<BuildOverlay/>` is mounted unconditionally by its parent rather than behind an `open`
guard — the effect placement above the `if (!open) return null` line implies it is, but check.

### 1.3 Ordering caveat worth a test

`prevPageRef` is deliberately seeded with the **first observed page**, not `null`, so mounting onto
an already-open Build step never counts as a transition. That is correct for the cart-clearing
behaviour it was written for — but it means **a player who reloads the browser mid-Build-order will
not get an auto-open**, because from this component's point of view nothing changed.

That is acceptable (the Build button still works, and re-opening a modal under someone on reload is
its own annoyance), but it must be a *decision*, not an accident: state it in the doc comment and
pin it with a test, or the next reader will "fix" it and reintroduce the spring-back bug from §1.2.

---

## 2. D2 — the modals are too tall and overlap the bottom bar

> **Partly superseded by [doc 12](./12-inventory-overlay.md) §2.** The three panels are being
> re-tiled and renamed (Resources narrower, Staging shorter and moved left, Inventory wider). The
> **bar-aware bottom rule below still applies to all three** and is the part doc 12 depends on —
> land D2 first as the smallest possible fix, then let doc 12 re-tile on top of a correct bottom
> edge. Do not fold the two together: this one is verifiable on screen in a minute.

### 2.1 The measurement

| Thing | Value | Source |
|---|---|---|
| Bottom bar | `position: fixed; bottom: 0; height: var(--bottom-h)` | `hud/bottom/BottomBar.css` |
| `--bottom-h` | `clamp(120px, 16.5vh, 200px)` | `src/index.css:10` |
| Building modal | `top: 2.5vh`, `height: 92vh` ⇒ bottom edge at **94.5vh** | `hud/build/buildLayout.ts` `BUILDING_PLACEMENT` |
| Resource modal (build context) | `top: 2.5vh`, `height: 92vh` ⇒ bottom edge at **94.5vh** | `buildLayout.ts` `RESOURCE_BUILD_PLACEMENT` |
| Parking modal | `top: 2.5vh`, `height: 42vh` ⇒ bottom edge at 44.5vh | `buildLayout.ts` `PARKING_PLACEMENT` |
| Resource modal (standalone) | `top: var(--modal-inset)` (16px), `height: var(--modal-h)` = `80vh` | `hud/common/Modal.css`, `index.css:60-62` |

The bottom bar's top edge sits at `100vh - var(--bottom-h)` ≈ **83.5vh** in the clamp's linear
range. The two tall modals reach 94.5vh, so they overlap the bar by roughly **11vh** — which is
exactly the reported symptom (hand cards, draw/discard piles, faction logo and the compact resource
summary all sit inside that bar). The parking modal (Staging, after doc 12 §2.2's rename) is fine **for D2** and must not be touched
by it — Stream J re-tiles it deliberately, later and separately.

The standalone resource modal (`16px + 80vh`) *just* clears the bar at common viewport heights but
has no margin at all and will overlap on a short window. Fix it in the same pass.

### 2.2 The fix: anchor the bottom edge to the bar, don't guess a height

The brief is explicit that **only the bottom is wrong — the top is fine**. So keep `top: 2.5vh`
unchanged and stop specifying a height at all; let `top` + `bottom` determine it:

```ts
// index.css — one shared var so the three call sites can't drift apart, and so a future change
// to the bottom bar's own height propagates automatically.
--hud-safe-bottom: calc(var(--bottom-h) + 8px);   /* bar height + a small breathing gap */
```

```ts
// buildLayout.ts — BUILDING_PLACEMENT and RESOURCE_BUILD_PLACEMENT
top: '2.5vh',
bottom: 'var(--hud-safe-bottom)',
height: 'auto',        // ← REQUIRED, see §2.3
```

**`ModalPlacement` already has a `bottom` field** (`hud/common/Modal.tsx:31-38`) and
`Modal.tsx:118-125` already spreads it into the inline style — so no component change is needed at
all. This is a two-constant edit plus one new CSS var.

For the standalone default, change `index.css`'s `--modal-h` to be bar-aware:

```css
--modal-h: calc(100vh - var(--modal-inset) - var(--hud-safe-bottom));
```

This is a **behaviour change for every `Modal` with no `placement`** — today that is only the
standalone resource modal, but check for new call sites before landing.

### 2.3 The trap: `height: 'auto'` is not optional

`.hud-modal` hard-codes `height: var(--modal-h)` in CSS. A placement that supplies `bottom` but
leaves `height` undefined produces `style.height === undefined`, so the **CSS height still wins**
and, with `top` also set, the `bottom` is simply ignored — the modal would render exactly as tall
as before and the fix would look like it silently didn't work. Setting `height: 'auto'` in the
placement object is what actually hands control to `top`/`bottom`.

### 2.4 Check the content still fits

Both modals lose ~11vh of usable height. `.hud-modal__content` is already
`flex: 1 1 auto; min-height: 0; overflow: auto`, so the content scrolls rather than clipping — but
scrolling is a regression in its own right for a panel the player drags *out of*. Verify on screen
(doc 05 §4) that:

- the Building modal's track tabs + unit tiles still fit without scrolling at 16:9;
- the Resource modal's card grid + worker pool still fit — this one is the risk, since it is the
  taller content and its cards are drag *targets*;
- the parking→map drag still has a contiguous free map band (`buildLayout.ts`'s header documents
  that band as roughly `x ∈ [30vw, 68vw] × y ∈ [45vh, 100vh]`). Shortening the two side panels only
  *widens* the band, so this should improve — confirm rather than assume.

If the resource modal genuinely cannot fit, the fallback is to narrow its per-card size, **not** to
restore the overlap. Say so in the write-up rather than quietly reverting.

---

## 3. Test bar for Stream D

| Test | File | Kind |
|---|---|---|
| A `null → 'UNITS'` page transition opens the overlay; steady-state non-`null` does not | `BuildOverlay`-level or a pure extraction of the transition rule | new — pins §1.2's anti-spring-back property |
| A `'UNITS' → null` transition still closes it (existing behaviour unregressed) | same | extend |
| Mock mode never auto-opens (`useBuildPage()` is `null`) | same | new |
| Mount-with-a-page-already-open does not auto-open (the `prevPageRef` seeding) | same | new — pins §1.3 |
| `BUILDING_PLACEMENT`/`RESOURCE_BUILD_PLACEMENT` specify `bottom` and `height: 'auto'` | `buildLayout.test.ts` (new file) | new — cheap guard against §2.3's silent failure |

The transition rule (§1.2) is a two-line boolean over `(prev, next, changed)`. **Extract it as a
pure function** with its own test rather than testing the component — the repo's standing
preference (hookup guide §4.4), and `buildStepFlow.ts` is the obvious home, beside
`handleBuildStepChange` which already owns the closing half.
