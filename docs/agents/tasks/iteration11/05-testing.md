# 05 — The test bar, per milestone, and the assertions that pin each invariant

The bar is the repo's standing one (hookup guide §4.4), restated for the four places this iteration
is most likely to regress. Nothing here is optional; the assertions in §2 are named individually
because *"obvious"* is exactly how each of them gets dropped.

---

## 1. The standing bar, restated

- **Prefer a pure module + colocated `*.test.ts` over a component/DOM test.** Every projection
  function, every matcher, every pure policy decision gets one. `eventCardPlay.ts` and
  `eventCardTrayVisibility.ts` exist *specifically* so the two hardest decisions in this iteration
  are testable with no DOM — the same split `resourceModalPolicy.ts` and `commandsAreaVisibility`
  already use.
- **Every new matcher gets colocated cases in `commandBridge.test.ts`** against a hand-built legal
  set. Not optional: these tests are the whole proof that a matcher only ever *selects*.
- **`toBe`, never `toEqual`, for a selected command.** `toEqual` passes for a hand-built lookalike;
  `toBe` passes only for the actual array element the server sent. **This is the single assertion
  that distinguishes "selected from `legal`" from "constructed and coincidentally right."**
- **No pre-existing test may be edited to accommodate a change.** If one fails, the mock-mode gating
  is wrong (hookup guide §4.5). Fix the gate.
- **Every deferral gets its `10-known-limitations.md` row in the commit that decides it**, not in a
  cleanup pass (iteration6 doc 05 §2).

---

## 2. The seven load-bearing assertions

These are the ones that will not fire in a small fixture, or that look redundant until they catch
something. **Each gets its own named test.**

### 2.1 `needsResolutionEditor`, not `needsResolution` — the Refinery Bombardement regression

`eventCardPlay.test.ts`. Refinery Bombardement (`DepleteAreas(1, false)`) must produce
`{kind:'pick'}` with N options for N legal candidates and open **no** editor path. Paired with a
**negative control** in the same test file that computes the classification using `needsResolution`
(`resolutionEditor.ts:507-509`) and asserts it **disagrees**.

> **CORRECTION (M3, landed).** This paragraph originally justified the negative control with
> *"because both predicates are `true` for this card and only the second is the question being
> asked."* **The second half of that is wrong, and it is the wrong half to be wrong about.**
> Verified against source: for Refinery Bombardement `needsResolution` is `true`
> (`DepleteAreas ∈ RESOLUTION_BEARING_EFFECTS`, `:490-504`) but
> **`needsResolutionEditor` is `false`** — its `DepleteAreas` arm answers
> `maxAreas > 1 || optional`, and this design is `(1, false)` (`:554-560`). The two predicates give
> **opposite** answers here, which is *why* the control has any force: gating on the broad one
> classifies the card as a form and opens the redundant editor, which is the shipped defect. The
> conclusion ("they disagree; follow the narrow one") was always right; the reason given for it was
> not. The landed test asserts both values by name so this cannot drift again.

This is a shipped defect being pinned, not a hypothetical: `resolutionEditor.ts:517-524` records the
user report.

### 2.2 Every option is `toBe` an element of the input `legal`

`eventCardPlay.test.ts`, applied across the whole taxonomy table as a loop, not per card:

```
for every plan produced from a fixture legal set:
  every command reachable from the plan satisfies legalArray.includes(command)   // identity, not equality
```

**This is the legality rule as an executable statement**, and it is the one assertion that would
survive a rewrite of everything else.

### 2.3 The tray and the options row cannot disagree

`eventCardPlay.test.ts` + `eventCardTrayVisibility.test.ts`. Assert directly that
*a card the tray marks selectable always yields a plan with at least one actionable affordance*, and
that *a card yielding `{kind:'unsupported'}` is still selectable and still visible*.

This is the property `unitDropCandidates` guarantees for the hover highlight vs. the drop — hookup
guide §5.2: *"one function, so the highlight can never promise a destination the drop then refuses."*
**Sharing the function is not the same as testing the property.**

### 2.4 The redaction fixture — six locations, two seats

`projectView.test.ts` (M1). One card at each of the six `EventCardLocation` variants
(`EventCardLocation.java:17,30,43,47,51,55`), for two seats, in one fixture:

