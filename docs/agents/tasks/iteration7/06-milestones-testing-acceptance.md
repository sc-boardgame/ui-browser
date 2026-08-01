# 6. Milestones, testing, acceptance

---

## 0. Before writing any code: getting into the Setup phase

Every feature in this iteration is reachable **only in the first minute of a brand-new game**, and
none of it exists in mock mode. Get this working first — a worker who cannot reach
`CHOOSE_FACTIONS` on demand cannot verify a single acceptance line.

1. **Create a game with a fixed seed** via the `manager` app (`../manager`): seat count, Brood War
   off, no variants, and an explicit seed. The seed makes the drawn planets reproducible, which is
   what makes doc 03's placement acceptance repeatable rather than a new galaxy every run.

   > **CORRECTION (post-implementation, iteration 7 as-built) — this route is not achievable on this
   > machine.** `manager`'s default memory provisioner fabricates an unreachable server URL, and its
   > real provisioner needs a full OpenShift/Argo CD deployment that has never been run here. The
   > workable route that satisfies the same substance (fixed seed, two seats, reproducible planets)
   > is the game server's own `POST /admin/bootstrap` endpoint, or `ui-console`'s non-interactive
   > one-shot scripts. Use one of those instead of the `manager` app.
2. **Claim two seats** (the manager's per-seat take/reveal actions) and open each in its own tab.
   A new game opens **in Setup at `CHOOSE_FACTIONS`** — there is no "skip to a phase" control, so
   *every* new game is a Setup test, and conversely **a game that has left Setup cannot be returned
   to it.** Expect to create many games.
3. **Keep the console panel open** in one tab throughout. It is the ground truth for what the
   server is offering: the console can drive every Setup command today, so "does the map gesture
   agree with the console" is the fastest diagnosis available, and the console remains the escape
   hatch when a half-built gesture strands a game.
4. **Record the seed** in the live-verification log next to each screenshot.

Two consequences for how to work:

- **Milestone 0.5's measurement** (the `PlaceStartingForces` candidate count) requires a game driven
  all the way to `PLACE_STARTING_FORCES` **through the console**, before any of Stream C exists.
  Do it early; it is a 10-minute task that de-risks a whole stream.
- **Stream A is verifiable in seconds** (a new game is already on the faction step) while
  **Stream B/C need a driven game each time.** If work is being split, that asymmetry matters more
  than the file count.

---

## 1. Milestones

Each is a commit-sized, independently reviewable unit that leaves the repo green.

### Stream 0 — foundations (blocks everything)

| M | Work | Doc |
|---|---|---|
| **0.1** | `projectLocalPlayer` survives a viewer absent from `state.players`; regression test with empty `players` + two-seat `turnOrder` | 01 §4 Gap 1 |
| **0.2** | `LocalPlayerState.planetsInHand` projected in the existing planets loop | 01 §4 Gap 2 |
| **0.3** | `Catalog.startingForces` per faction projected from `CatalogIndex` — **for the picker only**; `live/**` reads `CatalogIndex` directly | 01 §4 Gap 3, §3.5 |
| **0.4** | `resolveSceneDropTarget` extracted from `buildDrop.ts`; `buildDrop.test.ts` passes **unmodified** | 03 §2 |
| **0.5** | Measure the live `PlaceStartingForces` candidate count; record it in §6 | 01 §3 |

### Stream A — faction picker

| M | Work | Doc |
|---|---|---|
| **A.1** | `FACTION_ACCENT` in `palette.ts`; portraits in `prep-assets.mjs`; shared faction→slug table | 02 §5, 01 Gap 4 |
| **A.2** | `factionCopy.ts` — six entries, rule-ID-cited abilities | 02 §3 |
| **A.3** | `factionPickerModel.ts` + test (the whole feature's logic) | 02 §4 |
| **A.4** | `matchChooseFaction`; `handleFactionCardClick`; `useFactionPickerActive`/`useChoosableFactions` | 02 §6 |
| **A.5** | `FactionPicker`/`FactionCard`/CSS; confirm-modal hop; mounted in `HudOverlay` | 02 §1, §7 |

### Stream B — staging, planets, base, z-axis

| M | Work | Doc |
|---|---|---|
| **B.1** | `setupStagingModel.ts` (the D5 step table) + test | 03 §3 |
| **B.2** | `SetupStaging.tsx` rendering planets + base token; drag start only, no drop yet | 03 §3 |
| **B.3** | `matchPlacePlanet` + `attachmentPrintedSide` handling, both spellings | 03 §4 |
| **B.4** | Ghost derivation (`placeNeighbour` export) + the round-trip test | 03 §4, §7 |
| **B.5** | `setupPlacementStore` + `SetupPlacementLayer` + ghost drop targets; planet drop submits verbatim; empty-map board-wide target | 03 §4, §5 |
| **B.6** | Base drag onto areas + legal-area highlight; verify the existing click path and the Commands-bar Decline are untouched | 03 §6 |
| **B.7** | Z-axis: `setupZAxis.ts`, the two matchers, the half-placed state and marker | 04 |

### Stream C — starting forces

| M | Work | Doc |
|---|---|---|
| **C.1** | Roster + transport rows in `setupStagingModel`, driven by `core`'s `startingForcesRows` | 05 §2 |
| **C.2** | `startingForcesStore` (draft + `placed` set, over `withAreaAssignment`) + provisional tokens | 05 §3 |
| **C.3** | `matchStartingForces` + `areaAcceptsRosterUnit` + tests | 05 §4 |
| **C.4** | Unit/transport drags with partial-consistency highlighting | 05 §4 |
| **C.5** | `StartingForcesConfirmRow` in the Commands bar + `submitStartingForces` | 05 §5 |

---

## 2. Dependency order

```
0.1 0.2 0.3 0.4 0.5
 │   │   │   │
 │   │   └───┴──────────────► A.1 → A.2 → A.3 → A.4 → A.5
 │   │
 └───┴──► B.1 → B.2 → B.3 → B.4 → B.5 → B.6 → B.7
                  │
                  └────────► C.1 → C.2 → C.3 → C.4 → C.5   (needs B.1, B.2, 0.4)
```

A and B are parallelisable across two workers. C should not start before B.2 lands.

### 2.1 Collision map — the files two streams both touch

Only four files are shared. Every other file in this iteration is created by exactly one stream, so
parallel work is safe as long as these four are handled as stated (the same discipline iteration 6
doc 05 §1.1 used to keep three streams conflict-free).

| File | Touched by | Rule |
|---|---|---|
| `src/live/commandBridge.ts` | A (`matchChooseFaction`), B (`matchPlacePlanet`, two z-axis matchers), C (`matchStartingForces`) | **Append only**, each matcher in its own section with its own header comment. Never edit a neighbour's matcher. Merge conflicts here are line-adjacent, not semantic. |
| `src/live/liveGestures.ts` | A, B, C — one entry point each | Append only, same rule. Do **not** invent a shared `SETUP_MATCHERS` array: unlike `UNIT_DROP_MATCHERS` these gestures are not alternative readings of one drag, they are four different drags. |
| `src/live/liveReact.ts` | A, B, C — one or two hooks each | Append only. |
| `src/hud/setup/setupStagingModel.ts` | B creates it (planet, base, zaxis rows), C adds the unit/transport rows | B lands it first (M B.1); C adds rows. The step table in decision **D5** is the contract between them — agree on the full `StagingItem` union in B.1 even though C fills two of its members later. |

`src/state/setupPlacementStore.ts` is B-only (doc 04 adds a field to it, still stream B).
`src/state/startingForcesStore.ts` is C-only. `src/hud/setup/FactionPicker*` is A-only.
`src/live/sceneDrop.ts` is Stream 0 and frozen once extracted.

---

## 3. The test bar

Unchanged from the repo standard (hookup guide §4.4), restated because Setup tempts shortcuts:

- **Every new matcher, projection function, and pure policy module gets a colocated test.**
  Non-negotiable. The matchers are where a client-side rule would creep in.
- **Prefer a pure module + test over a DOM test.** Every feature in this iteration has its decisions
  in a named pure module for exactly this reason (`factionPickerModel`, `setupStagingModel`,
  `setupZAxis`, `setupForces`, the ghost derivation). No component-level test is planned; if you
  find yourself needing one, first check whether the decision can move into the pure module.
- **The ghost round-trip test (B.4) is the load-bearing one.** It is the only thing standing between
  a correct highlight and a plausible-but-rotated one, and a rotated ghost is exactly the kind of
  bug that survives review and shows up in a live game.
- **`importBoundary.test.ts` must pass unmodified.** `hud/setup/**` may not import `sc-console/core`;
  `live/**` may not import `scene/**`/`hud/**`. If a new module wants to break one of those, it is
  in the wrong directory.

## 4. Green gates

```bash
npm run build     # tsc -b && vite build   — must exit 0
npm run lint      # oxlint                 — must print nothing
npm test          # vitest run             — every test, including the new ones
npm run prep-assets   # once, after A.1 — then confirm public/assets/portraits/ has six files
```

Plus, cross-repo: nothing in this iteration changes a wire shape, so
`ui-console`'s `wireManifest.test.ts` should be unaffected. If it goes red, something in this
iteration touched the mirror and shouldn't have.

---

## 5. Acceptance criteria

Checked against a **live** two-player game (a hotseat pair is enough; six players for the picker
row is better if it can be arranged).

### Faction picker

- [ ] The six cards appear the moment the game enters `CHOOSE_FACTIONS`, for **both** seats, and
      disappear on their own when the step advances.
- [ ] Card order is fixed and does not change as factions are taken.
- [ ] Portrait, race, faction name, blurb, starting units/workers/transports, and the ability line
      all render; starting-force numbers match `docs/rules.md`/the faction sheet.
- [ ] Each card carries a visible accent in its faction's colour; the two factions of a race are
      distinguishable from each other.
- [ ] On my turn: clicking an available card asks for confirmation, then takes the faction.
- [ ] The moment the other seat takes a faction, that card greys out **and names them** — on my
      screen, without a reload.
- [ ] Not my turn: no card is clickable, all six still render, and a "waiting for another player"
      caption is shown (no guessed name).
- [ ] Clicking a taken card does nothing and shows no error.

### Planets and base

- [ ] The staging area appears at the top during `PLACE_PLANETS_ROUND_1`, holding my two drawn
      planets (and nothing of anyone else's).
- [ ] First planet in the game: dragging it onto the empty board places it centred.
- [ ] Second and later: picking up a planet lights up every legal connector; approaching one
      brightens the exact space and orientation the planet will occupy; dropping there places it
      **at that spot and rotation** — the ghost and the result agree.
- [ ] A drop away from any ghost places nothing and reports an honest miss.
- [ ] Not my turn: a planet can still be picked up, but nothing highlights and a release reports the
      miss (never a silent snap-back).
- [ ] Base: while a base decision is pending, the base token is in the staging area; dragging it to
      an area places it; the pre-existing **click** on an area still works identically.
- [ ] `DeclineBasePlacement` appears in the bottom Commands bar in round 1, and is absent in round 2.
- [ ] Exactly one Decline surface exists on screen.

### Z-axis

- [ ] The z-axis item appears in the staging area only during `PLACE_Z_AXIS_ROUTES`, and only when
      I have a legal placement.
- [ ] Dragging it highlights candidate major-end stubs; dropping marks that stub and re-highlights
      only the legal minor ends, none of them on the same planet.
- [ ] The second drop places the route and it renders with both ends on the map.
- [ ] Cancelling mid-gesture returns to the major-end highlight with nothing sent.

### Starting forces

- [ ] The staging area holds exactly my faction's roster, in catalog order, one item per unit
      (identical types not collapsed), plus one transport.
- [ ] Dragging a unit onto an area of my base's planet leaves a provisional token; it can be moved
      again or returned to staging.
- [ ] An area that would exceed its unit limit stops accepting further units.
- [ ] The transport can be dropped only on a route connected to my base's planet.
- [ ] The Confirm row shows progress ("3 of 5 units placed") and enables only when everything is
      assigned.
- [ ] Confirm sends **one** command; all units and the transport appear together after the re-seed.
- [ ] A rejection keeps my assignment and reports why.

### Steps with no UI

- [ ] `DETERMINE_FIRST_PLAYER`, `ASSEMBLE_EVENT_DECK`, `DRAW_PLANETS`, `SPLIT_DECKS`,
      `DRAW_STARTING_HANDS` pass without an error toast, a stuck overlay, or an empty staging box.

### Regression

- [ ] Mock mode is byte-identical in behaviour: no setup UI, no new drag kinds reachable, every
      pre-existing scene/HUD test passing unmodified.
- [ ] The console remains a complete alternative route through the whole Setup phase.

---

## 6. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | **Ghost orientation is subtly wrong** — printed vs. compass frame is the single most error-prone thing in the galaxy model, and it already caused one shipped bug (`Attachment.existingSide`'s rename). | The B.4 round-trip test; reuse `placeNeighbour` rather than new arithmetic; never read `existingSide`/`existingPlanetPrintedSide` directly. |
| R2 | **`PlaceStartingForces` candidate volume** — `areaCount ^ rosterSize × routes`, unbounded and unmeasured. | M0.5 measures it before C starts. If the fetch is slow, that is an upstream conversation (a narrower legal query), **not** a client-side filter. |

> **CORRECTION (post-implementation, iteration 7 as-built) — R1 was realised, not merely mitigated.**
> Doc 03 §4's own ghost-derivation instructions (as originally written) specified a pre-rotation that
> double-applies `quarterTurns`, exactly the "printed vs. compass frame" trap this row warns about.
> It was caught before shipping by the B.4 round-trip test, and a negative-control test measuring
> the doc's literal formula found 192 of 256 cases disagree with the real layout. See the correction
> on doc 03 §4 for the full account, and
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.5.
>
> **Milestone 0.5's measurement may still be outstanding** — record it here once available. This
> sentence is written to stay true either way: outstanding unless `live-verification.md` (owned by a
> separate verification pass) records a number.
| R3 | **Viewer absent from `state.players`** breaks projection on the very first frame of every game. | M0.1, first thing, with a test. |
| R4 | **Four new DOM→scene drops** could each drift into a private copy of the same search. | M0.4 extracts the shared half up front, before any of them is written. |
| R5 | **`GAL-BG-120`'s "route returned to the box" is invisible** to the client. | Doc 04 §5 — render nothing rather than guess; escalate upstream only if live play proves it confusing. |
| R6 | **Two Decline surfaces / two confirm surfaces** — the exact defect iteration 6's integration fix had to undo. | Doc 03 §6 and doc 05 §5 both forbid it explicitly; the acceptance list checks for it. |
| R7 | **Portrait aspect ratios** vary between the six source files. | `object-fit: cover` with a top anchor, fixed card aspect; check all six visually in A.5, not just one. |
| R8 | The staging area **collides with `TopBar`** or the build staging modal's coordinates. | Doc 03 §8 — reuse iteration 6 doc 06's measurements. |

---

## 6.1 What this plan does NOT decide — the open items a worker will hit

Stated plainly so nobody mistakes silence for a decision. None blocks a start; each is a judgement
call to make at its milestone and record in the live-verification log.

| # | Open item | Who decides, when |
|---|---|---|
| O1 | **Exact card dimensions and the 2/3 ÷ 1/3 split** at six-across on a small viewport. The ask fixes the proportion, not the breakpoint behaviour. If six cards at a readable size don't fit a 1280px viewport, shrink the body text before breaking the row into two — the row being one row is the design. | A.5, visually |
| O2 | **The six blurb/ability strings.** Doc 02 §3 fixes the shape and the rule-ID citation requirement, not the prose. | A.2, against `rules.md` |
| O3 | **Six accent hex values.** Constraint stated (siblings within a race, contrast against portraits and `PLAYER_COLORS`), values not chosen. | A.1 |
| O4 | **Ghost visual treatment** — translucent disc + connector tick is a starting point, not a spec. | B.5, visually |
| O5 | **Whether provisional starting-unit tokens reuse `placementStore.pending`** or need a parallel list. Doc 05 §3 states the preference and the limit; the shape decides it. | C.2, on inspection |
| O6 | **Whether the base token in staging is worth it** at all, given the area click already works and is one gesture shorter. Build it (the ask asks for it), but if live verification shows the click is strictly better, say so rather than defending the drag. | B.6, in verification |

> **CORRECTION (post-implementation, iteration 7 as-built) — how each of these landed.**
>
> - **O1**: six cards stay one row via a flex layout with `clamp()`-scaled body text, rather than
>   ever breaking into two rows.
> - **O4**: the ghost's visual treatment is a translucent ring plus one radial tick per printed
>   connector — not a plain disc. A plain disc would look identical at all four rotations, which is
>   exactly the R1 mistake made invisible on screen even if the underlying math were right.
> - **O5**: resolved to *neither* option this row names. `StartingForcesLayer.tsx` stores no token
>   list at all — it derives each provisional token's position live from `startingForcesStore`'s
>   `draft`+`placed` plus the already-registered area/route drop targets' own `worldAnchor`. See the
>   correction on doc 05 §3.
> - **O6**: the base *click* is strictly better than the base *drag* — confirmed, not merely
>   suspected. The click is one gesture shorter, and it carries `DeclineBasePlacement` in its
>   chooser when both are legal, which the drag structurally cannot (a drag onto an area unavoidably
>   means "place it here"). The drag was still built, because the ask names it explicitly.
>
> See [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) for the
> full as-built account of each.

## 7. Deliverables at the end

- All milestones above, green on the three gates.
- A `live-verification.md` in this directory recording the acceptance run (the iteration-6
  equivalent is the model), with screenshots of: the six-card row with one faction taken, a planet
  ghost next to its placed result, the half-placed z-axis, and the Confirm row at "3 of 5".
- One paragraph appended to `docs/ui-element-hookup-guide.md` §3.7 recording the
  `resolveSceneDropTarget` extraction — the guide explicitly asks the third DOM→scene drop to
  revisit that decision, and this iteration is the one that did.
