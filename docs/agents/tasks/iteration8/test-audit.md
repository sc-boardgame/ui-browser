# Test audit — Iteration 8 part one

Doc 08 §8's first closing pass. Read-only against `src/**`; this file is the one output.

---

## 1. Measured baseline

```
npx vitest run              → Test Files  198 passed (198)
                               Tests      3881 passed (3881)

npx vitest run \
  src/hud/combat \
  src/state/combatModel.test.ts \
  src/state/combatStore.test.ts \
  src/hud/common/CardMarker.test.tsx \
  src/hud/top/TopBar.test.tsx        → Test Files   28 passed (28)
                                        Tests       420 passed (420)

npm run build                → tsc -b && vite build — exit 0
npm run lint                 → oxlint — no output (clean)
```

Doc 07 §5 estimated "roughly +13 test files / +200–260 tests, taking the suite from 170/3433 to
about 183 files / ~3660 tests." Actual: **+28 combat-adjacent files, +420 tests**, suite total
198/3881 — well past the estimate, in the direction of more coverage, not less.

`src/live/importBoundary.test.ts` is green and `git diff d425d23..HEAD -- src/live/` is empty —
nothing under `src/live/**` changed, per §6's gate.

---

## 2. Headline verdict

Of the ~29 distinct acceptance items evaluated (doc 07 §3's 20 milestone rows, §4's 4 x-axis-pan
bullets, and §6's green-gate claims):

- **ASSERTED: 27**
- **WEAK: 1** (pointer-events CSS pass-through, doc 02 §2.1 — tagged to B.1)
- **MISSING: 1** (the dragged unit does not disappear from the staging panel — doc 04 §6, tagged
  to B.6/D.2)

This is the strongest-covered iteration I've seen audited by this method: nearly every acceptance
line is backed by an assertion that would genuinely fail under the described violation, not one
that merely runs. Four separate negative controls (A.3 ×3, D.2, D.4 ×2) are real — each reports a
non-zero, non-trivial disagreement count against a plausible wrong implementation and each
identifies *which* cases still agree (always the degenerate/identity ones), which is exactly the
signature the H5 hazard doc demands. Every referential-identity claim (A.2's `selectStaging`, D.1's
`setHoveredSlotId`, D.2's same-row no-op) is asserted with `toBe`, not `toEqual`. Every "uses the
real X, not a reimplementation" claim (B.6's `StagingTile`, C.3's `<Card>`, C.4's
`moduleMarkerFile`) is checked structurally — I independently confirmed via source grep that the
DOM classes/functions the tests key on genuinely originate in the reused component, not something
a hand-rolled equivalent could coincidentally reproduce.

The one MISSING item is a real, unguarded gap: `CombatStagingArea.tsx` never filters the in-flight
dragged unit out of its own render list, despite `CombatDragContext.tsx`'s own code comment
explicitly promising this is "a render-time filter" (doc 04 §6, `StagingCanvas.ParkedItem`'s
pattern) — the pattern is implemented for the 3D scene (`CombatUnitSlots.tsx`, tested) but not for
the staging DOM panel it originates from.

---

## 3. Acceptance-line table

| Line | Verdict | Test(s) | Note |
|---|---|---|---|
| A.1 skirmish-count 5-row table + spectator case | ASSERTED | `state/combatModel.test.ts:138-163` (table), `:101-114` (spectator) | All five doc 01 §4 rows present verbatim; spectator's `viewerBattleSide → null` + attacker-on-right both checked. |
| A.2 one update, not remove-then-add; `close()` preserves state | ASSERTED | `state/combatStore.test.ts:188-244` (subscriber-count assertions), `:118-137` (`close()`, `toBe` on `skirmishes`/`staging`/`units`/`hands`) | Genuine subscriber-call counting (`vi.fn()` + `toHaveBeenCalledTimes(1)`/`not.toHaveBeenCalled()`), not just outcome checks. |
| A.2 `selectStaging`/`selectHand` referential identity (H3) | ASSERTED | `state/combatStore.test.ts:140-186` | `toBe` used throughout, plus a per-array memoization proof (touching one side leaves the other side's reference untouched). |
| A.3 round-trip test, 3×3×… grid, 1e-6 | ASSERTED | `hud/combat/combatSceneLayout.test.ts:254-324` | 450 cases (5×5×3×3×2), independently-derived forward projection (not the inverse of the module's own basis). |
| A.3 doc 03 §3.4's three degenerate inputs | ASSERTED | `combatSceneLayout.test.ts:616-687` | `rowCount===0`, `>MAX_RENDERED_ROWS` (warns, doesn't truncate silently), 0-supporter side — all present, plus a 4th (dropped-row-can't-widen-columns) the doc names in its own correction. |
| A.4 band heights ≤100vh, band 3 ≥ floor; `areaLabel(0)`; unresolvable planet | ASSERTED | `hud/combat/combatLayout.test.ts:86-201` | Asserted as a relationship against the real exported tokens (not hardcoded literals), at 4 viewport heights incl. the 600px threshold and degenerate 0/300px. |
| B.1 byte-identical `HudOverlay` when closed; Escape/× both close; battlefield click doesn't | ASSERTED | `CombatViewport.test.tsx:127-144` (byte-diff against a `PopLayerProvider`-only baseline), `:245-283` | The byte-identical check is genuinely differential (diffs against a live baseline render, not a hardcoded string), so it survives incidental markup changes elsewhere. |
| B.2 title centred regardless of name length; every absent-data fallback | ASSERTED | `CombatHeader.test.tsx` (whole file) | Centring asserted structurally (`position:absolute; left:50%; transform`) at both short and 80-char names; every fallback row (opponent: name→id→"Opponent"; viewer: name→"You"; title: null/empty/whitespace→"Combat") has its own test. |
| B.3 no `setState` in `useFrame`; camera position matches `combatCameraPosition` exactly | ASSERTED | `CombatCameraRig.test.tsx` (whole file) | The mock *captures* the frame callback rather than no-op'ing it, so the test can invoke it and inspect what it wrote — genuinely proves the position, not just that mounting doesn't throw. Render-count assertion proves no re-render across 5 distinct pan values. |
| B.4 `textureUrl={null}` → flat colour, no texture load; wall behind row 0 at every row count | ASSERTED | `CombatBackdrop.test.tsx` (whole file) | Spies on `THREE.TextureLoader.prototype.load` (correctly reasoned: a DOM `<img>` query would pass vacuously either way). Wall base checked at every `rowCount` 1..`MAX_RENDERED_ROWS` via `it.each`, against `rowZ(0,n) - BACKDROP_SETBACK` computed, not a literal. |
| B.5 every unit's position from the slot table; two races render two models | ASSERTED | `CombatUnitSlots.test.tsx` (whole file) | Positions asserted against `combatSlots()`'s real output, never a literal; `unitModelFor` real per-unit resolution proven via distinct model URLs. |
| B.6 tiles are `StagingTile`s structurally; left panel no pointer handlers, not dimmed; both panels keep height empty | ASSERTED | `CombatStagingArea.test.tsx` (whole file) | I independently grepped `StagingTile.tsx` and `CombatStagingArea.tsx` to confirm `.hud-staging-tile` genuinely originates in the shared component and is genuinely imported — the structural check isn't just a class-name coincidence. |
| C.1 zero behaviour change; pre-existing `hud/build/**` suite untouched | ASSERTED | `CardMarker.test.tsx`; full-suite green; `git diff d425d23..HEAD -- src/hud/build/buildModels.tsx` shows only an import swap | Confirmed by reading the actual diff, not just trusting the green suite. |
| C.2 every row of doc 05 §3's table, both sides, faceUp both ways; honesty rule (opponent null→always back) | ASSERTED, THEN CORRECTED | `combatCardFace.test.ts` (pure, now 16 combos across both `redactable` regimes); `CombatCardSlots.test.tsx` (end-to-end, under the `redactable=false` regime this prototype actually runs) | **CORRECTION (Iteration 8 defect fix, "attacker combat cards are already placed for some reason"):** "opponent null→always back" held only for a REDACTABLE (wire-sourced) state; the prototype's complete local state is not redactable, so opponent-null now renders empty too. The original claim is exactly right again once `redactable=true` (part two) — pinned in `combatCardFace.test.ts`. |
| C.3 `<Card>` not a reimplementation; `computeHandLayout` not new maths; opponent = N `<CardBack>`s mirrored; enlarge grows upward | ASSERTED | `CombatHands.test.tsx` (whole file) | `.hud-card` class independently confirmed (via grep) to originate in `Card.tsx`. Fan position compared to an independently-computed `computeHandLayout` call, not eyeballed. Mirroring proven via `-value` negation, with a "not all zero" guard against a vacuous pass. |
| C.4 icons via `moduleMarkerIcons.ts`; empty side → label + nothing; band keeps height | ASSERTED | `CombatModulesStrip.test.tsx` (whole file) | Every rendered `src` independently re-derived through the same resolver chain the component must call; `(zerg, SUPPLY)` degrade checked against the real `moduleMarkerFile` return, not assumed. |
| D.1 listeners torn down on every exit path incl. `pointercancel`; `hoveredSlotId` no-op setter | ASSERTED | `CombatDragContext.test.tsx` (3 separate exit-path describes: normal release, cancel, unmount-mid-drag); `combatDragStore.test.ts:43-85` | Listener teardown proven by spying on `window.addEventListener`/`removeEventListener` and counting calls per event type, not just "does it still respond." |
| D.2 every row of doc 04 §6's release table; opponent-side miss; `rowCount===0` miss; re-drop no-op | ASSERTED | `combatDrop.test.ts` (whole file, rows individually labelled "row 1".."row 5") | Includes a genuine negative control (a side-blind candidate rule) that disagrees on exactly the opponent-side points and agrees everywhere else — proven, not assumed. |
| D.3 candidate outlines on pickup, not hover; hover ghost previews unit at exact slot position | ASSERTED | `CombatSlotHighlights.test.tsx:161-232` | Explicitly checks outlines appear the instant `dragging` flips true *while `hoveredSlotId` is still null*, and separately that no ring/preview exists until hover — the pickup-vs-hover distinction is actually exercised, not conflated. |
| D.4 third supporter to a row that had two → `cardColumnX` moves, card slots of untouched rows move, `combatPanLimit` grows | ASSERTED | `combatHalfExtent.test.ts` (whole file) | Drives the real 4-module chain (`combatStore→combatModel→combatSceneLayout×2`) end to end; two negative controls (per-row `cardColumnX`, unit-only `halfExtentX`); reversibility proven via full unassign round-trip landing bit-for-bit back at the start. |
| E.1 `skirmishes.length===skirmishCount(...)`; every unit exactly once; every `CardId` resolves; viewer at +x; `panLimit` >0/=== 0 | ASSERTED | `fixtures/exampleBattle.test.ts` (whole file) | All doc 07 §3 clauses present; pan-limit crossover derived live rather than hardcoded, so a geometry retune can't silently desync the fixture's own claim. |
| E.2 both menu items open in mock mode, no seat; "not implemented" note survives | ASSERTED | `hud/top/TopBar.test.tsx` (whole file) | Also covers the reseed-vs-preserve resolution (doc 07 §7's own CORRECTION) in both directions — same-item reopen preserves, other-item click reseeds byte-for-byte. |
| §4 rail absent at `panLimit===0`; present/drags/clamps at `panLimit>0`; ←/→ keys pan; camera written imperatively | ASSERTED | `CombatPanRail.test.tsx` (whole file); `CombatCameraRig.test.tsx`'s no-setState-in-`useFrame` block | Driven through the real fixtures (`EXAMPLE_BATTLE`/`_WIDE`), not synthetic limits. |
| §6 build/lint/test green; `importBoundary.test.ts` untouched; `HudOverlay` byte-identical; C.1 behaviour-neutral | ASSERTED | measured directly (§1 above) + `git diff` on `src/live/**` and `src/hud/build/buildModels.tsx` | All four confirmed by running the actual commands / reading the actual diff, not inferred. |
| B.1 (extended) DOM pointer-events pass-through to the canvas in band 3 | **WEAK** | none | See §4 below. |
| B.6/D.2 (doc 04 §6) dragged unit disappears from the staging panel for the duration | **MISSING** | none | See §4 below. |

---

## 4. The two gaps, in detail

### 4.1 MISSING — the dragged unit stays visible in the staging panel during its own drag

**Doc 04 §6** states plainly: *"The dragged unit disappears from the staging panel for the
duration and reappears on a miss — `StagingCanvas.ParkedItem`'s `if (draggedId === item.id) return
null` pattern, applied to the DOM tile list."*

`CombatUnitSlots.tsx` (the 3D scene renderer for placed units) implements this correctly — its own
comment cites doc 04 §6 by name (`CombatUnitSlots.tsx:64`, `:179`), and `CombatUnitSlots.test.tsx`
proves it (`"the unit whose id matches the in-flight drag payload is not rendered"`).
`CombatDragContext.tsx` also documents the contract explicitly in its release-routing comment
(`:181-183`): *"the dragged unit's disappearance from staging is a render-time filter, not a state
mutation... so a plain miss has nothing in the store to undo."*

But `CombatStagingArea.tsx` — the actual staging **panel**, the file that owns the behaviour this
sentence is about — never reads `useCombatDragStore` at all. I read the full component
(`src/hud/combat/CombatStagingArea.tsx`): it renders every unit `selectStaging(state, side)`
returns, unconditionally. There is no `dragging`/`payload.unitId` filter anywhere in it, and no
import of `combatDragStore`.

**What a violating (i.e., today's actual) implementation looks like**: drag a unit out of the right
staging panel. Per `combatStore`'s own design (confirmed in `combatDragApi.ts`/`CombatDragContext.tsx`
— the unit id is *not* removed from `state.staging.viewer` until the drop resolves), the unit id
remains in the store's staging array for the whole gesture. Since `CombatStagingArea.tsx` never
filters on the drag state, the unit's tile keeps rendering in the panel — at the same time its
in-flight 3D ghost (`CombatDragGhost.tsx`) is following the pointer. The player would see the unit
twice at once: once still sitting in its staging tile, once as the dragged model.

**Why no test catches it**: `CombatStagingArea.test.tsx` never mounts with `useCombatDragStore`
in a `dragging: true` state at all (confirmed by grep — the string `dragging` does not appear in
that file). Every existing test either mounts with the drag store at its default `{dragging:
false}` or doesn't touch it, so none would fail against this omission.

**Priority: close before the PR.** This is one of the ask's own named gestures (doc 04 §2's
end-to-end flow explicitly lists "the unit disappears from staging" as part of the pickup step),
and it is a one-line, well-precedented fix (`CombatUnitSlots.tsx`'s own filter is the template).
I'd add: a `CombatStagingArea.test.tsx` case mounting with `useCombatDragStore` at `{dragging:
true, payload: {unitId: <one of the two staged units>, from: {kind:'staging'}}}` and asserting
that unit's tile is absent while the other's isn't, plus a reappearance case once `dragging` flips
back to `false`.

### 4.2 WEAK — the pointer-events pass-through to the canvas is never verified

Doc 02 §2.1 devotes a whole subsection to why `pointer-events` matters more here than on the map,
and the mechanism is concrete: `.hud-combat__chrome` sets `pointer-events: none`, each
`.hud-combat__band` re-enables `pointer-events: auto`, and `.hud-combat__band--battlefield`
explicitly overrides back to `none` so a click passes through to the canvas beneath
(`CombatViewport.css:83-122`, read directly).

The closest existing test is `CombatViewport.test.tsx`'s *"a pointerdown on the battlefield band
does NOT close the viewport"* — but that test dispatches the `PointerEvent` directly on the
`.hud-combat__band--battlefield` DOM node with `bubbles: true`. jsdom has no real pointer-events
CSS engine (`vite.config.ts`'s `test.css: false`, the same limitation this repo's own
`cardEnlargeStacking.test.tsx`/`CombatViewport.test.tsx`'s z-index block already work around by
pinning the *shipped CSS text* instead of asserting computed style). Dispatching the event directly
on the node proves the click-doesn't-close *routing* is correct; it says nothing about whether the
CSS declaration that lets a click reach the canvas *underneath* that node in a real browser is
actually present.

**What a violating implementation looks like**: someone removes `pointer-events: none` from
`.hud-combat__band--battlefield` (or from `.hud-combat__chrome`) — say, while adding a decorative
overlay to band 3. In a real browser this would silently break every drag/drop gesture (the canvas
never receives the pointer events R3F's own event system needs) and the x-axis pan rail would stop
receiving clicks outside its own gutter. Every existing test would still pass: the pointerdown
dispatch in `CombatViewport.test.tsx` bypasses real CSS entirely, and no test reads the CSS text the
way the z-index block does.

**Priority: worth a small addition, not blocking.** The z-index block in the same file
(`CombatViewport.test.tsx:299-330`) is the exact template — a `readFileSync` + regex against
`CombatViewport.css`'s text, pinning `.hud-combat__chrome { pointer-events: none }`,
`.hud-combat__band { pointer-events: auto }`, and `.hud-combat__band--battlefield {
pointer-events: none }`. I'd add this as one more `describe` block beside the existing z-index one,
since the authoring pattern is already established in the same file for exactly this class of
untestable-via-computed-style claim.

---

## 5. Negative-control spot-check (per the brief: A.3 and D.4, at minimum)

**A.3** (`combatSceneLayout.test.ts:326-417`): three negative controls, all genuine —
1. An aspect-blind forward projection disagrees on exactly 240/450 cases; every one of the 210
   agreements is `aspect===1` or `x===0.5` (the two ways the aspect term vanishes) — checked
   explicitly, not just counted.
2. A pan-blind inverse disagrees on exactly 300/450; every agreement is `panX===0` — checked.
3. Dropping row-centring (`r*ROW_PITCH` instead of `(r-(n-1)/2)*ROW_PITCH`) disagrees on 18/19
   row/rowCount pairs; the one agreement is `{row:0, rowCount:1}`, the identity case — checked via
   exact array equality, not just a count.

All three would fail to disagree at all against a correct implementation (I confirmed by reading
the "wrong" functions: each is a real, independently-written alternate formula, not a copy of the
real one with a token changed) — these are not tautological controls.

**D.4** (`combatHalfExtent.test.ts:263-495`): two negative controls, both genuine —
1. Per-row (not battle-wide) `cardColumnX`, applied to a table produced by a *real*
   `assignSupport()` call (not a hand-built layout input): disagrees on exactly 4/12 card slots,
   and the 8 agreements are independently characterized (opponent's 6, viewer row 0's 2) and
   asserted to be exactly those, not just counted.
2. `halfExtentX` computed from units alone (omitting card columns): disagrees at every one of 13
   sampled supporter counts (`unitOnlyHalfExtent < t.halfExtentX` always), and the test goes one
   step further than a bare disagreement count — it finds and asserts at least one case where the
   omission would leave the pan rail wrongly hidden (`correctLimit>0 && wrongLimit===0`), which is
   the actual, materially-wrong consequence doc 04 §8 warns about, not just "a smaller number."

**C.2's non-reproduction guard** (`CardMarker.test.tsx:128-146`) is a different shape — not a
disagreement-count negative control but a targeted falsification of a specific hypothesis (that the
`useState(1/CARD_ASPECT)`→`height=width/aspect` texture-aspect path was the source of the live-smoke
card-sizing defect). It feeds the real on-disk combat-card dimensions through that exact path and
shows the formula is correct once given a correctly-shaped image — i.e., it proves the hypothesis
does *not* reproduce, which is the right thing to record rather than silently dropping a line of
investigation. This is sound but I'd class it separately from the H5-style negative controls above
since its purpose is ruling out a cause, not proving a rule is load-bearing.

All identity-referential claims I checked (A.2, D.1, D.2's re-drop no-op) use `toBe`, never
`toEqual`, confirmed by reading the literal assertion lines above.

---

## 6. Deliberately untested (doc 07 §5) — confirmed present and correctly substituted

- **`<Canvas>` visual output.** No test in this suite asserts rendered pixels. What *is* asserted,
  confirmed across B.4/B.5/C.2/D.3: every unit, card, outline and ghost's `position` prop is
  compared against `combatSlots()`'s real output (never a literal), via the plain-`react-dom`
  serialization trick (`<mesh position={...}>` → a comma-joined DOM attribute) that every one of
  those files' headers explains and that I independently verified reads real values, not stubs.
- **Real drag pointer sequences against a live canvas.** `combatDrop.ts` is exercised purely
  (`combatDrop.test.ts`); the pointer→ground seam (`combatGroundPoint`) is covered by A.3's round
  trip; the one function call connecting them (`CombatDragGhost.tsx`'s per-frame hit test) is
  covered too, but through a captured `useFrame` callback invoked by hand — never a real
  `PointerEvent` sequence against a mounted `<Canvas>`. This matches the doc's stated exclusion
  exactly; no reviewer should look for a Playwright-style drag test here.

No reviewer should treat either absence as a gap — both are named exclusions with reasons, and both
have the stated substitute actually in place.

---

## 7. What "genuinely well covered" looks like here (for calibration)

Since the brief warns that an audit finding nothing is itself the failure mode, and I found very
little: the two items in §4 are the full list of things I would insist on before merge. Everything
else — all 27 ASSERTED lines — I read the actual assertion body for, not just the test name, and in
every case the assertion would fail under the specific violation the acceptance line describes. The
H3 referential-identity class (A.2, D.1, D.2) is the crash class this repo has shipped before
(doc 08 §8's own framing) and it is the most rigorously pinned category in the whole suite — every
one of those tests would catch the blank-page defect a `toEqual`-based version would ship.