| Assertion | Why it is the one that matters |
|---|---|
| `eventCardsInHand` contains exactly the viewer's own `Revealed` ids | the positive case |
| **the viewer's own `DrawnUnread` card is ABSENT** | a `location.player === wire.player` filter *without* the kind check passes every other assertion and fails only this one |
| no opponent id appears in either field, at any location | rule 2 |
| `pendingEventCardResolution` is set iff the viewer owns a `DrawnForImmediateExecution` | M4's whole precondition |
| `eventCardsInPlay` (`projectView.ts:796-813`) is **unchanged** | the allowlist must not have been loosened by accident |

### 2.5 The two `DragKind` unions agree (M7)

`src/state/uiStore.ts` and `src/scene/dnd/types.ts` are hand-synced across a deliberate boundary
(`live/**` cannot import `scene/**`). Iteration 6 doc 04 §5 already names this a load-bearing test:
*"they are hand-synced across a deliberate boundary; a test is cheaper than the next drift."*

### 2.6 Matcher disjointness, in **both** directions (M6, M7)

Put both command types in **one** legal set and assert each matcher sees only its own:

| Pair | Why they collide |
|---|---|
| `matchCardFundedBuildingOrModulePurchase` vs `matchPurchaseBuildingOrModule` (`:674`) | same upgrade, two commands |
| `matchGainUnitsChoice` vs `matchBuildUnitDrop` (`:570`) | **both put a unit in an area**; only `@type` separates them |
| `matchPlayEventCard` vs `matchResolveDrawnEventCard` | post-`cf028d6` the same card can be offered under both `@type`s at once (`resolutionEditor.ts:410-419`) |

The shape is the one `13-build-modal.md:1493-1497` established for the technology pair.

### 2.7 `withResolutionPayment`'s pre-existing tests pass **unmodified** (M6a)

Not "pass" — **unmodified**. The generalization's entire acceptance is that the test file does not
appear in the commit's diff. This is the repo's own proof-of-faithful-extraction idiom
(`14-setup-phase.md:193-196`: *"`buildDrop.test.ts` passing unmodified through the extraction commit
is the proof the extraction is faithful"*).

---

## 3. Per milestone

### M1 — projection + R7

| Test file | Assertions |
|---|---|
| `projectView.test.ts` | §2.4's five rows |
| `commandsArea.test.ts` | `DeclineEventCards` is `'prompted'` at `RegroupingFrame`/`PLAY_EVENT_CARDS` (`commandsArea.ts:107`, `:307-311`) and appears in `commandsAreaEntries`' output (`:351-354`) |
| `commandsArea.test.ts` | the drift alarm (`:24-32`) and its reverse (`:34-41`) still pass, **unedited** |
| `fixtures.test.ts` | mock fixtures still consistent |
| *the whole suite* | every pre-existing hand-built `LocalPlayerState` literal compiles unedited |

### M2 — tray shell

> **CORRECTION (M2, landed).** `EventCardTray.test.tsx` moved with its component to
> `src/hud/event/` (see `04-milestones.md` §2 M2's CORRECTION). And "open + hidden → the toggle
> alone" is not a fourth `eventCardTrayVisibility` return value — that function's signature is
> fixed at exactly three (`04-milestones.md` §2 M2's own words). It is produced by combining that
> function's `'absent'` (no row) with a SEPARATE, colocated `eventCardTrayToggleVisible(phaseOpen,
> selectedCardId)` (toggle: yes, independent of `trayHidden` on purpose — see
> `eventCardTrayVisibility.ts`'s header for the full design note). There is no literal
> `HudOverlay` snapshot file in this repo (`toMatchSnapshot` is used nowhere in `src/`) — "byte
> identical in mock mode" is pinned instead by `EventCardTray.test.tsx`'s own mount-safety describe
> block (mock mode + pre-projection live mode both render nothing, without throwing — the same
> regression class `SetupStaging.test.tsx` was written for).

| Test file | Assertions |
|---|---|
| `eventCardTrayVisibility.test.ts` | the full truth table: phase closed → `absent`; open + no selection + not hidden → `rowWithToggle`; open + hidden → `absent` (the ROW hides — the toggle survives via the separate `eventCardTrayToggleVisible`, CORRECTION above); open + a selection → `row` with **no** toggle (the R6 reading); `trayHidden` resets on a closed→open transition (pinned at the component level, `EventCardTray.test.tsx`) |
| `EventCardTray.test.tsx` (now at `src/hud/event/`) | selecting a tray card does **not** write `uiStore.selectedCardId`, and vice versa — §2.3's sibling, and the one a "reuse `CardHand`'s store" shortcut would fail; plus the mount-safety regression class (CORRECTION above) |

DOM tests are acceptable here only because the decision is already extracted; `EventCardTray.tsx`
itself should be thin enough that its only tests are the ones above.

### M3 — classifier + options row

| Test file | Assertions |
|---|---|
| `eventCardPlay.test.ts` | one case **per design** from [`02-card-taxonomy.md`](./02-card-taxonomy.md) §§4–6 — 18 confirm, 6 pick, 14 unsupported/handoff. §2.1's negative control. §2.2's loop. `undefined` def → `{kind:'unsupported'}`, **never** `{kind:'confirm'}` (mirroring `needsResolutionEditor`'s own `:543` fail-safe polarity) |
| `commandBridge.test.ts` | `matchPlayEventCard`, `matchDeclineEventCards` — `toBe` selection, empty on a mismatched card id |
| `liveGestures.test.ts` | `submitEventCardOption` **throws** on any command type outside the three in scope; it calls `submitDirect`, **never** `openConfirmFor` |
| `commandsArea.test.ts` | the drift alarm still green after the reason-string edits |

**The one negative that must be explicit:** a test asserting **no `Decline`-labelled affordance
exists in `EventCardOptionsRow` or `EventCardTray`**. Two surfaces for Decline has been a real shipped
defect twice (`12-live-map.md:736-753`; `14-setup-phase.md:434-446`).

### M4 — `ResolveDrawnEventCard`

| Test file | Assertions |
|---|---|
| `commandBridge.test.ts` | `matchResolveDrawnEventCard` — `toBe`; §2.6's third pair |
| `eventCardPlay.test.ts` | a legal set with a card offered under **both** `@type`s produces **two distinct** plans, not one merged one — the `cf028d6` hazard |
| `eventCardPlay.test.ts` | `resolvedCardsOf` is the only card-list reader; a `ResolveDrawnEventCard` with `groupBy: ['card']` (singular, `catalogOfCommands.ts:464`) classifies identically to its `PlayEventCard` sibling |
| — | **no test asserts a client-side pre-empt of `Rejection.java:313/:321/:330`** — grep the diff for their names; their absence from `src/` is the assertion |

### M5 — technology handoff

| Test file | Assertions |
|---|---|
| *(existing §13.19 suite)* | **passes unmodified** |
| `eventCardPlay.test.ts` | both designs → `{kind:'handoff', target:'overlayTechnology'}`; the `free` variant is not a distinct branch |
| — | `overlayPageForFrame` is untouched — grep the diff |

### M6 — `PurchaseBuildingOrModuleChoice`

| Test file | Assertions |
|---|---|
| *(M6a)* | §2.7 — the pre-existing test file is not in the diff |
| `commandBridge.test.ts` | §2.6's first pair, both directions |
| `cardFundedPurchase.test.ts` | Brilliant Engineering's empty offered payment sums to `{0,0}` and composes an empty `PaymentWire` with **no `free`-flag branch** |
| — | **no subtraction anywhere in the diff** — grep for `-1`, `discount`, `free` in changed lines and justify each hit |
| a page test | the card-funded UPGRADES page renders only where `overlayPageForFrame` produced `null`, seeded with a real Build order **and** a card-funded offer at once |
| a submit test | under-staging toasts and **`submit` is asserted not called** (`13-build-modal.md:1357-1360`) |

### M7 — `GainUnitsChoice`

| Test file | Assertions |
|---|---|
| `commandBridge.test.ts` | `matchGainUnitsChoice` — `toBe`; a wrong `areaIndex` selects nothing; §2.6's second pair |
| `placementStore.test.ts` | the `'grantedUnit'` variant round-trips; §2.5 |
| `placementDrag.test.ts` | a rejected granted-unit submit **does not call `buildStore.restoreItem`** — the assertion that pins the no-cart-item divergence |
| `sceneDrop.test.ts` | passes **unmodified** — the search half is reused, not changed |
| — | **no compose-then-confirm store exists in the diff**; `startingForcesStore.ts` is not in it either. Grep |
| — | **no area-capacity or unit-limit comparison anywhere.** `14-setup-phase.md:532-537` proves this is achievable: *"neither `areaAcceptsRosterUnit` nor `routeAcceptsTransport` contains a count comparison"* because the engine already enumerated the legal space |

> **AS LANDED (M7).** Four test files beyond the table above, each pinning something the table
> assumed rather than named:
>
> | Test file | Assertions |
> |---|---|
> | `live/grantedUnits.test.ts` (**new**) | the printed label comes from `core`'s `resolutionModelsFor`; the unit ids come from the card DEFINITION (never parsed out of the label); `GainUnitsOrTransports.unitOptions` reads the same way; every degrade level names the branch by printed POSITION rather than inventing a unit |
> | `scene/map/tokens/unitModelFor.test.ts` | `grantedUnitModelIds` DROPS an id with no shipped model instead of falling back to the race representative — the executable form of "never guess a unit type" |
> | `hud/event/EventCardStaging.test.tsx` (**new**) | mount safety in mock mode and pre-projection live mode (the unconditional-mount crash class); ONE tile per OFFERED branch, de-duplicated across destinations; the press capturing card/option/label/ids at drag-start and STOPPING propagation (without which the tray's click-away would deselect the card mid-drag); **and the explicit negative — no `Decline` affordance anywhere on the surface** |
> | `live/liveGestures.test.ts` | `submitGrantedUnitPlacement` selects the offered command by `toBe` and submits it VERBATIM (no payment, no field substitution at all); never opens the console panel; 0 candidates → toast + no submit; >1 → the chooser |
>
> The `placementDrag.test.ts` rejection test landed with two siblings: `removeItem` is never called
> either, and the worker staging is untouched — a grant is not paid for.

---

## 4. The grep list — run before calling any milestone done

Iteration 6's acceptance discovered a real client-side-rulebook exception only because someone
actually ran the grep (doc 05 §5, the post-audit correction). Run these over the **added** lines:

| Grep | What a hit means |
|---|---|
| `capacity`, `limit`, `maxAreas`, `maxUnits` | a client-side rule. There is no case where this is correct in this iteration |
| `\.length >=`, `\.length >` on a legal-derived list | probably a limit check wearing a disguise |
| `owner ===`, `player ===` outside the projection's two location filters | an ownership rule the server already applied |
| `Decline` in `src/live/hud/EventCard*` | a second Decline surface |
| `openConfirmFor` in any new file | the console redirect (`01-architecture.md` §4.4) |
| `toEqual` in a new matcher test | §2.2 defeated |
| `discount`, `free`, a literal `- 1` (M6) | a client-side price computation |
| `DrawnUnread` in any render path | a redaction leak |

**Every hit must be justified in the PR description or removed.** *"It's only a readout"* is a valid
justification — iteration 6 found 29 hits and 28 of them were readouts — but it has to be **said**.

---

## 5. What is deliberately NOT tested

- **`EventCardTray.tsx`'s rendering beyond §3's two cases.** Its decisions are all extracted; a
  snapshot of a card row is churn.
- **`sc-console/core`'s own helpers.** `needsResolutionEditor`, `resolutionModelsFor`,
  `toResolution`, `candidateResolutionsFor` are tested upstream (`eventCardCollapse.test.ts` among
  others). This repo tests *that it calls them and how it uses the result*, never their internals.
- **The engine's legality.** No test in this iteration asserts that a particular card *should* be
  playable in a particular state. That is `rulesEngine`'s.

---

## 6. Acceptance checklist

- [ ] `npm run build` exit 0; `npm run lint` silent; `npm test` all pass, **count recorded and
      re-measured**, not copied from this plan
- [ ] Event cards appear in a centred row at Regrouping Step 8, several fitting side by side (R1/R2)
- [ ] Clicking a card selects it; clicking again or clicking away deselects (R3)
- [ ] A one-shot card shows exactly one confirmation button (R4a)
- [ ] A multi-option card shows all its options as buttons (R4b)
- [ ] A technology/building card opens the existing overlay page rather than inventing buttons (R4c)
- [ ] A unit-granting card opens a staging area with the unit inside, dragged onto a map area (R4d)
- [ ] The toggle appears above the row while the decision is pending and **vanishes on selection**
      (R5/R6) — with the interpretation confirmed by the maintainer or the one-line alternative taken
- [ ] **`DeclineEventCards` is in the Commands area and nowhere else** (R7)
- [ ] The tray is **absent** outside Step 8 — verified at a moment when it is genuinely empty, not
      assumed
- [ ] No option shown anywhere is unbacked by a `legal` element right now
- [ ] Every unsupported card **says so plainly, stays visible, and keeps the console reachable** —
      no card silently disappears and none offers a partial answer
- [ ] The `EXCLUDED_COMMAND_TYPES` reason strings for `PlayEventCard` (`:191`) and
      `ResolveDrawnEventCard` (`:202-203`) name the tray; the drift alarm passes unedited
- [ ] `src/hud/bottom/EventCardsInPlay.tsx` is **not in the diff**
- [ ] `src/live/importBoundary.test.ts` and `src/console/importBoundary.test.ts` pass **unmodified**
- [ ] Mock mode: every pre-existing scene/DnD test passes **unmodified**
- [ ] §4's grep list run, every hit justified in writing
- [ ] Every deferral in [`03-resolution-kinds/`](./03-resolution-kinds/README.md) has a
      `10-known-limitations.md` row, and `:34`'s existing `RelocateUnitsChoice` row is **amended, not
      duplicated**
- [ ] The upstream `ui-console` ask (Q5) is raised, whether or not it is answered
- [ ] `docs/design/ui-design/16-event-cards.md` written from `src/`, not copied from this plan

---

## 7. Live verification — the acceptance that actually matters

Unit tests cannot tell you whether a card row is usable, and this repo has a documented history of
shipping "finished" work never seen in the running app (iterations 3, 3.1 and 4 each did).

**Setup:** a real Java server + `npm run dev` + two seats. Drive to Regrouping Step 8 with cards in
hand. **Console panel CLOSED throughout** — if it has to be opened for a card the plan claims to
cover, the iteration failed its brief.

1. Reach Step 8. **Expect:** the row appears, centred, several cards side by side, with the toggle
   above it.
2. Toggle off, toggle on. **Expect:** the row hides and returns; nothing else moves.
3. Select a card. **Expect:** it enlarges, the toggle **disappears**, options appear in the button
   area. *(Capture this — it is R5/R6's whole acceptance and the assumption most likely to be wrong.)*
4. Play a bucket-A card (any Strategy card). **Expect:** one button, one command, the card lands in
   the play area on the next re-seed.
5. Play **Refinery Bombardement**. **Expect:** N area buttons, **no editor**, no console. *(This is
   the shipped-defect regression. Capture it.)*
6. Play **Rich Vein**. **Expect:** the area buttons **plus** a distinct "workers only" option.
7. Reach a card the UI cannot compose (Navigation Error, Surprise Assault). **Expect:** the card is
   still there, still selectable, and says plainly that it is not playable from the board — **not a
   missing card and not a broken button.** *(Capture it. This is the honest-degradation acceptance.)*
8. Decline. **Expect:** the Decline button is in the Commands area, there is exactly **one** of it,
   and the row and toggle both disappear afterwards.
9. Play **Accelerated Progress**. **Expect:** the drawn card appears in the tray and the other cards
   become unavailable; resolving it works; attempting anything else produces the engine's own
   rejection toast, not a client-side block.
10. Play **Technological Advance**. **Expect:** the overlay opens at the Technology page **by
    itself** on selection — the auto-open gap closed.
11. Play **Scouting Party**. **Expect:** staging tiles per printed option with real 3D models; drag
    one onto a friendly area; one command; the unit appears on re-seed. Then drag onto an illegal
    area. **Expect:** an honest refusal, never a silent snap-back.
12. Watch an **opponent's** Step 8. **Expect:** your tray does not appear. *(The turn-order guard,
    and the single easiest thing to get wrong.)*

**Capture screenshots** into `docs/agents/tasks/iteration11/screenshots/` for at least steps 3, 5, 7
and 11, and write the run up as `live-verification.md` in this folder, following
[`../iteration5/live-verification.md`](../iteration5/live-verification.md)'s shape.

---

[README](./README.md) · [01 — architecture](./01-architecture.md) ·
[02 — card taxonomy](./02-card-taxonomy.md) ·
[03 — resolution kinds](./03-resolution-kinds/README.md) · [04 — milestones](./04-milestones.md) ·
[06 — open questions](./06-open-questions.md)
