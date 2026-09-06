# `ui-browser` — Quick-Start Summary (for AI agents)

Fast-start reference. For full detail, see [`ui-design.md`](./ui-design.md) (as-built design doc,
now covering **Iteration 3.1** — a short fix pass on top of Iteration 3: relocating the resource
summary panel into the bottom bar + doubling worker-icon art + resource-modal detail polish
(default-resource headers, no per-card value overlay, top-left-anchored snappoints), retuning the
z-axis half-disc marker to cap the stub bridge flush, and replacing the ineffective card-height-
relative enlarge lift with a viewport-height-scaled top anchor. Iteration 3 before it landed four
parallel streams on top of Iteration 2.1: scene-marker/snappoint fixes + a dice-pattern unit-token
cluster layout, a z-axis marker orientation/placement rework with world-space route snappoints, a
compact worker/resource summary panel backed by a new reusable modal + DOM drag-and-drop system,
and lifted/isolated card-enlarge & hand-hover behavior), the Iteration 3.1 plan in
[`../agents/tasks/iteration3.1/README.md`](../agents/tasks/iteration3.1/README.md), the Iteration 3
plan in [`../agents/tasks/iteration3/README.md`](../agents/tasks/iteration3/README.md), the
Iteration 2 plan in [`../agents/tasks/iteration2/README.md`](../agents/tasks/iteration2/README.md),
and the original (Iteration 0) plan in
[`../agents/tasks/implementation-init/`](../agents/tasks/implementation-init/README.md) (all
superseded by `ui-design.md` where they disagree — see [its §8](./ui-design/08-deviations.md) for
the deviation list).

**Hookup Phase 2** landed on top of all the above, as an *addition* rather than a change to any of
it: a real-server **console panel** (`src/console/`) — a visualization of the sibling `ui-console`
terminal app, consuming its isomorphic `core` in the browser as `sc-console/core` — mounted beside
the untouched mock-driven map/HUD. See [its plan](../agents/tasks/hookup1-plan/hookup1-phase2/README.md)
and [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) for the full as-built detail
(the deviation from that plan: a tabbed Log/Actions/Overview panel, not the plan's stacked layout).

**Hookup Phase 3** landed on top of Phase 2: the map/HUD can now render and play the **real game**.
A new `src/live/` subsystem shares the console's one `GameSession`: a pure **projection layer**
(`live/projection/` — wire `PlayerView`/catalog → the exact mock-shaped `PlayerView`/`Catalog`
`gameStore.seed()` already takes, including a galaxy-layout derivation from routes), a
**live mode** (`ConsoleProvider` hoisted to the App root; `EngineProvider` swaps
`MockEngineClient` for a `SessionEngineClient` whenever a seat is active and the persisted
"Map: live/mock" toggle allows; re-seed on every view refresh, no client-side event folding), and
a **gesture→command bridge** (`live/commandBridge.ts` + `liveGestures`/`liveReact`) that turns
existing UI interactions — unit drags, order-stack clicks, planet-click order placement, Setup
base clicks, buildable-unit tile drags — into real server commands gated purely by
`legal-commands` presence, with payment-bearing commands handed to the console panel's own
confirm/editor flow (`consoleStore.pendingConfirm` mailbox). Mock mode is byte-identical when no
seat is connected. See the plan in
[`../agents/tasks/hookup1-plan/hookup1-phase3/`](../agents/tasks/hookup1-plan/hookup1-phase3/README.md),
the as-built detail in [`ui-design/12-live-map.md`](./ui-design/12-live-map.md), and the
developer guide [`../ui-element-hookup-guide.md`](../ui-element-hookup-guide.md).

**Iteration 4** landed on top of Hookup Phase 3 (plus its two live-testing bug-fix passes): the
Build overlay (`src/hud/build/**`, previously a client-only prototype — see
[`ui-design/13-build-modal.md`](./ui-design/13-build-modal.md)) is now wired to a real `BuildUnit`
command, in five commits. The resource detail modal now opens together with the build overlay (an
open/ownership bit lifted into `uiStore`); the per-leader worker/transport/building marker scans —
long documented in this codebase as git-lfs placeholders that "won't decode," which turned out to
be false — are offline-processed (`scripts/buildArtCrop.mjs`) into real front-face-only,
background-keyed icons; the staging modal's cost strip splits into **Requested**/**Available** and
the blue resource is called **Minerals** everywhere the player sees it
(`src/hud/common/resourceLabels.ts`), backed by a new client-local `buildStagingStore`; and
dragging a staged unit across the parking-modal/map portal boundary now submits a real `BuildUnit`,
its payment composed from workers staged onto resource cards while the overlay is open. A live
end-to-end run against a real server (not just mock fixtures/screenshots) surfaced two real defects
invisible to every unit test and screenshot: a `flow.stack` head/tail inversion (fixed in the
sibling `sc-console/core`, commit `512b40c` — a cross-repo dependency of this iteration, not a
change in this repo) and an id-space split between `projectCatalog`'s build-track units and
`buildableUnits`/`Catalog.units` that made item 5 dead through its only user-facing path while
every unit test passed (fixed by making the wire id canonical everywhere but the point of model
lookup). See the plan in
[`../agents/tasks/iteration4/README.md`](../agents/tasks/iteration4/README.md), the as-built detail
woven through this file plus [`ui-design/13-build-modal.md`](./ui-design/13-build-modal.md), and
[`ui-design/08-deviations.md`](./ui-design/08-deviations.md) for the two deliberate deviations and
the id-space/`flow.stack` postmortems.

**Iteration 5** caught both consoles up to engine **M10 (research/special orders) + M11
(event-card effects)**, absorbed a late-landing engine change, fixed five defects found in live
play, and added two new map/HUD features. Because this repo's console panel consumes
`sc-console/core` directly, most of the wire-contract work landed in the sibling `ui-console`
repo and reached here for free; this repo's own iteration-5 work is the console panel's React
surface (a fifth editor, `ResolutionEditor.tsx`; two new Overview screens, `research`/
`eventcards`) plus five independent streams: **B1–B5** (07-live-defects.md) — a 4-/3-area planet
`areaIndex`→wedge transposition fix (`src/scene/map/areas.ts`), the console's DoMenu now
refreshing itself on incoming events and after its own sends, a Retreat destination-planet fix
(`ui-console`-side), an honest "reveal one of your face-down orders" warning that engine `bf6039b`
then made moot (see below), and a parking-modal CSS collision fix; **right-drag camera azimuth
rotation** (`src/scene/lib/orbit.ts`, `usePanZoom.ts`, doc 08) with a double-right-click reset;
and the **Build overlay step-flow rework** (doc 09) — the overlay's page is now derived from
`BuildFrame.step` (no local counter), a Next-step button, `legal`-sourced Buildings/Modules tiles,
a new Base page, the module/base front-face crop table, and an aligned `isSubmitRelease`
predicate (a deliberate, strictly-safer behaviour change to two already-shipped paths). A
**late-landing engine change**, `bf6039b` (`Command.RevealOrder(player, planet)` replacing
`(player, order)`), resolved B2's limitation outright: the console can now express "reveal the
order on this planet" directly, so the honest-warning workaround above was retired
(`f3d82ce`) rather than kept as a permanent known limitation. A real two-seat game was then driven
live over HTTP from Setup to `GAME_OVER`, exercising `PassResearchStep`, `PlayEventCard` with a
`GainUnitsChoice` resolution, and the planet-scoped `RevealOrder` for real — see
`../agents/tasks/iteration5/live-verification.md`. Full plan:
[`../agents/tasks/iteration5/README.md`](../agents/tasks/iteration5/README.md); as-built detail is
woven through this file, [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) (the
console panel), and [`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md).

**Interim work landed on `main`, not folded into a numbered iteration** — some of it alongside
Iteration 5 (the `feat/iteration5` branch had already forked before this file's own Iteration-5 docs
pass, commit `b706bb3`, so several of its own later commits are exactly as undocumented as the ones
that landed after `b706bb3` merged): the **`/join` connection handoff** (`src/join/`, new — see the
folder map below and [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) §11.14) lets
a player land in a game already connected, holding their seat, via a URL fragment the manager sends
them to; alongside it, `src/console/connectionConfig.ts`'s long-standing `TODO(phase-prod)` was
resolved — **cross-origin is now the primary transport, not same-origin-via-proxy** (the server now
implements CORS; deploy commit `134e945` dropped the reverse proxy, `2a973c3` updated the client's
own comments/messaging to match), correcting
[`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) §11.3's Iteration-5-era claim
that the proxy was permanent architecture. Five defects found by actually using the Build overlay
against a live server (branch `fix/build-payment-parking`) are already folded into
[`ui-design/13-build-modal.md`](./ui-design/13-build-modal.md) §13.1/§13.8/§13.8.1 and
[`ui-design/08-deviations.md`](./ui-design/08-deviations.md) by the same commits that made them
(per-player `buildingLevels` now gates which units a track offers; the staging-drag gate was
reversed to "always allow, but show it's illegal"; an illegal parking→map drop now actually toasts
instead of failing silently; `BuildWorkers`/`BuildTransport` are real staging gestures too);
four smaller defects from the same branch — an overpaid `BuildUnit` that used to bounce server-side,
a staged-worker badge covering a resource card's own printed value, a faded-but-still-hit-tested
build/parking panel swallowing a placement release meant for the map underneath it, and a dragged
unit rendering its race's DEFAULT model instead of its own — were not written up at the time and are
added now, same two files, §13.8.2/§13.5. Then, on the `feat/iteration5` branch itself, after
`b706bb3`: three more live-testing defects (a legal-command cache that didn't know which SEAT it was
cached for — the root cause behind several reports that looked unrelated; a faded-but-still-
clickable panel swallowing a placement release; a missing post-reveal "execute or take an event
card" chooser, which turned out to need no fix of its own once the cache above was fixed) plus two
render-timing fixes (the reveal-flip animation playing on execute instead of reveal; a stale-HTTP-
response race that could vanish a just-placed planet) and a labels fix (`view` never reached three
of this repo's own `LabelCtx` construction sites, so a unit's area suffix — fixed upstream in
`sc-console/core` — stayed silently inert here) — see
[`ui-design/12-live-map.md`](./ui-design/12-live-map.md) §12.11 for the full account of all five.
Once merged to `main`: the console's persisted event feed was re-keyed on the **game**, not the base
URL (one server serves many games over its life; the old key rehydrated a previous game's tail and
then wedged the new game's feed shut) —
[`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) §11.15 — and a regression in the
reveal-flip-timing fix above was found and fixed (a stale per-planet reveal signal that never
retired, so a NEW order placed on a planet that had *ever* had any order revealed rendered instantly
revealed, wearing the previous order's type) —
[`ui-design/12-live-map.md`](./ui-design/12-live-map.md) §12.11.5. A tenth Overview screen
(`legalcmd`) and a new Bugreport tab landed too, and — unlike everything else in this paragraph —
documented themselves in the same commits:
[`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) §11.13 has the full account.
Measured on `main` at commit `5b4b1af`: **2130 tests / 117 files** — see the `npm test` note and
[`ui-design/09-testing.md`](./ui-design/09-testing.md) for the bridging detail.

**Seat joining** (`ConnectBar.tsx`'s seat-token box, PR #11, since merged to `main` on top of the
baseline
above) now accepts the sibling `manager`'s full join link, not just a bare bearer token — enabling
"prepare a second seat in the manager without joining it, then add it in the already-open browser
window by pasting its key." The second-seat machinery itself was already correct:
`sessionActions.ts`'s `addSeat` (§11.4) skips `resetView`/`refreshViewFresh` for a non-first seat
but still calls `syncSeatMeta`, and both `SeatOutcome` failure paths already push a notice
`ConnectBar` renders — none of that changed. The actual defect: the box's input field only ever
accepted a bare token, while the manager's `buildPlayUrl` — the only artifact it can hand a player,
including its new owner-only "reveal join link" — only ever produces a full `/join#b=…&t=…&p=…` URL;
pasting it sent the whole URL as the credential, the server 401'd, and the user saw a misleading
"auth error: token rejected" with no seat added. New `src/console/seatInputParse.ts` classifies a
paste as token / link / invalidLink / empty, reusing the `/join` handoff's own
`src/join/joinHandoff.ts`'s `parseJoinFragment` (§11.14 above) rather than adding a second parser;
`connectSubmit.ts`'s new `planSeatLinkSubmit` decides whether the link's decoded `baseUrl` needs a
`connect()` first, comparing both sides with trailing-slash normalization (without it, a typed
`http://host` vs. a link's decoded `http://host/` would reconnect and silently wipe seat 1 on
exactly the same-game-second-seat case this exists for). `ConnectBar.tsx` wires both and clears the
input after every attempt. Verified live against a real Java server + Vite dev server + headless
Chromium, including reproducing the original failure with the fix reverted; NOT verified live: the
manager's own reveal UI, or the cross-server reconnect path (unit-tested only). The sibling
`manager` repo has since merged the other half of this flow: the Join
button now opens the client in a new tab (PR #7) and a seat picker plus an owner-only "reveal join
link" for an unclaimed seat were added (PR #9, the recreated successor of the closed PR #8 — see
the merge guide's stacked-PR warning) — the seat stays unclaimed when
revealed, which is what makes it "prepared, not joined" (picking up an already-picked seat via
"Take seat" is open to any player, not owner-gated; only the reveal itself is owner-only). The
manager also emits a copyable `sc-console --base … --token …` command for the terminal client. Test
count: 117 files/2130 tests → **118 files/2151 tests**, unchanged by merging the docs-only backfill
above (re-measured on the merged branch). See
[`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) §11.16 for the full as-built
detail.

**Issue [sc-boardgame/ui-browser#9](https://github.com/sc-boardgame/ui-browser/issues/9)** — user
report: "the special build order does not allow to build something with one less resources" and
"resource depletion is not yet implemented / doesn't work on console or ui side." Both halves were
real, and both root causes were in the sibling `rulesEngine`, not this repo: `LegalCommandGenerator`
hardcoded `useSpecialDiscount=false` on all five construction commands and priced only at full
`canonicalPayment`, so rule `SPO-BG-060`'s one-resource discount — correctly implemented in
`BuildDecider` all along — was structurally unreachable by any client (rulesEngine PR #5); and
`canonicalPayment` never offered a force-mining payment, so no player could ever force-mine through
any "submit the offered candidate" path (rulesEngine PR #6). Sibling `ui-console`'s isomorphic core
gained matching client-visible support in PR #3: `optionLine`/`tallyLine` stop clamping the
overdraft away and now label the consequence (partial deplete / FULL DEPLETE / ILLEGAL), plus new
additive exports `classifyPayment`/`PaymentOutcome`/`PaymentOption.depletion`. **As of this writing
all three sibling-repo PRs have since merged** (rulesEngine #5 and #6 to `main`, ui-console #3 to
`main`), which is what unblocked this repo's own fixes below — without them the client work here is
inert, since `sc-console/core` is rebuilt from the sibling checkout by this repo's `prebuild`.

This repo's own fix landed in two stacked PRs. **PR #10** (`fix/issue9-special-build-discount`):
`src/live/buildPayment.ts` gained `selectConstructionPayment`, which every construction submit path
in `liveGestures.ts` now routes through — prefer the non-discounted candidate at full staged price,
fall to the discounted one only when staged is exactly one resource (mineral, then gas) short,
because `BuildDecider.paysCost` accepts a full payment under `useSpecialDiscount:true` but
`BuildApplier` burns the order's one-time discount from the raw request flag regardless of whether
it was needed — submitting the discounted variant at full price would silently waste it. Two bugs
turned up while verifying the empty-payment case (a 1-mineral item made FREE — issue #9's own
scenario): `selectConstructionPayment` only tried the discount with exactly two candidates, missing
a lone discounted candidate; and all six release handlers in `src/hud/build/placementDrag.ts`
independently recomputed the payment against the FULL printed cost to decide what to `consume()`,
which — once a smaller discounted payment existed — diverged, reported `insufficient`, skipped
`consume()`, and left an already-spent worker permanently marked as staged. Fixed by threading the
real `spent` map through `SubmitOutcome.ok.spent`. Also added: a `costHintLine` discount hint in the
console's `PaymentEditor` (`paymentEditorHint.ts`, new) and matching wording in `contextBanner.ts`'s
`BuildFrame` case, plus a `buildSpecialOrderInfo` note in the Build overlay
(`buildStepFlow.ts`/`liveReact.ts`/`BuildingModal.tsx`) — all additive, byte-identical for a
non-special order. Took the suite from 118 files/2151 tests to 119 files/2204 tests (as merged to
`main`; 117/2130 → 118/2183 measured on the branch, which forked before PR #11). **PR #13**
(`feat/issue9-depletion-visibility`, stacked on PR #10): the raw `ResourceDepletionState` is now
projected (`engine/types.ts`, `projectView.ts`) instead of collapsing to a boolean —
`ResourceModal` shows a persistent per-card depletion badge plus a force-mine consequence line in
staging mode (bridging the core's new `classifyPayment` via `live/paymentClassification.ts`, new),
and `ResourceSummaryPanel` shows a per-type worst-state badge. `state/buildStaging.ts`'s header
comment claiming no client-side capacity field existed was corrected (`projectView.ts` has mapped
`value: def.capacity` all along) — no clamping was added, deliberately, per this repo's
never-enforce-legality-client-side policy. Took the suite to **120 files/2241 tests** (2220 on the
branch before merging `main`). See
[`ui-design/06-data-contracts.md`](./ui-design/06-data-contracts.md),
[`ui-design/08-deviations.md`](./ui-design/08-deviations.md),
[`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md), and
[`ui-design/12-live-map.md`](./ui-design/12-live-map.md) for the full as-built detail.

**Iteration 6** — "doing it on the map, not in the console" — landed on the 120-files/2241-tests
baseline above. 24 milestones (M1–M23 plus four upstream/mirror items, U0–U3) across three parts,
all retiring places the player still had to fall back on the console panel.

**Part one** (Streams A–C) fixed the shipped-but-unusable Mobilize drag rather than building a new
one — the load-bearing discovery was that `matchUnitDrop`→`submitUnitDrop`→`AreaMarkers.onDrop` had
submitted real commands since hookup Phase 3; it just wasn't usable enough to reach for over the
console. Per-unit drag identity (`DragState`/`DragPayload` gained `memberIndex`; dropping one marine
out of a 3-marine stack now submits one `MoveUnit`, no chooser, the other two stay rendered mid-drag)
retired the loudest defect; an honest illegal-drop toast replaced a silent snap-back
(`useDragToken`'s pointer-up); legal destinations highlight on pickup; Retreat became a map gesture
via a new in-HUD `RetreatPicker` (`live/hud/RetreatPicker.tsx` + `retreatPickerStore.ts`) over
`sc-console/core`'s pure `retreatUnitChoices`/`withRetreatUnits` — **not** a console redirect, the
maintainer directive ("the console should not be required anymore in a finished game") that also
shaped part two; and `UseRecall`/`LiftBase` followed. All four movers share one extension point,
`liveGestures.ts`'s `UNIT_DROP_MATCHERS` — an ordered, disjoint-by-`@type` list of pure matchers a
new mover appends to, consulted by both the drop resolver and the hover-time highlight so the two
can never disagree (see [`../ui-element-hookup-guide.md`](../ui-element-hookup-guide.md) §5.2).

**Part two** (Streams D–G) closed the HUD gaps around it: the build/resource modals now auto-open on
a Build order and stop overlapping the bottom bar (a new `--hud-safe-bottom` token); a bottom-centre
**Commands** area (`live/commandsArea.ts` + `live/hud/CommandsArea.tsx`) surfaces the small,
hand-classified set of commands with no board target at all (pass/draw/decline), auto-expanding a
prompted one and vanishing entirely when nothing is legal; a reusable `ConfirmModal`
(`state/confirmStore.ts` + `hud/common/ConfirmModal.tsx` — the store-in-`state/`, component-in-
`hud/` split that lets `live/**` open it without importing `hud/**` at all, now the guide's own
reference pattern for that boundary problem); and entity-click destroy — clicking a unit/base/
transport opens the SAME chooser popover planets and order stacks already use, with a Destroy row,
no separate targeting mode, nothing offered mid-battle.

**Part three** (Streams H–J) turned the Build overlay into one purchase overlay for everything: its
page cursor widened from `BuildPage` to `OverlayPage` (the three Build pages, plus a new Technology
page and Industrial Strategy's payment page); `PurchaseTechnology` now runs through the exact same
tiles→Staging→worker-payment→drag-out-to-submit flow a unit purchase does, backed by a hand-verified
36/36 technology art manifest (11 protoss/12 terran/13 zerg); Industrial Strategy's flat conquest-
point payment and the card-funded *discounted* technology purchase both landed; the Parking Space
was renamed **Staging** (a pure, isolated rename commit, zero behaviour change); the three HUD panels
were re-tiled (Resources narrower, Staging shorter/left, the renamed **Inventory** panel wider); and
that right-hand modal was rebuilt as a browsable 3-page **Inventory** (Units / Buildings & Modules /
Technology) with a shared `<inPlay>/<total>` + cost readout on every tile
(`hud/build/inPlayCount.ts`/`InventoryReadout.tsx`), plus a free-browsing page navigator
(`hud/build/inventoryNav.ts`) that closed a gap all three page milestones (M20/M22/M23) had
individually deferred — retiring M23's own interim single-toggle browse mechanism outright rather
than leaving it beside the real one.

**Upstream/mirror** (doc 13): **U0** fixed a latent `UnitId.owner` correctness regression
(`projectView.ts`'s dual-shape `unitOwner()` read + a `ui-console` PR, #4, not yet merged) that M21's
`<inPlay>` counts depend on; **U2** added six previously wire-dropped projection fields
(per-type `componentCount`s, `moduleSpaceLimit`, real `moduleCounts`, technology-unlocked units) that
M20/M21/M22 then became the first real consumers of; **U1** raised a `rulesEngine` PR to un-redact
`Player.technologyDeck` for M23 — **merged** (`rulesEngine#13`), but `server/.engine-ref` has not
re-pinned past it as of this writing, so the live wire still redacts `technologyDeck` to `[]`; M23
built Inventory page 3 fully against the un-redacted shape and degrades honestly (a plain notice, no
guessed roster) for as long as that remains true.

Measured at the end of Iteration 6 proper: **144 files / 2897 tests, all passing**; `npm run build`
exit 0; `npm run lint` silent. See [`ui-design/12-live-map.md`](./ui-design/12-live-map.md)
§12.4.7–§12.4.11, [`ui-design/13-build-modal.md`](./ui-design/13-build-modal.md) §13.13 onward, and
[`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md) for the full as-built
detail and remaining deferrals; the plan is
[`../agents/tasks/iteration6/README.md`](../agents/tasks/iteration6/README.md).

**Post-Iteration-6 fixes from live play** ([`ui-design/13-build-modal.md`](./ui-design/13-build-modal.md)
§13.28) — six reported defects, all rendering/pricing, none touching a command, a legality rule or a
wire shape. Four are the **Staging** canvas: a drop never landed where it was released, because the
normalized screen position was mapped onto world coordinates LINEARLY against two world extents
(`STAGING_WORLD_WIDTH`/`_DEPTH`, now deleted) that bore no relation to what the tilted perspective
camera framed — new `src/hud/build/stagingLayout.ts` replaces both with `stagingGroundPoint`, the
exact inverse of the projection (camera ray through the release point's NDC, intersected with y = 0),
so the same module owns the camera and the mapping and the two can't disagree; the camera itself
goes from ~35° to **75°** above the ground at the same distance (near-isotropic ground, unchanged
horizontal framing); and every parked piece gets a per-family size multiplier (`STAGING_MODEL_SCALE`
— 2.5× units/workers/transports, 2.8× modules/bases, 3.2× buildings, 3.0× technology cards), applied
as a wrapping `<group scale>` so `ModelView` and `ModelTile` are untouched; and a staged technology
rendered upside down and half-cropped, because it went through `PackedMarker` on `square.obj`, whose
authored UV maps each face to one HALF of a packed front/back marker scan — correct for the three
marker families, wrong for a full-bleed card image, which now gets its own flat `CardMarker` quad at
the printed 1354×2089 aspect (§13.28.8); and a name-resolved technology showed the WRONG FACTION's
card (a Queen of Blades player got the Overmind's), because `Catalog.technologyCardIds` keeps the
lowest id per name across the whole catalog and each faction's pool is a contiguous id block — new
pure `ownTechnologyCardId` resolves within the viewer's own faction pool first, falling back to that
global bridge only when it can't answer (§13.28.9; harmless until §13.28.5 made art per-faction). The other two finish the
technology-card work: **art is now resolved per FACTION and per printed COPY** —
`terran/arcturusmengsk` has gained the `cards/technology/` directory whose absence justified the
old one-leader-per-race source rule, and the six leaders' files genuinely differ, so
`technologyArtManifest.ts` is leader-keyed with an ordered `sourceFiles` list per design and
`projectCatalog.ts` assigns them per `CardId` (`assignTechnologyArtVariants`, matching each copy's
own printed major values against the filename's `<attack>-<health>` suffix, then filling in order),
which is what stops two same-named copies at different printed values sharing one face; public
technology assets go 31 MB → 128 MB and the manifest test now asserts exhaustiveness in both
directions. Alongside: a technology staged from the Inventory priced at `{0, 0}` because
`buildCost.technologyCost` only knew the OFFERED-command map (empty with no Research order open) —
it now falls back to that copy's own `CardId`-keyed catalog cost, threaded along the drag as a
pricing key only; the Inventory's Technology page collapses to ONE `technologyDeck`-sourced grid
(the "In Deck"/"Available" split, the `owned` flag and `technologyRosterDraggability` all deleted);
and `<Card>` gains an `enlargeAnchor` prop so a hovered technology enlarges into the free band left
of and below Staging (`buildLayout.mapDropBandPx`) instead of over the Inventory panel it was hovered
in — a popup a parked technology in Staging now gets too (§13.28.10), which needed the overlay
EXTRACTED out of `<Card>` (`hud/common/CardEnlargedOverlay.tsx`) rather than duplicated, since a
parked card is an R3F mesh with no card DOM to hover; `StagingModal` drives it from the `onHoverItem`
callback the cost chip already used, gated on `placementStore.drag` so it vanishes the instant a drag
starts — the mesh unmounts mid-gesture and may never emit the pointer-out that would otherwise clear
the hover. One incidental, non-reported fix was required to build at all: the sibling `sc-console/core` had
merged its `UnitId.owner` mirror and schemaVersion 35 (`UnitDef.assist`, non-nullable
`supportValue`) while this repo's own test fixtures still described the older shape — 22 type errors
on a clean checkout, fixed mechanically, with `projectView.test.ts`'s two dual-shape transition
blocks flipped so the fixture is the NEW shape and the helper reshapes back to the OLD one. Measured
after: **151 files / 3071 tests, all passing**; `npm run build` exit 0; `npm run lint` silent.

**Iteration 7 is not summarized in this file's own running paragraph history below** — a gap in this
file, not a claim that nothing happened. The work is real, merged (PR #37), and documented at
[`ui-design/14-setup-phase.md`](./ui-design/14-setup-phase.md) and
[`../agents/tasks/iteration7/acceptance-report.md`](../agents/tasks/iteration7/acceptance-report.md)
(**170 files / 3433 tests** at its close). In one line: it moved four of the Setup-phase steps
off the console and onto the board/HUD directly — a faction picker, a step-driven staging area shared
by three features (planet/base placement, the z-axis route, starting forces), candidate-driven
placement ghosts, and a compose-locally/submit-once starting-forces flow — plus a live-play rework
after the repo owner played the merged build (a shared `hud/common/staging/StagingTile.tsx`
real-3D-asset tile replacing text/`<img>` placeholders, a wheel-rotate gesture that cycles a dragged
planet among the server's own offered candidates, and two rendering-defect fixes).

**The picker** (`src/hud/setup/`, [`ui-design/14-setup-phase.md`](./ui-design/14-setup-phase.md)
§14.2) is that faction picker as it stands now: one full-screen surface with a fixed, race-grouped
faction roster beside a detail pane (portrait, leader, blurb, faction ability, and the faction's
starting forces or — under Brood War — a preview of its three Stage I Leadership cards), an explicit
*Play as <Leader>* commit, and the Leadership-card choice itself: the viewer's own cards for the
stage being chosen, a seat roster with opponents' committed cards face-down, and a *Commit* that
submits the legal `ChooseLeadershipCard` verbatim. It serves all three of those choices — Stage I
once every faction is picked (`SET-BW-075`) and Stage II/III during a Regrouping phase rounds later,
at that phase's `CHOOSE_LEADERSHIP_CARDS` step (`REGR-BW-107`) — and **which stage is open is the
engine's own roster field**, read off whichever frame carries it, never the frame kind or the step. Leadership cards are the **real scans** from the sibling `assets` repo
(`main/<race>/<leader>/cards/lead/`, mapped card-by-card in
`src/live/projection/leadershipCardArtManifest.ts`, registered in `Catalog.cards` under their own id
namespace and rendered through the shared `<Card>`), never a drawn stand-in. Two limitations are
recorded in [§10](./ui-design/10-known-limitations.md): *Storage Facilities* needs a resolution the
board cannot compose (console only), and *Emperor Arcturus I*'s optional powers are declined when
committed from the board.

**Iteration 8, part one** landed on top of Iteration 7's 170-files/3433-tests baseline: a
full-screen **combat viewport** prototype (`src/hud/combat/**`, all new) — a modal with its own
`<Canvas>` and fixed angled camera, real 3D unit models on a deterministic slot table
(`combatSceneLayout.ts`, one module owning both the camera constants and a closed-form inverse
projection, on the exact pattern `hud/build/stagingLayout.ts` established), placed combat/
reinforcement cards, both players' hands, staging areas, an active-modules strip, staging→skirmish
drag-and-drop with its own controller (joining neither `live/cameraRegistry.ts` nor
`uiStore.dropTargets` — the camera is fixed and the slots are deterministic, so a second canvas
registering with either would only risk redirecting the map's own drops), a `TopBar` debug menu (two
example fixtures), and an x-axis pan rail for an overlong row. Built exactly like `src/hud/build/**`
once was: client-local, no `BattleFrame` projected, no battle command submitted, nothing enforced
beyond a layout constraint (a drag can only land where a slot exists). An automated live smoke run —
the only automated one this feature ever got — found three real defects: the nearest row's units
clipped at the feet because the camera fit had been solved against a plan doc's assumed band
proportions rather than the shipped CSS's actual, viewport-height-dependent ones; a placed card
rendered as an edge-on sliver
because it silently ignored its own slot's width constant; and the console panel's z-index tier let
the combat modal render on top of it. All three fixed; closed at **198 files / 3881 tests**,
`npm run build`/`lint` clean (`test-audit.md`: 27 of ~29 acceptance lines ASSERTED, one WEAK — the
battlefield's `pointer-events` CSS chain is untested — one MISSING — the staging panel double-
rendered the dragged unit during its own drag).

**Iteration 8, part two ("the flow rework")** landed on top of that: nine maintainer-requested
changes after seeing part one rendered. Nothing is placed at battle-open any more; a phase-gated
**six-turn** flow now drives placement — `ESTABLISH_SKIRMISHES` (the attacker pairs both front
lines, a correction from a five-turn reading of the ask: `BattleDecider.java:729` refuses to let a
player assign a unit he doesn't own, so there is no attacker-arranges-the-defender's-supporters
step), `ASSIGN_SUPPORT` ×2 (attacker then defender), `PLACE_COMBAT_CARDS` ×2, `RESOLVE_SKIRMISHES`
(the attacker clicks each row in any order — no dice, no comparison, no destruction; a click just
flips that row's cards face up and dims it) — each turn closing on a Confirm button gated, never
blocked, by a completeness check ported from the matching `BattleQuery` method with its file+line
cited beside it. One local user drives both sides via a hot seat (`COMBAT_HOTSEAT`, a single boolean
seam for the later real-server flip); `CombatState.viewer` never moves, only which side can act.
Units placed opposite each other now actually face each other (a per-side rotation tuned to the
majority reading of a raw-geometry measurement across 12 `.obj` models' forward axes — two of them,
`wraith` and `sciencevessel`, measured the minority way and so face backwards once placed, a known,
accepted, and explicitly out-of-scope-to-fix-here cost); cards lie flat and spin in-plane via an
outer wrapper group, because `CardMarker`'s own Euler rotation order mirrors a card's face rather
than spinning it 180° in-plane; a click or hover on any face-up card opens a prominent preview
pinned below the staging band, hugging that side's own screen edge; the background is now full-bleed
to the viewport (up to a 3.0 max aspect ratio — fine through 21:9, not guaranteed past it); cards
lift 0.01 world units off the ground to dodge z-fighting; the grey bottom bar is gone, so the hands
and modules strip float directly over the scene; only `AIR_SUPPORT` modules render; and a floating
confirm/status bar (`CombatCommands.tsx`) replaced an attempted reuse of the already-shipped
`live/hud/CommandsArea.tsx`, which turned out to be wrong on four independent counts (gated on live
mode, imports forbidden to `hud/**` by the import-boundary test, explicitly excludes every
`BattleFrame` command by name, and sits in the wrong CSS layer) — a documented sibling was built
instead. Landed at **205 files / 4175 tests** (re-measured for this closing pass — matches the
number already carried in the iteration's own plan README); `npm run build`/`lint` clean. Full
as-built reference: [`ui-design/15-combat-viewport.md`](./ui-design/15-combat-viewport.md); the full
deviation ledger (ten high-value items plus the complete `CORRECTION`-block catalogue) is
[`../agents/tasks/iteration8/08-deviations.md`](../agents/tasks/iteration8/08-deviations.md).

**The rest of Iteration 8 hooked that same viewport to the live game** — in the maintainer's own
words, *"this is now no longer prototype — we have left prototype and are now talking about the
actual hookup with the live game."* A pure projection (`live/projection/projectBattle.ts`) turns a
real `BattleFrame` into the identical `CombatState` shape the prototype already rendered — the
payoff of having built it wire-shaped in the first place. Every arrangement/support/card/resolve
gesture now submits a real command **selected** from the server's own `legal` array (never
constructed client-side — the tests prove it with `toBe` referential identity, not `toEqual`); a
spinning marker on the map opens and reopens the viewport for whichever battle is actually current;
a destroyed unit renders as a wreck instead of vanishing (via a synthesized-but-honest tombstone —
every field a live unit's own id already determines, nothing fabricated); and two small read-only
modules reconstruct a resolved skirmish's cards and a hidden-but-placed card's presence from the
event stream, because neither fact can ever appear on a `PlayerView` — the engine's own appliers for
both events are literally `return state;`. The nine-step battle flow's "whose turn is it" question
(`state/combatModel.ts`'s `actingBattleSide`) was itself found wrong at three of nine steps by a
maintainer report ("switches sometimes when it's not supposed to and sometimes it doesn't switch
when it's supposed to") and re-derived against `rulesEngine` HEAD step-for-step; a `Decider
.runAutoTransitions` fixed-point fold that cascades steps 7→8→9→conclude inside one command response
used to close the viewport on the player's own resolve click, showing nothing of how the battle
ended — fixed by a "terminal latch" that keeps the last real position on screen until a fresh frame
arrives. Full as-built account, including the two-side-vocabulary model, the live/mock dual-mode
architecture, and the import boundary that keeps `live/**`/`hud/**`/`scene/**` from tangling:
[`ui-design/15-combat-viewport.md`](./ui-design/15-combat-viewport.md).

**One automated live smoke run happened for the original prototype, early, against part one only**,
before the maintainer asked for smoke runs on it to stop. It found and fixed three real defects: the nearest
skirmish row's unit models clipping at the feet, a placed card rendering as an edge-on sliver because
it silently ignored its own slot's width constant, and the console panel's z-index tier letting the
combat modal render on top of it. All three fixed; **none of the three fixes was ever re-confirmed
against a fresh screenshot.**

**Automated smoke runs stopped there, at the maintainer's request — but that did not mean the flow
rework shipped unseen.** The maintainer looked at the running app directly and reported: "The card
slots for friendly combat cards are still vertical!" Item 3 (facing/`cardSpin`) had rotated the
*filled* card but left `EmptyCardOutline` — and the drop-hit-test footprint — portrait; the defect
read as friendly-side-only because a viewer's empty slot renders that unrotated outline while an
opponent's empty slot renders an already-rotated card **back** (the honesty rule). Fixed in `fce4189`:
both the outline and the filled card now build from one shared local rectangle and an identical
rotation wrapper, with a cross-check test proving they can't drift apart again; a related
battlefield-extent undercount (0.163 world units, found while fixing) and three test-audit gaps — most
notably `COMBAT_UNIT_FACING` having been asserted **against itself** — were closed in the same pass.
Test count after: **205 files / 4184 tests**. Full account of the prototype as it stood at that
point: [`../agents/tasks/iteration8/08-deviations.md`](../agents/tasks/iteration8/08-deviations.md)
§1.10 (superseded as a description of the current system by
[`ui-design/15-combat-viewport.md`](./ui-design/15-combat-viewport.md), which covers the live
hookup that followed).

**Unlike the original prototype, the live hookup was not verified by tests alone** — the nine-step
turn-taking correction, the terminal latch, and a step-9 retreat that used to be unreachable from
inside the viewport at all each trace directly to the maintainer looking at the running app and
reporting a specific, named defect the fully-green test suite had not caught (see
[`ui-design/15-combat-viewport.md`](./ui-design/15-combat-viewport.md) for the current system). This
is at least the third iteration in this repo where a live check caught something the fully-green
test suite could not — Iteration 4's live end-to-end run against a real server (above: a
`flow.stack` inversion and an id-space split, both invisible to every unit test) and Iteration 7's
live-play rework after the repo owner played the merged build (above: two rendering-defect fixes)
are two earlier instances, and Iteration 8's own live hookup repeats the pattern enough times that
it is worth treating as the rule for a feature this size, not the exception. The specific mechanism
worth generalizing from the card-outline defect above: a test that pins one property of a pair (the
outline and the filled card share a *width*) while leaving the property that actually broke (they
share an *orientation*) unasserted stays green right through exactly this kind of defect. Specific
numeric geometry constants for the on-map battle marker and the in-viewport camera/slot table were
still being retuned against live screenshots as of this writing — read those directly from source.

**Engine catch-up: rulesEngine `7794f23..70a79f8`** (landed on the iteration-8 baseline, alongside
it rather than inside it). Eight engine commits; six are data/docs only (Brood War transcription
sources, a Protoss Gateway level-2 cost fix, two Event-card `legalCommands` gap-fixes with no wire
shape change). **Two change the contract**, and both halves of the catch-up — the isomorphic
`sc-console/core` in the sibling `ui-console`, and this repo's own consumers — landed together on
matching `feat/engine-catchup-accelerated-progress` branches.

`cf028d6` **split Accelerated Progress into a two-command reveal-then-resolve flow.** Its printed
text is *"draw the top card of the Event deck and immediately execute it"*, and that draw used to
resolve atomically inside the `PlayEventCard` that triggered it. It no longer can: unlike every
other recursive Event-card design — Informant reaches into an opponent's *public* `InPlayArea`
card, The End Draws Near into one of the player's *own held* cards — this one's target is
`GameState.eventDeck`'s top card, whose identity nobody, `legalCommands` included, can know before
the draw genuinely happens. Bundling it would force the generator to either leak the deck's hidden
order into an offered command or guess. So the draw now stops at
`Event.EventCardDrawnForImmediateExecution(player, card)`, parking the card at a new
`EventCardLocation.DrawnForImmediateExecution(player)`, and a new
`Command.ResolveDrawnEventCard(player, card, resolutions)` is the only legal way to finish it —
with three new rejections (`RecursiveEventCardResolutionMustBeResolvedFirst`,
`NoRecursiveEventCardResolutionPending`, `EventDeckExhausted`) enforcing that precedence. Both the
new event and the new location carry `EventCardsRevealedToOwner`'s **asymmetric** redaction: the
drawer sees the identity, every other viewer gets an empty `Optional` and a stripped view entry.

The load-bearing client-side finding was that `ResolveDrawnEventCard` declares the *same*
`editable: ['eventCardResolution']` aspect as `PlayEventCard`, so it opens the very same resolution
editor — but five separate places read `PlayEventCard.cards` **directly** to drive that editor
(`candidateResolutionsFor`, `collapseIsAnEditor`, `collapsedLabel`, `withResolution`,
`runResolutionEditor` in `ui-console`; `buildResolutionSteps`/`applyResolutionStep` and
`ResolutionEditor.tsx` here). Rather than special-case a second shape five times and miss the
sixth, they now all read one new pure core helper, `resolvedCardsOf`. `candidateResolutionsFor`
also gained a `type` argument, because after this change the same Event card can legitimately be
offered under **both** `@type`s at once (played from hand, or finishing a draw) and those are
different offers that must not merge — a silent-wrong-candidates bug, not a crash, so it is pinned
by its own test on both sides. The per-card collapse guard (`needsResolutionEditor` — the fix for
the live *"opened a resolution editor for a card that needs none"* defect) had to be extended to
the new command too, and is regression-tested against it explicitly in
`ui-console/src/core/commands/eventCardCollapse.test.ts`.

`548e852` bumped **`CATALOG_SCHEMA_VERSION` 35 → 36**, adding `UnitDef.abilities` — a unit's own
printed, unconditional traits, as opposed to the ones a Combat card or module grants it for one
skirmish. Non-empty for exactly one base-game unit (Terran's Science Vessel, whose `KEY-BG-040`
Detector is printed on the Faction Sheet rather than granted by any card). Nothing in this repo
consumes it; the cost here was purely the wire-mirror catch-up its **required** field forced on
five unit fixtures — the same class of break the post-Iteration-6 pass hit at schemaVersion 35.

This repo's own surface split across two commits, and the split is itself the point. `c91b814`
took the two changes that **broke the build** the moment a rebuilt `sc-console/dist` exposed them:
`commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` gains `ResolveDrawnEventCard` (its own drift alarm
demands every `ALL_COMMAND_TYPES` entry be classified or explicitly excluded), and the five unit
fixtures gain `abilities`. `9671b80` then took the part **no alarm caught, because nothing in it
fails to compile**: `ConfirmSend.tsx`'s aspect-keyed `editorFor` switch was already routing
`ResolveDrawnEventCard` into `ResolutionEditor`, i.e. into code that read `PlayEventCard.cards`
directly and would have found `undefined` on a command carrying a single `card`. Also there:
`projectView.ts`'s event-cards-in-play filter is an **allowlist**, so the new location was already
excluded — the comment now records that as deliberate (mid-resolution, not in play) rather than
leaving a future reader to guess. Closed at **218 files / 5080 tests**, `npm run build` exit 0,
`npm run lint` silent; `ui-console` went 818 → 830 passing.

The generalizable lesson, and the reason the two commits are worth telling apart: **a stale
sibling `dist` silences every cross-repo alarm this repo has**, so rebuilding it is itself a form
of audit — and once the alarms did fire, they caught exactly the two mechanical breaks and none of
the routing gap, because a wrongly-shaped read of an optional field is a wrong-data bug, not a
type error. One caveat at the time of writing: `ui-console`'s cross-repo drift alarm
reads the **sibling checkout's working tree**, and `../rulesEngine` was still 8 commits behind
`origin/main`, so its three roster tests fail until `git -C ../rulesEngine pull --ff-only` runs.
The rosters themselves were verified out-of-band against the `70a79f8` manifest — all four checks,
including per-command field order — so that failure is a stale checkout, not real drift.

**Iterations 9 and 10 have no paragraph in this file.** The gap exists; nothing more is claimed
about it here.

**Iteration 11** moved `PlayEventCard`/`DeclineEventCards`/`ResolveDrawnEventCard` off the console
and onto the board at Regrouping Step 8, on the maintainer's eight-requirement ask (R1–R8: a
clickable card row, a per-card options area, a show/hide toggle, Decline already reachable, and
"cards that park in the play area already have a mechanic" ruled out of scope). The load-bearing
structural fact, found by reading `sc-console/core` rather than guessing: `needsResolutionEditor`
already divides every resolution-bearing design into exactly the pick/form line R4 asks for, so this
was mostly "select the right existing thing" rather than new machinery — 24 of the 38 printed
designs (44 of 70 physical cards, 63% of the deck) needed nothing but a classifier and a row of
buttons. **M1** added two optional, DISPLAY-ONLY `LocalPlayerState` fields
(`eventCardsInHand`/`pendingEventCardResolution`), redaction-tested against a fixture seeding one
card at every one of the engine's six `EventCardLocation` variants for two seats — the projection
decides what art is on the tray, `legal` decides everything else, and the test pins the one case a
careless filter would get wrong (a viewer's own hidden `DrawnUnread` card must never leak in through
a bare player-id match). R7 ("Decline event cards" in the button area) shipped as a verification
test only: `DeclineEventCards` already reached the Commands bar unaided, and a second Decline
surface would have been this repo's third instance of the exact `UseIndustrialStrategy`
two-Decline-buttons defect. **M2** built the tray shell, and its own build corrected the plan that
seeded it: the plan argued at length that the tray belongs in `src/live/hud/`, beside its store, on
`retreatPickerStore.ts`'s precedent — but the tray has a hard requirement (reuse `<Card>`'s
portal-enlarge mechanism exactly, not a second implementation) that only a `hud/**` component can
satisfy, and `live/** ↛ hud/**` is absolute. Only the *rendering component* moved to
`src/hud/event/`; the store and the pure R5/R6 visibility policy stayed at `src/live/hud/` exactly as
designed — a genuine refinement of the store-beside-component pattern this repo already had, not a
correction of it, and one worth a future reader's attention before reaching for that pattern again.
**M6a** generalized `withResolutionPayment` off a bare `technologyId` onto a resolution locator, in
its own commit, whose whole acceptance criterion was that every pre-existing test for the function
passed unmodified — the repo's own proof-of-faithful-extraction idiom. **M3+M4** shipped the
classifier (`src/live/eventCardPlay.ts`) and the options row, covering the 24-of-38 designs plus
Accelerated Progress's `ResolveDrawnEventCard` round trip; its own regression test guards against
the single most dangerous thing this iteration's reading of `sc-console/core` turned up —
`needsResolution(undefined)` and `needsResolutionEditor(undefined)` fail toward OPPOSITE answers
(`false` vs. `true`), so checking the broader, wrong-polarity predicate first on an unrecognised card
design would have turned it into a one-click submit of whatever the server happened to offer, with
nothing shown about what it actually does. **M5** closed a real, previously-recorded gap — the Build
overlay not auto-opening for a card-funded technology purchase — with a mechanism strictly better
than the one that had been deferred: selecting the card posts a `state/`-bridge pulse
(`uiStore.buildOverlayOpenRequest`) that a mounted-unconditionally `BuildOverlay.tsx` turns into the
same `openOverlay()` its manual button already calls, so the overlay opens only because the player
just asked — it can never fire for a player who was not. `overlayPageForFrame` stays untouched, on
purpose, exactly as the original deferral intended. **M6b** generalized the same nesting one command
over, onto `PurchaseBuildingOrModuleChoice` (Base Construction/Brilliant Engineering), with one real
extension beyond its own written scope: `buildCost.ts` gained a card-funded price override for
parked buildings/modules, so Brilliant Engineering's free variant prices at its real `{0,0}` in the
Staging cart rather than the catalog's non-zero number. **M7**, the largest single item, built the
granted-unit staging area — and answered the plan's own blocking open question, Q2, better than
either of its two corrections anticipated: a granted-unit tile's printed label and its real 3D model
are read *independently* from the published catalog (`CatalogIndex.eventCardDef`), never by parsing
the label back into unit ids, so the two can never disagree and neither is reconstructed from the
other. An id with no shipped model contributes nothing to the tile rather than falling back to the
usual race-representative silhouette, because that fallback would state a unit type the card never
printed — the exact "guessed unit type" Q2 exists to forbid. **A real defect surfaced where M3 and
M7 met, and it is worth recording as a process lesson rather than only a line in a diff**: M3 shipped
first and — correctly, at the time — told five unit-gift designs "use the console for now." M7 later
shipped a staging area that opens itself off the identical `legal` fact the M3 classifier reads.
Each milestone was right alone; merged, selecting one of those five cards showed both surfaces at
once — the staging tiles open on the map, and the options row in the same breath saying the card
isn't playable from the board. No test caught it, because none failed; an agent building on top of
both milestones caught it by reporting what selecting the card actually showed. The fix adds a
fourth classifier row for the two `GainUnits*` effect kinds, and deliberately renders it as a hint
line rather than a button — a button that "opens" a surface that already opened itself would have
been the same two-surfaces defect from the other direction. **M8, both of its items, was cut as
designed**: `addOneToHand` (needs deciding a flag before a drag and carrying it on a shared drag
shape, for two designs) and the multi-area `DepleteAreas` board composer (the server's own candidate
list for a multi-area choice is a deliberately non-exhaustive sample of the answer space, so
presenting it as "your options" would be a lie by omission). Both existing
`10-known-limitations.md` rows were re-dated, not deleted, and not left implying coverage.

**Measured green bar, re-measured rather than quoted from the plan's own stale baseline**: `npm run
build` exit 0, `npm run lint` silent, `npm test` → **229 test files / 5470 tests, all passing**.
Baseline at the iteration's start, likewise re-measured rather than trusted from the plan's own
`main`-tip citation: **219 files / 5187 tests**.

**No live smoke run was performed this iteration — the maintainer explicitly asked for none, and
the plan's own §7 live-verification script was not run.** This matters enough to say plainly rather
than let a fully-green suite imply it: this repo has a documented history — Iteration 4's real-server
end-to-end run, Iteration 7's live-play rework, Iteration 8's live hookup — of a live check catching
what a fully-green test suite could not. None of that happened here by instruction, not oversight,
and a reader of this file should not infer that it did.

**Of the plan's eight open questions**, Q2 (above) is closed. Q1, Q4, and Q7 were taken at the
plan's own stated defaults — nobody answered them, and each says plainly what happens if nobody
does. **Q5 — raising the `sc-console/core` nested-resolution gap (The End Draws Near/Informant
recursing into a card that itself needs a resolution) as an upstream ask — was NOT raised.** The
plan's own instruction was to raise it on day one regardless of whether it blocks anything, because
it is someone else's review cycle; that did not happen this iteration, and doing so needs the
maintainer's authorization, not a documentation pass's.

**Iteration 12** moved the six bucket-B event-card designs (one button per candidate) and four of
bucket C's five console-only designs off the button area and onto the board, on the maintainer's own
complaint about Stellar Maelstrom: *"I don't want to select the route in the buttonarea, I want to
click the route on the map."* The mechanism generalizes past that one card: a target is a pure
function of the offered resolution's wire `@kind` (13 cases, no card name anywhere in the switch),
gated behind one exported `WIRED_TARGET_KINDS` set so a target kind can never be "classified but
unreachable" on the board. **M0** placed the depletion marker beside a base's area (R-C), independent
of everything else and landed first. **M1** added the whole targeting layer — the classifier's two
new plan shapes, the compose store, the branch-label module — as a pure no-op on screen (every
pre-existing `eventCardPlay` test passed unmodified), correcting three of the plan's own claims in
the same commit: `ResolutionModel` has 13 members, not 12; the compose store cannot be core-free
(it holds a `ResolutionModel` and wire ids — the rule actually enforced there is *no React*, not
*no core*); and setting `trayHidden` alone does not hide a selected card's row, because
`eventCardTrayVisibility` deliberately ignores that bit once a card is selected, so the tray composes
`showRow` from both facts instead. **M2/M3** wired area and route clicks — Stellar Maelstrom, the
reported card, now highlights every offered route and submits the offered command unchanged by
`toBe` identity. **M4** built the multi-area composer (click ≤N areas, Confirm) for Refinery
Sabotage/Materials Shortage, closing exactly the "the candidate list is non-exhaustive, so a button
list would lie" gap iteration 11 left open — a composer never enumerates, it only claims the areas
the player actually clicked. **M4 and M2, individually correct, contradicted each other once
merged** — the identical shape of process lesson iteration 11's M3×M7 recorded: M2's board click
submitted on the first match, which was right for a single-click target and a silent premature
partial-answer bug the moment M4 gave a card a real `compose` session. **M4b** fixed it by joining
the two paths in one click handler. A second merge defect followed the same append-only-section
convention this repo relies on for parallel milestones: M4b and M9 each added their own import line
for `useEventCardComposeStore` in their own headed section of `liveGestures.ts`; the merge produced
no conflict and a duplicate-declaration parse error instead, breaking 51 test files until a one-line
follow-up commit removed the redundant import. Recorded here as a blind spot of that convention, not
a one-off mistake. **M5** built the opponents'-play-area picker (R-A), removing the projection
blocker the matrix itself found while it was being written — an opponent's own `InPlayArea` cards
were not projected anywhere — and unlocking Saboteur, Informant, and The End Draws Near's card-click
half. **M6** split the common play area into its own top-left, display-only surface (R-B), landed
before M5 on purpose since both touch the same projection allowlist. **M7** reused the Mobilize drag
for Surprise Assault by composing `RelocateUnitsChoice.units` wholesale from the dragged group
(`matchRelocateUnitsDrop`, the fourth `UNIT_DROP_MATCHERS` entry — the milestone's own acceptance row
corrected an earlier plan draft that said "four" existing matchers where the codebase had three,
`matchUnitDrop`/`matchRetreatDrop`/`matchRecallDrop`, double-counting the `'base'` drag as a fourth
when `liveGestures.ts` says outright it is a separate `DragKind`, never a matcher-list entry); one
drag names the whole dragged group, so the plan's own sketch of accumulating ≤2 units across
multiple drops was not built. **M8** shipped the branch step for Emergency Rerouting (R-D: button
row for which kind of action, board for the target), and **M9** built gaining a transport onto a
route — its own headed section, not a reuse of Setup's `commitSetupTransportDrop`/
`liveAcceptsSetupTransportDrop`, because Setup composes locally and submits once while a one-route
gain submits on drop; widening the Setup functions to share them would have armed the Setup gesture
outside Setup (hazard H12). **M10 (relocating existing transports, Emergency Rerouting's *move*
branch) shipped**, route→route drag up to `model.max` in the composer, then **M10b added the Confirm affordance**
(`ConfirmTransportRelocateRow` reusing the `LABEL_CONFIRM_COMPOSE` label), completing the *move* half end to end. **M11 (Navigation Error, the z-axis route-end swap) shipped**,
smaller than planned — the pick is an unordered pair of route ends, not an ordered two-step picker,
so no new UI vocabulary was needed; `'routeEnd'` is in `WIRED_TARGET_KINDS` and clicking one end
narrows the highlight to legal pairs, then submits via M4's Confirm affordance. **M12 (auto-opening
the purchase-handoff overlay) shipped** — the button that opened the overlay is gone; selecting the
card now posts a `buildOverlayOpenRequest` pulse off a `legal` presence check, matching the
granted-unit staging area's own auto-open, removing two more buttons and closing the two-surfaces
defect both halves would have created.

**A process lesson worth recording:** This is the **second time in this iteration** a milestone's file-ownership row was too narrow to deliver its own "done when" — **M4** needed **M4b** to join the board click to the composer, and **M10** needed **M10b** for its Confirm affordance. The generalizable rule: ***a milestone's file ownership must cover its entire acceptance criterion, or that criterion is unreachable.*** A split-effect card (Emergency Rerouting) has two branches, each potentially landing in a different file; a composer click and a confirmation gesture may land separately; and each half-gesture looked done until the *other* half shipped. The plan's own "done when" section must trace the entire flow, not just the file being written in that milestone.

**A correction to the plan's own testing instructions, found and fixed in the same pass that found
it.** Every `npx tsc --noEmit` reference in the plan (and, before this pass, in this repo's own
iteration-12 planning docs) is vacuous: the root `tsconfig.json` declares `files: []` and only
project references, so `tsc --noEmit` type-checks nothing at all and reports clean no matter what is
broken. `npx tsc -b` is the real check — but `tsc -b` alone is incremental and, over the course of
this iteration, was found to reuse a stale build cache and report clean against a tree that could
not actually parse. **`npx tsc -b --force` is the gate this iteration's own history says to trust**;
a plain `tsc -b` is not enough on its own.

**Measured green bar**: `npm test` → **258 test files / 5861 tests, all passing**; `npm run lint`
silent; `npx tsc -b --force` clean. Baseline at the iteration's start: **230 files / 5476 tests**.

**A live smoke run did happen this iteration** (maintainer-requested, small scale, real Java server +
Vite). Outcome: **P1 PASS** — zero console errors, zero uncaught exceptions, zero failed requests
(only a pre-existing `THREE.Clock` deprecation warning). Both playthroughs exercised API-driven
sequences and reached `GAME_OVER`, but both ended in round-1 combat before Regrouping — **P3 NOT
REACHED**, so two facts in this iteration's own work remain unverified assumptions rather than
verified by live play: which face of the depletion marker (M0) is red versus yellow — pinned as a
named rotation constant per state, a one-line fix if wrong, never a UV or asset edit — and whether
`ROUTE_PICK_RADIUS` (M3) is comfortable to click at default zoom. Both are recorded in
[`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md) rather than left to a
green test suite to imply they were checked.

**Iteration 13** made the app work on a phone, on the ask *"we don't want to 'change' UI elements
for them to be more user friendly, the goal is only that it generally works, drag and drop works and
everything fits on the screen / is scrollable if it doesn't fit."* One rule governs all fourteen
milestones: **a phone gets the same UI, smaller; when smaller is not enough it scrolls; it is never
a different UI.** There is **no `isMobile` flag, no breakpoint, and no device branch anywhere** —
every mechanism is capability-gated (`env()`, `pointerType`, `@media (hover: …)`, a finger count),
which is also what keeps a hybrid touchscreen laptop correct.

The iteration divides cleanly in two. **Input:** every interaction was already built on Pointer
Events, so nothing needed rewriting — it needed making *survivable*. **M2** is the load-bearing one:
seven of the eight drag systems bound only `pointermove`/`pointerup` on `window`, so a
browser-cancelled gesture left the listeners bound, the drag flagged active, and `uiStore.drag` set
— which makes `usePanZoom` bail on every later press, i.e. **the map stops responding to touch until
reload**. `beginPointerSession` captures the pointer, binds cancel and `lostpointercapture`, and
filters by `pointerId`. Its central correctness claim is a *distinction*: **a cancel is not a miss**
— a cancelled unit drag must not toast "illegal drop", and a cancelled worker drag must not call
`onDrop(null)`, which some callers read as "return the worker to the pool".

**M2 also shipped a regression, reported from real use after the iteration merged: drag-and-drop
out of the Build overlay's staging area did nothing at all.** `lostpointercapture` **bubbles**, and
`beginPointerSession` bound it on `window` whenever capture failed *or was never attempted* — so
every session heard every *other* element in the document losing capture, including the release the
session disposer performs itself. The staging area is precisely where that matters, because it hands
one gesture between two sessions mid-drag: `useStagingItemPress`'s press session captures
`document.body`, and crossing the drag threshold disposes it (**releasing that capture**) and calls
`BuildDragProvider.startDrag`, whose own session is window-bound and never captures. The browser
delivers the queued `lostpointercapture` immediately before the next pointer event — i.e. *after* the
drag session is bound — it bubbled to `window`, the drag read it as its own cancel, and the piece
snapped back on the first move. The fix is the rule the event actually means: **only a session that
captured listens for losing capture, and only on the element it captured** (plus an `e.target` test,
since it bubbles through). **Every unit test stayed green through all of this**, because jsdom
implements no pointer capture at all, so the entire M2 suite exercised only the capture-*failed*
fallback; `hud/build/stagingDragHandover.test.tsx` now models the two spec behaviours jsdom omits —
a real capture map, and a release whose `lostpointercapture` is *queued* and flushed before the next
pointer event — and drives the real hand-over through them. The cost is stated rather than hidden: a
non-capturing session no longer aborts when the browser's *implicit* touch capture is lost;
`pointercancel` still covers the interruptions that matter.

**M3** swept
`touch-action`/`user-select`; its second half is the one that gets missed, since `touch-action: none`
on `#app-root` kills scrolling in every descendant that does not re-declare it. **M4** added
pinch/twist/two-finger-double-tap, each mapped onto the camera call its mouse equivalent already
made, without modifying `cameraController.ts`. **M5** made hover reachable by long-press and stopped
`:hover` sticking after a tap. **M14** implemented the maintainer's ruling for Setup planet rotation
— two buttons that render on desktop too, beside the still-working wheel, because *a control both
platforms get is a feature, not a mobile branch*; it is hard-sequenced after M2 because "one finger
drags, one finger presses" is unreachable without the `pointerId` filter.

**Fit:** `--ui-scale` (**M1**) scales every token's fixed px terms while leaving its proportional
`vw`/`vh` terms alone, and is exactly `1` at ≥1280×720 so desktop geometry is byte-identical —
asserted with `toBe`, not eyeballed. The old floors (`--rail-w` never below 140px) were desktop
floors chosen before phones were considered and cost ~36% of a portrait phone's width. **M8** was
the worst offender and carried the iteration's most dangerous hazard: `buildLayout.ts` mirrored
`--space-2` as a bare TypeScript `8`, so once M1 scaled the CSS the browser laid out against one
number while `mapDropBandPx()` computed against another **and every test still passed** — the
mirror was wrong by 40.58px on the band's bottom edge. **M6** made camera framing aspect-aware,
**M7** made the BottomBar scroll instead of silently truncating, **M9** found the combat bands
already fitted and only needed `touch-action`, **M10** fixed a `min(fixed, proportional)` inversion
that turns a desktop cap into a floor-less shrink on a phone, and **M11** measured the WebGL context
worst case (11 on the Terran Inventory page, 16 in combat staging) and bounded it with an
`IntersectionObserver` gate that fails *open*.

**This is not a mobile-only iteration, and that is the most likely wrong assumption to take from the
above.** Because everything keys off viewport and capability rather than device, a desktop browser
below 1280×720 now scales, and a window narrower than 16:9 — 1440×900 and 1280×800, common MacBook
sizes — frames the board ~11% further back. Nine desktop-visible effects are tabulated in
[`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md), which is also where the
*tested* guarantee is stated precisely: byte-identical **resolved geometry at ≥1280×720**, which is
narrower than "desktop is unaffected".

**Eleven defects in the plan itself were found during implementation and are recorded rather than
silently worked around** — the plan's `--modal-w` table cell said 361px where the arithmetic gives
129 (361 is exactly `92vw`, i.e. the outer clamp was recorded instead of the expression evaluated);
its instruction to zero the BottomBar's "flex spacer" would have removed the bar's only `flex-grow`
and bunched every segment left **at every viewport including desktop**, because no dedicated spacer
exists; and it placed two new shared modules in `hud/**` that `scene/**` consumers cannot import,
since `hud/**` may import `scene/**` and never the reverse. The last one was resolved twice, the
same way, following iteration 6's `clickVsDrag.ts` precedent: implementation in `scene/dnd/`,
re-export at the path the plan names.

**Measured green bar**: `npm test` → **291 test files / 6450 tests (6182 passing, 268 skipped)**;
`npm run lint` silent; `npx tsc -b --force` clean. Baseline at the iteration's start: **260 files /
5872 tests**.

**No live smoke run happened, and no device check happened.** **M12 — the device script on real iOS
and Android hardware — was deferred for lack of devices and remains outstanding.** That gap is not
cosmetic: jsdom implements no `touch-action`, no pointer capture, no visual viewport, no
rubber-band scrolling and no Safari, so the suite proves the pure geometry and the listener
bookkeeping and **cannot prove a drag works with a finger**. M11's context counts are a static count
of the code, not a device measurement, and were deliberately not written into `05-testing.md` §5,
which asks for a real-iPhone figure. Treat mobile support as **implemented and unit-tested, not
field-verified**; the five specific unverifiable claims are tabulated in
[`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md).

**Two further defects reported from real use afterwards, both of a kind no green suite could have
caught, and both fixed with the alarm that was missing rather than only the line that was wrong.**

*"Archons are always rendered as [another unit] on the map."* They were: `archon` was simply **not
in** `scene/map/tokens/unitModels.ts`'s `UNIT_MODEL_DEFS`, so `unitModelUrl` fell through to its
race-representative fallback and drew a Zealot for every Archon on the board. It was the **only**
unit in the engine's 25-unit catalog the registry did not cover — and absence is the one thing a
registry cannot notice about itself: every existing test asked *"does each key I have resolve to a
real file?"*, which a missing unit passes trivially. The fix registers it and adds the alarm asking
the other direction — *does the engine name a unit I do not have?* — reading
`rulesEngine/docs/data/units.csv` from the sibling checkout, `skipIf` it is absent (it is a
developer checkout, not a dependency; a test that reddened in CI would be switched off within a
week). ⚠ **The `.obj` on disk is a Dark Archon** (the unused Zeratul variant, so the two units stay
tellable apart): *no Archon model exists in `../assets` at all*, and the maintainer ruled that an
archon-shaped stand-in beats a Zealot until one does.

*"In combat, when splash damage is resolved, the unit does not flip on its side."* The wreck
mechanism was right and its **completeness argument was wrong** —
`live/projection/projectBattle.ts`'s header called *"the frame names it and `wire.state.units` does
not carry it"* sound **and complete**, and the second half does not hold: the only unit ids a
`BattleFrame` carries are its skirmish rows', while splash draws its casualty from the **whole
contested area** (`BattleQuery.splashCasualtyCandidates`). A unit killed while standing unassigned
is named by no row, so it was never tombstoned — it just vanished. The rule is kept and the
candidate set widened: *seen in this battle's contested area before* **and** *absent from the whole
board now*, with the first half supplied by the previous projection's own `units` map handed back
by `useCombatLifecycle` as a keyed `BattleUnitCarryOver` (`projectBattle` stays pure; the memory is
the caller's). Two things the fix needed beyond the projection, and the second is the one that would
have left it invisible: the wreck had to stop being filtered out of `stagingFor` — a staging panel
is the *only* place an unassigned unit is ever drawn — and `CombatStagingArea` had to apply the
same `COMBAT_UNIT_DESTROYED_TILT` the skirmish slots do, and refuse the drag the filter used to
refuse for it.

**Iteration 14** turned the bottom bar into a floating HUD, on the maintainer's own six-item ask:
remove the bar's background so the map runs to the bottom edge; delete the buildable-units grid
and module slots, keeping only the Inventory button; rebuild the resource overview (no worker-pool
art, gas below crystal, a small hoverable worker row, moved further left); make every bottom-HUD
card much larger, with the piles and the hand deliberately overflowing off the bottom edge and
lifting on interaction; and give the in-play strips (event cards, technologies) the same overflow-
and-lift treatment, opening the same fixed prominent display on click. Twelve milestones, M1
running alone (it owns the container every other milestone renders into), the rest across three
further waves.

The central commitment, stated in the plan and held to in the build: **one overflow mechanism, not
three.** `src/hud/common/bottomOverflow.ts`'s `hiddenPx`/`visiblePx` over three named specs
(`PILE_OVERFLOW`, `HAND_OVERFLOW`, `IN_PLAY_OVERFLOW` — one mechanism at three settings) drives the
piles, the hand, and both in-play strips alike; a card cluster is anchored to the bottom safe-area
line and each card is pushed down, off-screen, by however much of it should be hidden at the
current interaction state. This is a deliberate reversal of Iteration 13's own *"we generally want
to avoid overflow"* stance — the replacement fit invariant, asserted for four clusters at four
reference viewports in `bottomHudScaling.test.ts`, is **every cluster's RESTING VISIBLE height
fits inside `--bottom-h`**, not every cluster's raw height. `--bottom-h`'s own `clamp()`
declaration in `index.css` is byte-identical to before; only its documented meaning changed, from
"the height of an opaque bar" to "the reserve band the floating HUD occupies" — five subsystems
outside `hud/bottom/**` (the camera's focus inset, the green play-boundary frame, the left rail's
own height, `--hud-safe-bottom`, and the Build overlay's drop-band bottom edge) still read the
same number for exactly that question. Cards grew substantially at the same time: at 1280×720 the
hand goes 84→111.6px wide, piles 68→104.4px, in-play 72→92.2px — and because the hand's resting
*visible fraction* rose from 0.15 to 0.55 in the same change, its resting visible card face goes
from ~19.4px to ~94.7px, a 4.9× jump, which is where *"much larger"* actually comes from more than
the width increase alone. The prominent display gained a third, fixed anchor
(`promptEnlargedRect`) that is independent of which card was selected or where its preview sat —
selecting any of a hand's seven cards now resolves to the identical rect, which is the ask's actual
*"currently it is slightly relative to the cards position"* complaint resolved. Touch reuses
Iteration 13's machinery rather than inventing a second one: a tap lifts a cluster, a ~700ms hold
opens the prominent display, and every behaviour is gated on the pointer type of the event, never
on viewport width — the one deliberate exception being the phone's centre-cluster compaction,
which (a genuine finding from the build, not the plan) had to be decided in TypeScript rather than
CSS, because the centre cluster's position is an inline style and a stylesheet rule at the same
media query would silently lose to it every time.

**Two deliverables fell between the plan's own milestone boundaries and were absorbed without a
milestone number**, worth recording since the plan was otherwise followed closely. The centre
cluster's computed left/right insets (closing the plan's own Q2) were specified as M1's job but
needed a size table M4 had not yet built; M1 shipped a plain CSS interim instead and a small
follow-up, informally "M1b," replaced it once M4 landed. The phone compaction block
(`02-architecture.md` §5) was fully specified in the plan but appeared in no milestone's owned-file
list, because it spans three components' stylesheets at once; a second follow-up, "M1c," landed it
— and, in doing so, found the real reason it couldn't simply be pasted in as written: with the
centre cluster's position already an inline style (from M1b), the plan's own CSS block would have
compiled clean, read correctly in review, and done nothing, silently overridden by the inline
style every time. The phone case is decided in TypeScript instead, in the same module that
computes the desktop insets, so there is exactly one code path deciding that cluster's position on
every viewport.

Two small inaccuracies in the plan itself were found and corrected during implementation, in the
same spirit as prior iterations' own deviation ledgers: doc `05`'s §4.1 names
`CLICK_TRAVEL_THRESHOLD_PX` as the constant `useLongPressHover` cancels a press against, but points
at the file that actually defines `DRAG_THRESHOLD_PX = 4`; the shipped code uses the latter (the
one the hook genuinely reads), not the name the doc used. And `handLayout.ts`'s left-cluster width
contribution in `centreClusterInsets.ts` is ported as literal, measured numbers rather than a
formula, because neither `FactionPanel.tsx` nor `InventoryButton.tsx` exports a pure width
function to import — a known, named limitation of that module's own file-scope restriction, not an
oversight.

Deleting the buildable-units grid retired its one live gesture, the tile→map build drag
(`live/buildDrop.ts`'s `handleBuildUnitDrop`, its only producer) — verified, not assumed, dead:
`scene/map/AreaMarkers.tsx`'s two `p.kind === 'buildUnit'` branches were checked against
`stagingDragHandover.test.tsx` and found unreachable once that producer was gone, so they were
removed in the same commit rather than left as silent dead code. Everything else that name once
touched — `resolveBuildPlacementTarget`/`findBuildDropTarget`, `buildDragStore`, `useBuildableNow`,
and the `'buildUnit'` `DragKind` itself — still has live callers through the richer Staging→map
placement drag, which already superseded it. Two known, named loose ends came out of the same
milestone: `resources/workerpool.png` is now unreferenced anywhere in `src/**` (left in the asset
pipeline deliberately, per the plan's own Q4 default — deleting an asset is a separable, separately
testable change from deleting the renderer that used it), and `SlotBox.tsx` is now dead code in
production — kept because pruning it was out of this milestone's file-ownership scope, not because
`CardPlaceholderFace.tsx` genuinely still uses it (it only *mentions* `SlotBox` in a comment; its
one real consumer, `ModuleSlots.tsx`, is exactly what item 2 deletes). Both are recorded in
[`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md).

**Measured green bar**: `npm test` → **318 test files / 6793 tests passing, 269 skipped (7062
total), 0 failing**; `npx tsc -b --force` clean; `npm run lint` silent; `npm run build` exits 0.
Baseline at the iteration's start: **308 files / 6539 tests passing**. Documentation is the only
change in this closing pass — no source file was touched, and every one of the above numbers was
re-measured against the fully-landed tree, not carried from an earlier milestone's own report.

**M11 — device verification on real iOS and Android hardware — was NOT run, plainly and by
instruction, not oversight.** It requires `npm run dev -- --host` and a live session on real
touchscreens, and this documentation pass was instructed not to perform live runs. What that
leaves unverified is real: [`07-testing.md`](../agents/tasks/iteration14/07-testing.md) §5's
fourteen-line device script (whether the map truly runs edge-to-edge on a phone, whether the
phone compaction hides only text and never an affordance, whether a tap/hold sequence on real
touch hardware behaves the way the jsdom-simulated `pointerType` tests say it does) has no
executed record — no `device-verification.md` exists for this iteration. The one question no
automated test can close is the same one the plan named on day one: **whether a hand of large,
overflowing cards is genuinely usable with a finger on a real phone** — `rest: 0.55`,
`SELECT_PRESS_MS: 700`, and the tap-to-lift gesture are all numbers the plan itself flagged as the
ones most likely to need retuning after a live look, and none of them has had one. This repo has a
documented history — Iterations 4, 7, 8, and Iteration 13's own equivalently-deferred M11/M12 —
of a live check catching what a fully-green suite could not; treat this iteration's touch/overflow
behaviour as implemented and unit-tested, not field-verified, until that device pass actually
happens.

**Seven defects reported from the maintainer testing this build directly in a browser** landed on
top of the twelve-milestone baseline above, all fixed in commits after the closing docs pass
recorded there. This is real evidence a fully-green suite did not produce — four of the seven were
render-time defects invisible to any test that only checked arithmetic — but it is **not** the
device verification M11 still names as outstanding (below): every one of these seven was found and
fixed against a desktop browser, and the phone/touch paths this iteration built remain unverified on
real hardware regardless.

`833830b` fixed the draw/discard piles rendering **completely invisible**: the overflow offset was
applied twice, because a top-anchored card inside a frame already sized to its own `visiblePx`
already showed exactly its resting fraction with no transform at all, and the shipped
`translateY(hiddenPx)` then pushed it down a second time — bottom-anchoring the shift layer (the
same contract `CardHand`'s own card already implemented) fixed it. `1d6f16a` found the identical bug
shape in both in-play strips, under-visible rather than invisible (~39% shown, 56px, where the spec
asks for 70%, 99px, at 1280×720) — same frame/shift fix, but `EventCardsInPlay`'s scroll wrapper
needed its clip-room padding moved from the bottom (right for a top-anchored card) to the top (right
once the card is bottom-anchored and `clusterHover` reveals *more* of it than `rest`). `b49007c`
fixed the new worker-summary icon rendering at ~10×10px: `markers/special/worker.png` is a
6000×9000 scan whose pictogram occupies only ~22% of the canvas, and `object-fit: contain` into a
22px box fitted the mostly-empty canvas, not the art — fixed by cropping to the measured content box
via `background-size`, not by resizing anything. `cfd6ccc` moved the prominent card display from a
centred fixed anchor to the right edge, on the maintainer's own follow-up ask, reusing the right
cluster's own `--hud-gap` gutter (`left` at 1280×720: 486.4 → 964.8). `48b9ee8` gave the combat
hand's cards a 24px hover lift the combat viewport had never had — a new affordance, not a retune.
`527a351` pulled the faction badge and player name out of the bottom-left cluster and out of the map
viewport entirely, into the left rail's own screen column (`position: fixed; left: 0; width:
var(--rail-w)`) — the one element of this floating HUD deliberately not floating over the map —
enlarged the Inventory button ~30%, swapped Inventory/resource-overview DOM order, and (since the
old three-member cluster's own overrun no longer exists) retired the phone rule that used to hide
the faction name, while keeping the one that hides the Inventory label. `be29a76` retuned the hand
smaller/tighter/deeper on direct feedback — `handCardWidthPx`'s proportional terms and cap down 10%,
`restOverlap` 0.55→0.60, `HAND_OVERFLOW.rest` 0.55→0.48 — landing at 100.8×155.5px cards with a 75px
resting-visible slice at 1280×720, and freeing enough of the right cluster's width (694.6→634.0px)
for the centre strip to fit four in-play cards instead of two.

**Two of these traced to the same undocumented contract, and both are now written down as rules
rather than left as folklore** — see [`ui-design/05-card-display-model.md`](./ui-design/05-card-display-model.md)'s
"Two implementation contracts" section for the full account. **(A) Inline styles beat stylesheet
`:hover` rules**: every card cluster here computes its transform as an inline style in JS, so a
plain `.foo:hover { transform: ... }` silently does nothing — this is what the phone-compaction
block, the combat hover lift, and (differently) the pile bug all have in common. The idiom this
codebase now follows: the inline transform reads a CSS custom property, and the stylesheet's
`:hover` rule only ever sets the property — `calc(-50% + var(--combat-hand-hover-lift, 0px))`, with
`:hover` only ever touching `--combat-hand-hover-lift`. **(B) The bottom-anchor contract**: the
overflow primitive's `hiddenPx`/`visiblePx` pair only means what it says if a card's own bottom edge
starts flush with the anchor line — a two-layer frame/shift split, shift `position: absolute; bottom:
0` — because a top-anchored card inside a `visiblePx`-tall frame applies the offset twice. This
shipped correctly once (the hand) and wrong twice (the piles, the in-play strips) before being
stated as a contract rather than left implicit. **The testing lesson worth generalizing**: every test
that missed these bugs was individually correct arithmetic — the pile tests pinned the frame height
and the transform value, both right, while nothing was on screen; the resource tests pinned the
panel's total height while the icon rendered at 10×10px. The fixes added tests that resolve a box
against the viewport edge or assert a non-empty resolved background image — checking the composed
result, not each contributing number alone — and each was verified to fail on the pre-fix code.

**Measured green bar after all seven**: `npm test` → **319 test files / 6826 tests passing, 269
skipped (7095 total), 0 failing**; `npx tsc -b --force` clean; `npm run lint` silent; `npm run build`
exits 0. Against the iteration's own start-of-iteration baseline (308 files / 6539 tests): **+11
files, +287 tests**. This second documentation pass, like the first, touched no source file.

**M11 — device verification on real iOS and Android hardware — is STILL NOT RUN, plainly and by
instruction, not oversight, and the seven fixes above do not change that.** They were all found and
fixed by the maintainer using the running build in a desktop browser, which is real evidence a
fully-green suite does not produce on its own — and it is evidence of exactly the kind this repo's
own documented history (Iterations 4, 7, 8, and Iteration 13's own equivalently-deferred M11/M12)
already says to expect. But it is not a substitute for M11: none of the seven exercised a real
touchscreen, none of the phone/touch-specific mechanisms this iteration built (`useClusterLift`, the
700ms hold-to-select, the phone compaction) were touched by this round, and `07-testing.md` §5's
device script still has no executed record. Treat this iteration's touch/overflow behaviour exactly
as before this round: **implemented and unit-tested, not field-verified**, until that device pass
actually happens.

**Three touch defects reported from a real phone, and the first fix pass in this repo's history to
be measured in a real browser rather than only unit-tested.** Iterations 13 and 14 built the whole
mobile surface and closed with M12/M11 — the device run — deferred for lack of hardware; these three
reports are what that gap looks like when it cashes out. The causes are three different things, and
only one of them is what a reader would guess:

**(1) *"the area above the inventory / resource overview does not accept touch input for moving the
map; above the card hand it's the same thing."*** Not a touch bug at all — a hit area, equally broken
with a mouse. `.hud-bottom-hud__cluster` was `pointer-events: auto`, and the CENTRE cluster's box
spans the entire gap between the outer two, because `centreClusterInsets` sets both its `left` and
its `right` so `.hud-event-cards` has a bounded scroll viewport. Measured at 393×852: a **393×53px
band whose two children occupied 16px of it**, sitting directly above both the left cluster and the
right cluster. It reads as touch-specific only because a phone is small enough that the bottom third
is where a thumb goes. Fixed with the container/child `pointer-events` inversion `.hud-overlay` and
`.hud-bottom-hud` already use one level up — a cluster is a LAYOUT box, only its children are hit
areas. `bottomHudLayout.test.ts`'s *"every cluster re-enables `pointer-events: auto` on itself"* was
inverted in the same commit, because that assertion is exactly what pinned the defect in place.

**(2) *"in the inventory on the technology page, scrolling is very difficult — if the swipe starts on
a card, drag and drop is automatically activated."*** Two co-operating causes, and fixing either
alone helps nothing: the technology tile carried `touch-action: none` (Table 1's rule for every drag
source) **and** `TechnologyTile` called `startDrag` straight out of `onPointerDown`. Touching a card
*was* dragging it, and the browser was simultaneously forbidden to scroll instead — on a 393px phone
the Inventory panel is ~86px wide and these cards fill it, so no gesture was left that could mean
"scroll". New `hud/common/dnd/useHoldToDragPress.ts` takes the maintainer's own suggested shape, and
ended up with **three phases rather than two, because the first cut with two produced a second
report**: *"drag and drop should only begin after moving the finger away from the card it was holding
on — otherwise it conflicts with the 'hold for prominent preview'."* `<Card>` opens that preview on
its own shorter `LONG_PRESS_MS` hold, so when the hold *was* the drag the preview appeared and was
destroyed ~100ms later by the tile's own `setEnlargedCardId(null)` — a flash, not an affordance. A
touch press now **arms** on the hold and **begins** only once the finger then travels, which gives
each gesture an unambiguous ending: *hold and keep still* is the preview, *hold and then move* is the
drag. **The generalizable point is that "hold to X" and "hold to drag" cannot share one hold, no
matter how the durations are tuned** — separating arm from begin is what makes them coexist, and it
is the same shape of answer as `useStagingItemPress`'s own press→threshold→hand-over split. Three
smaller decisions are worth carrying forward. The two timers must never be **equal** (equal timers
started in the same event race), but their ORDER is free — arming paints nothing and cancels nothing
— so the hold is now the shorter of the two, and a quick hold-then-move opens no preview at all
rather than opening one and destroying it. The travel slop is **one constant used
in both phases with opposite consequences** — before the hold "the finger moved" means *this was a
scroll*, after it *this is the drag* — because the question is identical and two tunables would
invite them to diverge; it is measured from where the finger was when it ARMED, not from where it
first landed, or a hold that drifted 9px would begin the drag on the 2nd px of real movement. And it
gates on `pointerType === 'touch' || 'pen'` — the **opposite polarity** to `useLongPressHover`, which
no-ops on `'mouse'` — for two reasons: an unrecognised pointer must fall back to the pre-existing
immediate behaviour (mis-classifying costs that hook a preview and would cost this one the drag
itself), and a synthetic `PointerEvent` reports `pointerType: ''`, so under the other polarity every
component test in the repo would silently start exercising a gesture no user performs.

**A third report landed on the fix itself, and its lesson is the most transferable thing in this
paragraph.** *"The press & hold for prominent preview works inconsistently in the 'upper' area of
the technology card page — it seems to only update the prominent view after letting go (and then it
stays until I click somewhere else) … it could be that it only happens after pressing and holding
some cards after one another."* The hook's watch session opened with
`beginPointerSession(document.body, …)`, which **takes pointer capture** — and capture RETARGETS
every subsequent event for that pointer to the captured element, with the spec firing boundary
events to match. So the card under the finger received a `pointerleave` (which is precisely what
cancels `<Card>`'s enlarge timer, so the preview could never open while the finger was down) and
never received its own `pointerup` (leaving its press bookkeeping half-open — the "after several
cards" half). The rule now stated at the call site and in `PointerSessionOptions.capture`: **a
session that only WATCHES a press must not capture; only one that owns the gesture may.**
`beginPointerSession` gained an explicit `capture: false` for it, defaulting to today's behaviour so
no existing caller moves. **The reproduction is the part worth remembering**: a perfectly stationary
emulated hold PASSED on all four cards, because Chrome processes a *pending* capture only before the
next pointer event; adding **1px of jitter** — far under every threshold in the code
(`HOLD_TRAVEL_PX` 10, `DRAG_THRESHOLD_PX` 4) — failed on all four. That is why the report read as
positional and was not: whether a hold jitters depends on grip and reach, not on the page. A test
that drives a gesture with mathematically perfect input is testing a user who does not exist.

**The scope of (2) is itself a decision, re-taken per page as reports arrive.** It covered only the
Technology page when it landed, and now also covers the Buildings / Modules / Base page — where the
positional rule proved unusable in practice (*"sometimes drag and drop just isn't enabled and it
always falls back to scroll"*), because a tile box is 50×57px and everything around it scrolls. The
Units page is deliberately still on the positional rule, so **a swipe that starts on one of its tiles
cannot scroll the panel.** The live table is
[`ui-design/17-platform-input.md` §17.5](./ui-design/17-platform-input.md); this paragraph is only
the reasoning behind it. `touchAction.test.ts`'s exception block pins the three facts that must move
together for any page (the relaxed selector, the base rule still resolving `none`, and which tiles
press through the hook), so a change cannot land as half of itself — which is exactly how the
original defect shipped.

**(3) *"on android devices, the drag and drop FROM the staging area onto the map does not work."***
A bookkeeping gap **in the very table that exists to prevent it**. `touchAction.test.ts`'s Table 1
says a drag source that is an R3F mesh inside a `<Canvas>` is "covered by the canvas row" — and lists
the map canvas and the combat canvas, never the Staging canvas. Its `.build-model-tile` row was
annotated as covering *"systems 3.3/3.4 — Build overlay tile drag / Staging → map placement"*, so the
table read as complete while system 3.4's actual source had no row at all. `.staging-modal__drop
canvas` therefore resolved `touch-action: auto`; Chrome took a finger drag there as a pan and
cancelled the pointer around `useStagingItemPress`'s 4px threshold. A mouse is not subject to
`touch-action`, which is why it worked on every desktop it was built on. **The generalizable lesson
is not "add the row" — it is that a table with an escape clause ("covered elsewhere") needs the
escape clause itself to be checkable**, and this one was a prose annotation nothing verified.

**How they were found and confirmed, and what that is worth.** Headless Chromium at 393×852 with
`Emulation.setTouchEmulationEnabled` and real `Input.dispatchTouchEvent` sequences over CDP —
`elementFromPoint` for hit areas, the observed pointer-event stream for gesture arbitration, and a
screenshot checksum to prove the camera actually moved. That is Blink's own input pipeline, so
`touch-action`, gesture arbitration and `pointercancel` are the real implementations rather than
jsdom's absent ones — genuinely stronger evidence than any touch claim in this repo has had. Every
one of the three was reproduced *before* the fix and re-measured after; the before/after table is in
[`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md). **It is still not M12:**
headless Chromium on Linux is not an Android handset and is not Safari, and two of the three reports
came from hardware this pass could not run on. One thing was observed during the pass and
deliberately left alone because nobody reported it — at 393×852 the bottom HUD's left and right
clusters **overlap by ~26px** (x 74–178 against x 152–389), which is a layout question with a
visible answer, not a mechanical fix. Measured green bar: `npm test` → **322 files / 7156 tests
passing, 269 skipped**, from a 321-files/7122-passing baseline; `npx tsc -b` clean, `npm run lint`
silent, `npm run build` exit 0.

**Iteration 16 — the player cards.** The maintainer's own design
([`../agents/tasks/iteration16/playercard-design.png`](../agents/tasks/iteration16/playercard-design.png))
replaced BOTH per-player surfaces at once: `hud/left/PlayerOverviewCard.tsx` (the rail's opponent
card) and `hud/bottom/FactionPanel.tsx` (the local player's bottom-left badge + name), both deleted,
both now `hud/left/PlayerCard.tsx` — one component, two placements (`variant="rail" | "local"`,
the latter rendered by the new `hud/bottom/LocalPlayerCard.tsx` in `FactionPanel`'s exact box). One
component serves both because **every number on the card is a public wire fact**, so an opponent's
card is not a reduced version of your own; it is the same card. It shows: hero icon, conquest-point
count over the `conquestpoint-empty` token, orders-left-this-round over that leader's own face-down
order-token cap (Planning Phase only), player name, then a five-chip row — workers / minerals / gas /
combat cards in hand / event cards held — a module-space grid, and a buildings column whose tiles
hover-title `"<name> (stage <level>)"`.

The old card could only show a name, a hero badge and a conquest number because those were the only
per-player facts `PlayerSummary` carried; the wire had carried the rest all along. Seven optional
fields were added (`ordersRemaining`, `workersAvailable`, `resources`, `combatCardsInHand`,
`eventCardsDrawn`, `moduleCounts`, `buildingLevels`) and projected for **every** player in
`projectView.ts`. Three things there are worth knowing before touching it: `PlanningFrame.pending`
is the round's whole remaining **placement schedule**, one entry per placement WITH REPEATS
(`RoundQuery.fullPlacementSchedule`; `PlanningApplier.java:37` pops index 0) — so a player's orders
left is a count of his occurrences, not `pending.length` and not a membership test; the two card
sidecars `PlayerView.handSizes` and `drawnEventCardCounts` **deliberately omit the viewer** (engine
`PlayerView.java:269`/`:296` — "already visible in full"), so read naively the LOCAL player's own
card reports 0 combat cards and undercounts his event cards on every view forever while every
opponent's looks right, and both are compensated at the lookup; and `PlayerResourceStat` is
`{available, depletionExtra}` — capacity minus placed workers, floored PER card, plus the permanent
resources every player owns, and separately the force-mine headroom (`RES-BG-070`/`090`/`100`:
2 / 1 / 0 for an undepleted / partially / fully depleted card, permanents never — `RES-BG-060`).

Two art families were needed and neither existed as its own file: the crystal and gas discs are
sub-rectangles of the shared `resourcemarkers.jpg` cost strip, and the face-down order token is the
BOTTOM cap of every per-leader `orders/<leader>/build.jpg` — the same file and cap the 3D order
markers already use (`orderMarkerAssets.ts`'s `ORDER_MARKER_BACK_SOURCE_KIND`), cropped in CSS
rather than through a fourth offline `buildArtCrop.mjs` pass. All rects were MEASURED (decoded
pixels, then the crop rendered and eyeballed), the discipline `moduleBaseFrontCrop.ts` established
after this repo was burned three times by a guessed threshold producing a silently wrong crop.
`conquestpoint-empty.png` and one event-deck card back are newly copied by `prep-assets.mjs`.

**The card departs from doc 03 §2.4's `calc(Npx * var(--ui-scale))` idiom on purpose** and this is
the one thing an agent must read before editing `PlayerCard.css`: it is authored in the design PNG's
own pixel space and scaled by CSS **container queries** (`container-type: inline-size`, `--pcu =
100cqw / 490`), because it must fill `--rail-w` — itself a `clamp()` of a `--ui-scale` term AND a
`vw` term — and then fill it again in a different place. Adding `--ui-scale` terms would double-scale
it. `--rail-w` widened for it (`clamp(140px·s, 12.5vw, 220px·s)` → `clamp(190px·s, 16vw, 280px·s)`;
the phone-portrait cost, 17.8% → 24.2% of the viewport, is stated in that token's own note), and a
new `--player-card-h` token exists because the card is several times taller than the badge it
replaced: at three of the four reference viewports it exceeds `--bottom-h`, so `LeftRail.css` now
reserves `max(--bottom-h, --player-card-h)` rather than running its own scroll box down behind the
card. That token's `0.77` is an upper bound over four heights measured in headless Chromium against
the real component — a first attempt that summed the stylesheet's numbers instead was wrong by a
quarter, because it missed that the buildings column runs the full body height beside the name.
Rendering the real component was also what caught two layout defects unit tests could not: the two
portrait card chips towered over the round token chips (the row is now sized by a common HEIGHT), and
flexible module fields made a 3-space Zerg card taller than a 5-space Terran one (now a fixed field
size, so the card's height is race- and state-independent — which is what makes `--player-card-h`
predictable at all).

**Iteration 16, follow-up round** — four maintainer reports against the merged cards, all four real.

*(1) "Only one of the buildings is shown."* `builtBuildings` filtered to built tracks, and a live
player opens with only the free FIRST-track building — so the column rendered ONE row for most of a
real game while looking correct in every fixture (the mock players are mid-game and have two or three
tracks up). It is now `buildingRows`: a fixed three-slot readout, one row per track the race prints,
built or not. *(2) "The title of the building should not be shown above it"* — a `''` art path used
to fall back to a text tile; the name and stage are now `title`/`aria-label` only, and no building
tile renders text at all. *(3) "When the first stage is not built yet, show stage 1 greyed out" and
**"we ALWAYS want to show the correct asset"*** — the second half was the hard one, and the premise
needed correcting: the box prints NO placeable marker for a FIRST-track stage 1 (no `barracks1` /
`gate1` / `spawningpool1` anywhere in `assets/main/**`, `assets/!New/**` or `assets/old-replaced/**`),
because that building is installed free at faction choice and never purchased — and the Inventory UI
does not have one either, since `buildingsModulesRoster.ts` shows `builtLevel + 1` (a fresh player's
Buildings page shows Barracks **2**). The art exists in exactly one place: drawn into the first
building bay on each `playarea-<leader>.jpg` faction sheet. New `hud/build/firstBuildingCrop.ts`
records a hand-measured PROPORTIONAL crop per leader (proportional because two of the six sheets are
1024×1024 letterboxed reductions rather than ~6600×5050 scans, and the three races' bay positions
genuinely differ), `prep-assets.mjs` crops them into the SAME `markers/buildings/<leader>/
<stem>1-front.png` name every other tile resolves through, and `buildingTileFileForLevel` — a sibling
of `buildingMarkerFileForLevel`, deliberately NOT a widening of it, since the raw-scan callers
(`buildModels.tsx`, `StagingCanvas`) would 404 on a file that only exists as a `-front.png` — hands
it to the card. Net effect: every (race, track, reachable level) now resolves to real art on disk,
asserted exhaustively, and an unbuilt track shows that building's stage 1 under a
`grayscale/brightness` filter. *(4) "On mobile there is some weird margin on the side and the cards
are too small."* Both halves were real and independent. The margin traced to a **pre-existing
two-year-old typo**: `LeftRail.css`'s phone rule — written for an earlier report of the same margin,
in the same words — targeted `.hud-rail`, and the element is `.hud-left-rail`, so it had never once
applied; fixed, and now zeroing both horizontal insets rather than only the left. The size was
`--rail-w` flooring at 95px on a 393px phone for a card designed at 490px, and it could not be fixed
from the desktop expression because BOTH of its terms shrink on a narrow screen. New `--rail-w-phone:
min(40vw, 34vh)` (the height term is what stops a landscape phone handing the rail 341px of its 852)
takes the card from 86px to 152px wide there — at the stated cost of 40% of a portrait phone's width,
flagged in the token's own note as the one knob to turn. Alongside these, an unrequested fifth item
the maintainer then asked for: *"the player card whose turn it is should be marked somehow... maybe a
small label 'Their turn' in the border"* — the active card now gets a thick ring in its own faction
accent (not a fixed red: a red ring on the red player says nothing) drawn as a `box-shadow` spread so
priority moving between players costs no layout, plus a label notched into the ring's BOTTOM edge
("Their turn", or "Your turn" on your own card — the only string on this card that depends on who is
looking). The bottom edge because the top one is crowded by three overlapping tokens; a first cut
placed it top-right and it sat across the first building tile. Every one of the five was verified by
rendering the real component in headless Chromium, which is also what caught the label collision and
forced a third re-measurement of `--player-card-h` (now `0.63·w + 26px`). Measured green bar:
**333 files / 7370 tests passing, 269 skipped**; `npx tsc -b` clean, `npm run lint` silent,
`npm run build` exit 0.

**Iteration 16, second follow-up round** — eight more maintainer items, several of which turned out
to be about the HUD's shape rather than the card's.

*Card detail.* Module fields are now capped-and-shrinkable (`flex: 1 1 0` with a `max-width`) rather
than fixed-basis, so a hypothetical SIXTH module space stays on one row at a smaller size instead of
wrapping — wrapping would make the card taller for those races only, which is exactly the
content-independence `--player-card-h` is built on. The conquest, order, mineral and gas icons had
black backgrounds because the first cut CSS-cropped the raw packed scans in place; they are now
offline-processed alpha-keyed PNGs (`playerCardIconJobs` + `processPlayerCardIcon`), which also
retires `spriteStyle` and gets the card plain `<img>`s. The worker chip gained a leading corner
number for the Unavailable Workers pool (new public `PlayerSummary.workersUnavailable`). A latent
trap surfaced while wiring that: `position: absolute; inset: 0` does NOT stretch a REPLACED element,
so the order token — correct as a background div — rendered at its intrinsic 256px and burst out of
the card the moment it became an `<img>`; caught by rendering, not by any test.

*The building crops were wrong, twice.* First they were tall inner-panel rectangles while the printed
stage-2/3 markers are wide trapezoids, so the column read as one screenshot stacked on two markers;
re-measured to frame the whole bay at the markers' own proportions (terran 2.02, protoss 1.69, zerg
1.94), each rendered side by side against that leader's own stage-2 marker before being written down.

*HUD shape.* The bottom HUD's LEFT CLUSTER is gone entirely — both members were removed by the same
round (`ResourceSummaryPanel`, "the new player cards replace it"; `InventoryButton`, "pressing the
own player card should open the inventory"), so `centreClusterInsets` lost its left-cluster term and
`leftClusterContentWidthPx` was deleted. Neither deletion was clean: `ResourceSummaryPanel` also
hosted `ResourceModal`, which is not a readout at all but the **worker-placement surface every Build
and Research order is paid through** — removing it would have silently deleted the ability to pay for
anything, so it lives on as `ResourceModalHost`; and `InventoryButton` mounted `BuildOverlay`, now
mounted by `BottomHud` directly. The local card became the Inventory TOGGLE (`role="button"` +
`aria-pressed`, Enter/Space, opponents inert). The map now runs the full width: `PlayBoundary`'s
frame starts at `--hud-gap` instead of after the rail, and `.hud-left-rail` lost its background and
border entirely — that opaque panel, not the map, was what made the column read as chrome.

*The mobile margin, third report, finally root-caused.* It never reproduced in headless Chromium
because it was iOS-only: `--safe-left` (`env(safe-area-inset-left)`, up to ~59 CSS px on a notched
iPhone in LANDSCAPE, where the rail's own `max-height` breakpoint fires) was spent as the rail's
`padding-left`. That both shrank the card and left the slice visible as blank panel — ~177 physical
pixels at DPR 3, which is what the report's screenshot showed. Moved to `left`, so the rail offsets
instead of shrinking. The same round found that `LeftRail.css`'s earlier phone rule — written for an
earlier report of this identical margin — had targeted `.hud-rail` while the element is
`.hud-left-rail`, and had therefore never applied at all.

*Landscape lock.* Answered honestly rather than literally: a page cannot rotate a phone. Safari
implements no `screen.orientation.lock` at any version, and the manifest's `orientation` hint needs
an installed PWA — which this app deliberately does not ship. So `platform/orientationLock.ts` +
`hud/OrientationGate.tsx` do both halves: ask for the real lock on Android once `<FullscreenGesture/>`
has made the document fullscreen (the spec requires it), and cover the app with a rotate-me gate
everywhere else — which is also what covers Android in the window BEFORE that first tap, the reason
the gate is deliberately not gated on the lock API's absence.

**Iteration 16, third follow-up round** — and one of these is a three-time regression worth reading
before touching the rail.

*⚠️ THE LEFT MARGIN, root-caused at the third report.* `--safe-left` (`env(safe-area-inset-left)`) is
`0px` in portrait and 44–59 CSS px on a notched iPhone in LANDSCAPE — which, since the orientation
gate landed, is the only orientation this app runs in on a handheld. At DPR 3 that is ~180 physical
pixels of blank space before the first card. The first fix moved it from `padding-left` to `left`,
which stopped the card SHRINKING and left the offset exactly as it was — fixing the wrong half.
Dropping the term entirely is the fix, following the precedent `PlayBoundary.css` already set for its
own frame ("insets exist to keep controls reachable, not shrink the canvas"). `playerCardLayout.test
.ts` now guards it in both files; it must not come back.

*The frame is the whole screen.* `PlayBoundary` lost its `--topbar-h` term, and `TopBar` gained a
matching `--hud-gap` inset so the phase strip and menu button sit INSIDE the border rather than above
it. The rail starts at that frame's own top edge — recovering a full `--topbar-h` of column, which is
what the five-opponent case needed — and the cards' left/bottom edges align with the frame's insets.
The version readout moved out of the (now occupied) top-left corner into the bottom of the top-bar
menu.

*Five opponents.* The rail now shrinks its cards just enough to fit `--rail-count` of them without
scrolling, by inverting `--player-card-h`'s own height model. Two corrections the algebra needed,
both found by measuring the real column rather than trusting it: the rail's own vertical padding
comes off first, and the inverse uses a larger intercept (`34px` vs the bound's `26px`) because that
bound's residual grows as the card narrows. Measured at 1280×720 with five seeded opponents: cards
105×94, `scrollHeight === clientHeight`. At two or three opponents the cap never binds and the cards
are byte-identical to before.

*Two more.* The rail is `pointer-events: none` with only the cards re-enabling it — its box spans the
whole left column, and once it stopped being an opaque panel, swallowing every event in the gaps
between cards became a bug (the same postmortem `BottomHud.css` carries for its own clusters). And
the stage-1 building crops were wrong a second time, in FORM rather than content: measured against
the real markers, those are trapezoids on alpha (aspect 2.21, 65% opaque) while the crops were solid
rectangles (aspect 1.70–2.02, 100%). They are now masked with each race's OWN stage-2 marker alpha
and resized to its exact dimensions, so the two are identical in shape, aspect and transparency and
differ only in the pixels inside the trapezoid.

**Iteration 16, fourth follow-up round — the phone card shows less, larger, and gains a large view.**
On a phone the rail's cards now DROP their buildings column and module grid, pull the conquest and
order tokens in beside the hero (`space-between` spread them to the card's far edge, which reads as
three unrelated things), and get bigger for it — `--rail-w-phone` 40vw/34vh → 46vw/40vh, affordable
precisely because the card is a third shorter without those two rows. A new LARGE VIEW
(`state/playerCardStore.ts` + `hud/left/PlayerCardOverlay.tsx`) renders the SAME `<PlayerCard>` at
`variant="large"`, centred over everything — and the "on mobile WITH buildings and modules" half of
the ask falls out of the variant rather than needing a branch: the phone rules hide those rows for
`:not(.player-card--large)`.

Two design decisions worth stating. **Clicking partitions by whose card it is**: an opponent's opens
the large view, the viewer's own still opens the Inventory (an earlier explicit instruction) — one
gesture cannot do both, and an opponent has no inventory, so the two asks do not actually conflict.
And **the card-height model became a pair of tokens** (`--player-card-ratio`/`--player-card-flat`)
with a phone branch, because a phone card is a genuinely different shape (measured 0.374·w + 27.3 vs
0.601·w + 21.7) and BOTH `--player-card-h` and the rail's card-fitting inverse have to solve against
the same one — reading the desktop model on a phone shrank a landscape phone's cards to 74px. The
fitting cap also gained a 110px legibility floor: five opponents on a 393px-tall landscape phone
solve to a 26px card, which is not a readout, so below that the rail scrolls instead and the large
view is what you read a card in.

A follow-up correction to that same round: **a click anywhere in the large view now closes it**,
the card included. The first cut routed dismissal through the backdrop alone and deliberately let
clicks on the card through, reasoning that a card-wide close target would swallow touch scrolling —
withdrawn, because this card does not scroll (it is sized to fit the viewport on both axes). The
labelled Close button stays inside it regardless: an `onClick` on a `<div>` is not a focusable,
screen-reader-announced control, and the click-anywhere behaviour is an affordance on top of one,
not a replacement for it.

**The phone card, compacted twice more.** Two rounds of "there is too much space" traced to the same
kind of cause each time. First, the chips row: `flex: 1 1 0` gave all five chips an EQUAL share, but
three are round tokens and two are portrait card backs whose art is only ~0.65 as wide as it is tall
— so each of those two sat centred in a box a third wider than itself, and the leftover showed up as
exactly the two gaps reported (token-to-card, card-to-card). `flex: 0 0 auto` sizes each chip to its
own art; the row went from filling its 171px to needing 113px, and `--rail-w-phone` took the
difference (46vw/40vh → 42vw/36vh). Then the identity band: a phone card spent one strip on the hero
and a second line on the name, for what is really one row. The hero shrank and the conquest/order
markers moved down onto the name's own line, collapsing the two — card height 87px → 71px at 393×852.

That last one is the one place in this component where CSS could not do the job: the two marker slots
are different flex containers, and no `order`/`display`/`position` value moves a node between them.
Hence `hud/common/usePhoneViewport.ts`, a deliberate and narrow exception to this codebase's own
"CSS decides visibility, not React" rule, documented as such in its own header. `display: contents`
on the marker group is what keeps the DESKTOP card byte-identical: the group must not exist as a box
there, or the top strip's three-way `space-between` becomes a two-way one and the conquest token
slides off centre. And the markers are PINNED RIGHT on the name's line rather than following it —
both were built, and pinned-right won on the maintainer's ruling: a column of cards is scanned by
position, and a marker that wanders card to card defeats that.

**A third pass on the phone card, and a `pointer-events` guard.** The large view was reported as
un-closable by click, on both platforms. `.player-card-overlay` never re-enabled `pointer-events`
against `.hud-overlay`'s `none`, which is the standard trap here — and the reason its render tests
could not see it is that **jsdom implements no hit-testing at all**: `element.click()` dispatches
straight at the node, `pointer-events` and all. Fixed, and `PlayerCardOverlay.test.tsx` gained a
CSS-text "pointer-events source of truth" block plus a sweep over every surface this iteration mounts
under `.hud-overlay`. Verified in a real browser with `elementFromPoint`, which is the instrument
jsdom cannot be; an attempt to reproduce the failure by reverting the one line did NOT reproduce, so
the fix is recorded as correct-by-mechanism and verified-working rather than as a confirmed root
cause.

The phone card then lost the dead space to the right of its chips. Once each chip sized to its own
art, the row needed 3 squares + 2 card backs + 4 gaps = 299 design px inside a 470-wide body: 36% of
the card had nothing in it, and the right-pinned markers made that emptiness visible. It cannot be
fixed by shrink-wrapping (`container-type: inline-size` computes the card's width WITHOUT its
contents, so `fit-content` collapses) nor by narrowing `--rail-w` (every term is in `--pcu`, so the
empty fraction is invariant under scaling) — only by changing the PROPORTION. The chips grew to
104·pcu, exactly filling the body, and `--rail-w-phone` came down 42vw/36vh → 30vw/26vh to keep the
rendered icons right. Net: 165×71 → **118×73** at 393×852, with LARGER icons than the wider card had.
The conquest/order markers were enlarged too, and that needed the same lesson stated twice: sized in
`--pcu`, a first pass at 56·pcu rendered at exactly the px the old 40·pcu had, because the card had
shrunk by the same factor — "larger" has to be judged in rendered pixels, not in the number in the
stylesheet. Measured green bar: **333 files / 7394 tests passing, 269 skipped**; `npx tsc -b` clean,
`npm run lint` silent, `npm run build` exit 0.

**Two combat-UI asks landed on top of all of the above** — on a branch
(`worktree-combat-ui-staging-cardflip`) that forked from `iteration16` *before* the second follow-up
round above and was merged in after it, so the two touched disjoint files and the merge was a
documentation-only conflict. Both are the same shape — a surface that used to stay on screen saying
nothing now leaves — and both gated on a fact the codebase already owned rather than on a new step
enumeration.
Full as-built account: [`ui-design/15-combat-viewport.md`](./ui-design/15-combat-viewport.md) §15.14.

*(1) "The staging areas should disappear when all units are placed (skirmishes are built and
confirmed)."* The ask's two clauses name one fact the engine already has: `state/combatModel.ts`'s
`supportAssignmentComplete` is a verbatim port of `BattleQuery.supportAssignmentComplete:206-208`
(`unassignedSupportCandidates(...).isEmpty()`), and its whole body reduces here to
`s.staging[side].length === 0` — so `CombatStagingArea.tsx` returns `null` for a side with nothing
staged and the panel leaves at exactly the moment the engine calls that side's placement complete. No
step gate, and **per side**, so the side that confirms first loses its panel while the other keeps
dragging. Three things fell out of it: the BAND keeps its frozen `--combat-staging-h` height (H7 —
`combatSceneLayout.ts`'s camera fit is solved against the band column, and `distance` is fixed at
battle open), so nothing in the 3D scene moves; band 2 finally joins item 7's click-through chain
(`pointer-events: none` on the band, `auto` on the panel — it had been skipped originally *because*
it was always full of opaque panels, and an emptied one would have gone on swallowing clicks aimed at
the farthest skirmish row underneath it); and a **splash wreck keeps its panel alive by construction,
not by exception** — a wreck is a `staging[side]` member like any other unit, and the staging panel is
the only place an unassigned casualty is ever drawn, so the same count that hides a finished panel is
the one that keeps a wreck's panel mounted through `RESOLVE_SPLASH_DAMAGE`. The count read is the RAW
array, before the mid-drag/pair-draft render skips, so dragging a side's last unit out never deletes
the panel underneath its own gesture. The `No units staged` hint an earlier visual-alignment pass had
added went with the element, CSS rule and all.

*(2) "After confirming card placement, the own cards should flip on the backside (show backside of
cards only) until the skirmish is resolved."* The first change ever made to `combatCardFace.ts`'s
**own** branch, and deliberately **not a redaction change** — the id is in hand and stays there,
`PlayerView` never redacted a player's own card. It is presentation: a committed card lying face-up
reads as still-mine-to-move. A sixth parameter, `concealOwn`, is consulted in exactly one branch
(`own && cardId !== null && !faceUp`), and `CombatCardSlots.tsx` derives it as
`combatCardPlacementSide(state) !== 'viewer'` — `combatDrop.ts`'s already-ported answer to "may the
viewer drop a card on a slot right now" (`BattleDecider.currentCardPlacementContext`,
`BattleDecider.java:2661-2697`). That single predicate covers every case the ask names, including one
nobody asked about: a step-7 Cancel-replacement the viewer personally owes reopens the window, so a
card they are being asked to replace is visible while they choose. **"Until the skirmish is resolved"
needed no code at all** — the `SkirmishCardsRevealed` reveal branch and the `resolvedRows` gate both
`return` before `combatCardFace()` is consulted, so the flip ends per ROW, exactly when that row
resolves, not as a whole-battle mode. A card the engine forced face-up at placement (Advanced
Reconnaissance / Parasite) is exempt: it is public, and concealing it would hide from its owner
something their opponent is already looking at — a lie in the one direction this file's honesty rule
never had to guard. One test-writing trap worth carrying forward: a card back is a *filled* card in
the DOM, so counting rendered meshes cannot tell a flip from a no-op; a pre-existing sanity line in
`CombatCardSlots.test.tsx` had been doing exactly that while claiming to assert "still renders
face-up", and went on passing after the behaviour beneath it changed. Assert card faces by TEXTURE.

Measured green bar after the merge into `iteration16` (i.e. both of these plus the second follow-up
round above): **332 files / 7640 tests passing, 0 skipped**; `npx tsc -b` clean (app and test
projects), `npm run lint` silent, `npm run build` exit 0. ⚠ The **0 skipped** is not a change in the
suite — it is what this repo's asset-dependent tests do when `public/assets/` is actually populated.
The same commits measured **269 skipped** on a fresh worktree that had no git-lfs assets checked out,
which is why several green bars above quote that number instead; `fix/asset-tests-skip-without-assets`
is the mechanism, and neither count indicates a regression in the other direction.

**Two more combat-UI reports landed on top of those** (branch `worktree-combat-staging-size-retreat`,
off `main`). Full as-built account: [`ui-design/15-combat-viewport.md`](./ui-design/15-combat-viewport.md)
§15.15.

*(1) "The staging areas … the agent made them very small, fixed and introduced a scrollbar — a
scrollbar should only appear when there are so many units that the staging area is larger than half the
screen width (/ it would collide with the other staging area)."* The previous pass had answered "too
big horizontally" by narrowing `.hud-combat-staging` from `width: 42%`/`max-width: 560px` to
`26%`/`260px`, which inherited the actual defect instead of fixing it: **the defect was having a
`width` at all** — any fraction of the band sizes the panel identically whether it holds one unit or
nine, so "as large as necessary" (a property of the CONTENTS) cannot be expressed by one — and the
smaller fraction made the common case worse, capping at four tiles so a fifth scrolled with most of the
band empty beside it. The panel is now shrink-to-fit with no `width`, capped only by `max-width:
calc(50% - var(--space-1, 4px))`: half the band, less half the band's `gap`. That `- 4px` is not a
fudge — a percentage on a flex item resolves against the container's CONTENT box, so only the 8px gap
has to be paid for, and two panels at a flat 50% would overflow by exactly it. **Measured in real
headless Chromium** against the shipped CSS (jsdom performs no layout, and every claim here is a layout
claim): at 1280px, 1 tile → 104px, 3 → 232px, 6 → 454px, 20 → 628px = 49.7%, the cap, with the row
finally scrolling; two capped panels stop 8px apart. ~8 tiles per side now fit before any scrollbar,
against 4 before. One fact the whole thing rests on and which the harness got wrong first: this repo
declares **no global `box-sizing` reset**, so a tile's `width` is its CONTENT width and its
equally-wide canvas nests exactly — add a `*` border-box reset and a phantom 3px overhang returns a
scrollbar at every tile count. Also fixed here, a regression the disappear-when-empty change had
introduced: `justify-content: space-between` aligns a SINGLE flex item to flex-START, so once an
emptied side's panel unmounted, the lone viewer panel jumped to the LEFT, across README D3's fixed
handedness; `.hud-combat-staging--viewer` now carries `margin-left: auto`.

*(2) "When retreating units there still is the option IN the combat ui to select where to retreat to —
remove that! Retreating should only be happening via the map (drag and drop)."* Two generations of that
option existed — R.1's `[Choose where to retreat]` chooser and R.2's map-pick rewiring of the same
button — and both are deleted, along with everything that served only them: `CombatRetreatPrompt.tsx`/
`.css`, `scene/map/RetreatDestinationMarkers.tsx`, `liveGestures`' two retreat-pick sections (the armed
flag, `beginRetreatDestinationPick`, `submitRetreatDestination`, `submitRetreatClick`,
`submitCombatRetreat`) and `commandBridge.retreatDestinationCandidates`. R.2's own header had described
its goal as putting the destination question on the board *"WITHOUT reintroducing the drag"* — the drag
is exactly what was wanted, so the reason that section existed is the reason it went. **Deleting the
prompt outright would have re-opened the defect R.1 was built to close**: the viewport is a full-screen
modal OVER the map, so a player owed a retreat would face a battle screen that cannot answer it over a
map they cannot reach. So the viewport now steps aside by itself — R.2's own `hud-combat-modal--picking`
hide, unchanged, with its trigger moved from "the player armed a pick" to "the server owes this seat a
`Retreat`". It still **hides and never closes**: `decideRetreat` ends in `concludeBattle` in the same
call, and `useCombatLifecycle`'s terminal latch only fires if `combatStore.open` was `true` at that
instant, so a closed viewport would show the player nothing about how the battle ended. What replaces
the prompt is a `role="status"` notice with no button, nothing focusable, no destination named, mounted
outside the hidden subtree and deliberately `pointer-events: none` so it cannot intercept the map drag
underneath it. The Step-7 cloak-withdrawal flow is untouched — verified, not assumed, and the check
turned up one hidden coupling: `battlePresence` had been reaching the cloak section through the
*retreat* section's import block, and now imports itself.

Measured green bar: **332 files / 7357 tests passing, 269 skipped**; `npx tsc -b` clean, `npm run lint`
silent, `npm run build` exit 0.

## What this project is

`ui-browser` is a **visual + interaction prototype of the main screen** of a digital
*StarCraft: The Board Game* client: one full-screen React-Three-Fiber map + a DOM HUD overlay. It
started as a pure mock — driven entirely by hard-coded fixture data, talking to neither sibling
project — built against the shape of contracts two sibling projects would eventually expose:
`../rulesEngine/` (a pure Java rules engine — `reduce`/`viewFor`/`legalCommands`) and `../server/`
(an HTTP/SSE server wrapping it). **That is no longer the whole story**: `../server/` is now a
real, running, tested service (see `server/docs/design/README.md`), and Hookup Phases 2 and 3
(below) connect this repo to it for real — first the console panel, then the map/HUD itself via a
**live mode**. The mock-driven path still exists and is still the default with no seat connected
(`EngineClient` backed by `MockEngineClient`), byte-identical to before; live mode swaps in a
`SessionEngineClient` over the same seam. Everything renders from the one typed `EngineClient`
interface, mock or live, so the render tree never has to know which it's talking to.

Alongside that mock-driven prototype, **Hookup Phase 2** added `src/console/`: a real-server
console panel that *is* a browser visualization of the separate `../ui-console/` terminal app,
talking to an actual `server/` instance via `ui-console`'s isomorphic core (`sc-console/core`).
It is wired independently of `EngineClient`/`gameStore`/`MockEngineClient` — see
[its section below](#the-console-panel-hookup-phase-2) and
[`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md).

## How to run / verify

```bash
npm install
npm run dev          # Vite dev server
npm run build         # tsc -b && vite build — must be clean (no type errors)
npm run lint           # oxlint — should print nothing on success
npm test                # vitest run — 151 files, 3071 tests, all should pass (measured on
                         # feat/iteration6 after the post-Iteration-6 live-play fixes; the
                         # 144/2897 below was Iteration 6 proper. The +7 files/+174 tests are
                         # `stagingLayout.test.ts` and `cardEnlargeAnchor.test.ts` (new), the
                         # rewritten technology-roster/manifest suites, and the wire-mirror
                         # catch-up — see the post-Iteration-6 paragraph above). Iteration 6's OWN
                         # plan (docs/agents/tasks/iteration6/05-milestones-testing-acceptance.md
                         # §2) recorded a "measured baseline at plan time" of 118 files/2151 tests on
                         # `main` at `493716d` — that baseline was ALREADY STALE when written: the
                         # real state of `main` at plan time was 120 files/2241 tests (the
                         # issue-9/depletion-visibility measurement immediately below), which is what
                         # this file itself already recorded before Iteration 6 started. The
                         # discrepancy is the plan doc measuring `feat/issue9-depletion-visibility`'s
                         # own PRE-merge branch number (119/2220, see the parenthetical at the very
                         # end of this note) rather than `main` post-merge. 24 milestones' worth of
                         # new/extended test files (one wholly-new file per new pure module —
                         # `confirmStore.test.ts`, `commandsArea.test.ts`, `CommandsArea.test.tsx`,
                         # `RetreatPicker.test.tsx`, `retreatPickerStore.test.ts`,
                         # `ConfirmModal.test.tsx`, `technologyArtManifest.test.ts`,
                         # `technologyCost.test.ts`, `cardFundedPurchase.test.ts`,
                         # `strategyPayment.test.ts`, `inPlayCount.test.ts`,
                         # `InventoryReadout.test.tsx`, `buildingsModulesRoster.test.ts`,
                         # `technologyInventory.test.ts`, `inventoryNav.test.ts`,
                         # `dragKindSync.test.ts`, `useDragToken.test.ts` (also covering the
                         # extracted `clickVsDrag.ts`, alongside `placementDrag.test.ts`'s existing
                         # coverage), `buildLayout.test.ts`, plus six new `BuildingModal.*.test.tsx`
                         # split files — among others — see `09-testing.md`
                         # if it narrates the full bridge) plus extensive extension of
                         # `commandBridge.test.ts`/`liveGestures.test.ts` (the `UNIT_DROP_MATCHERS`
                         # cases) land the real 120/2241 → 144/2897 growth. The seat-join branch
                         # measured 118 files/2151
                         # tests; `main`'s pre-seat-join baseline is
                         # 117 files/2130 tests at 5b4b1af; 109 files/1998 tests was the prior
                         # measurement, on feat/iteration5 when this file's own Iteration-5 docs pass,
                         # b706bb3, was written — see the interim-work paragraph above and
                         # 09-testing.md for the 1998→2130 bridge; post-Iteration-4:
                         # z-axis-removal/per-leader-order-marker
                         # (55 files/697 tests), planet/combat-card/resource-card art coverage (57
                         # files/789 tests), then THREE order-marker REGRESSION fixes — wrong-
                         # shaped defend.jpg, a Mengsk-only fallback that broke ownership again,
                         # then a rotation shipped backwards (revealed orders showed the generic
                         # back, face-down orders showed the icon) — landing at 57 files/796 tests
                         # (Phase 3 itself landed at 721 tests); the build overlay
                         # (`src/hud/build/**`) then landed on top, pre-Iteration-4, taking the
                         # suite to 87 files/1369 tests (Iteration 4's measured baseline); its five
                         # commits — art processing, modal coupling, Minerals/staging, parking→map
                         # placement, and the merge that fixed a real id-space bug — land at 96
                         # files/1614 tests. Iteration 5's own streams (the console panel's M10/M11
                         # catch-up — the fifth editor `ResolutionEditor.tsx`, two new Overview
                         # screens; B1-B5's live-defect fixes; right-drag camera rotation, `src/scene/
                         # lib/orbit.ts` new; the Build overlay step-flow rework, `src/live/
                         # buildStepFlow.ts`/`src/hud/build/moduleBaseFrontCrop.ts`/
                         # `moduleMarkerIcons.ts` new) plus interim fixes merged in between (join
                         # handoff, build-payment/parking follow-ups) add 6 wholly-new test files
                         # (`refreshPolicy.test.ts`, `resolutionSteps.test.ts`, `orbit.test.ts`,
                         # `buildStepFlow.test.ts`, `moduleBaseFrontCrop.test.ts`,
                         # `moduleMarkerIcons.test.ts`) and extend roughly 20 more (incl.
                         # `areas.test.ts` for B1, `menuNav.test.ts`/`screenBuilders.test.ts`/
                         # `screenSelection.test.ts`/`contextBanner.test.ts`, `commandBridge.test.ts`,
                         # `liveGestures.test.ts`) — landing at 109 files/1998 tests, this file's
                         # own prior measurement (see 09-testing.md / 10-known-limitations.md).
                         # Interim fixes since then (three more live-defect fixes and two
                         # render-timing fixes on the SAME feat/iteration5 branch after this file's
                         # own docs pass, a labels fix, the event feed re-keyed on the game, an
                         # order-reveal regression fix, and a new legalcmd Overview screen +
                         # Bugreport tab — see this file's interim-work paragraph above and
                         # 09-testing.md) land at 117 files/2130 tests. The seat-joining fix
                         # (PR #11 — see the interim-work paragraph above and 11-console-panel.md
                         # §11.16) then adds one wholly-new test file (`seatInputParse.test.ts`)
                         # plus `connectSubmit.test.ts`/`sessionActions.test.ts` extended, landing
                         # at 118 files/2151 tests. Issue sc-boardgame/ui-browser#9's fix (see the
                         # top-of-file paragraph) took that to 119 files/2204 tests (PR #10,
                         # `fix/issue9-special-build-discount`) and on to the measured
                         # **120 files/2241 tests** above (PR #13,
                         # `feat/issue9-depletion-visibility`) — one wholly-new test file per PR
                         # (`paymentEditorHint.test.ts`, `paymentClassification.test.ts`) plus
                         # roughly a dozen extended; see 08-deviations.md / 09-testing.md. (Both
                         # issue-9 PRs forked before #11 merged, so their own branch measurements
                         # were 118/2183 and 119/2220 — 21 tests lower.)
```

Toolchain (from `package.json`, `"version": "0.0.0"`, no `engines` pin): React 19.2, `three` 0.185,
`@react-three/fiber` 9.6, `@react-three/drei` 10.7, `zustand` 5.0, TypeScript ~6.0, Vite 8.1,
Vitest 4.1, oxlint 1.71. "Green" = `npm run build` exits 0, `npm run lint` prints nothing, `npm test`
reports all passing.

## Folder map

```
src/
  App.tsx                 — composes EngineProvider → MapViewport + HudOverlay. The whole tree.
  main.tsx, index.css      — entry + global layout/chrome CSS custom properties (--rail-w etc.)

  join/                   — [interim work, NEW, independent of console/live] the manager's `/join`
                             connection handoff — see
                             [ui-design/11-console-panel.md](./ui-design/11-console-panel.md) §11.14
    joinHandoff.ts            — PURE: parses/validates the `#b=<base64url baseUrl>&t=<token>&
                             p=<playerId>` fragment, `mergeJoinHandoff` into `ConsoleConnection`
                             (seats belong to a baseUrl: a different game drops them, the same game
                             keeps them — hotseat)
    consumeJoin.ts             — the one-shot effect: parse → persist → strip the fragment via
                             `history.replaceState`, in a `finally` so the token never survives a
                             thrown error
    bootstrap.ts                — binds `consumeJoin` to real `location`/`localStorage`/`history`
                             and runs it at MODULE-EVALUATION TIME, imported before `./App` in
                             `main.tsx` — load-bearing ordering, guarded by `entryOrder.test.ts`
    JoinFailed.tsx, JoinFailed.css — rendered instead of the app when the fragment is absent/malformed
    consumeJoin.test.ts, joinHandoff.test.ts, entryOrder.test.ts — all pure/DOM-free

  platform/               — [PLATFORM] pure capability/policy modules about the BROWSER, not the
                             game. Each is a predicate over feature-detected inputs; the render-
                             nothing component that feeds it real ones lives in `hud/`. No module
                             here sniffs a user agent. See
                             [ui-design/17-platform-input.md](./ui-design/17-platform-input.md)
    contextMenuPolicy.ts     — PURE: which `contextmenu` events the app cancels (everything inside
                             `#app-root` except `.console-panel` and editable fields). This is the
                             ANDROID half of "no long-press menu": `-webkit-touch-callout` is a
                             WebKit-only property, so Blink needs the event cancelled instead.
                             Driven by `hud/ContextMenuSuppressor.tsx`
    orientationLock.ts        — PURE: whether to ask for the real `screen.orientation.lock` and
                             whether to show the rotate-me gate — driven by `hud/OrientationGate.tsx`
    mobilePwa.ts               — PURE: fullscreen/standalone capability probes — driven by
                             `hud/FullscreenGesture.tsx`
    runtimeConfig.ts            — PURE: the operator-set `public/config.js` globals

  assets/                 — [ASSETS] the shipped-pixel budget table. PURE data + predicates, imported
                             by BOTH `scripts/prep-derivatives.mjs` (which resizes) and
                             `hud/common/cardSrcSet.ts` (which writes the srcset), so the two can
                             never name different files. See
                             [ui-design/18-gpu-budget.md](./ui-design/18-gpu-budget.md) §18.5
    assetBudgets.ts          — per-family max shipped pixels, derived from each surface's own
                             maximum display size; the card variant widths

  engine/                 — [ENGINE SEAM] contract layer; the only thing the rest of the app
                             should treat as "the server"
    types.ts                — hand-authored PlayerView/Catalog subset, branded ids
    engineClient.ts          — EngineClient interface (getView/getCatalog/subscribeEvents/
                                getLegalCommands/sendCommand)
    mockClient.ts             — MockEngineClient, the only impl; reads fixtures/
    EngineProvider.tsx         — the ONE place MockEngineClient is constructed + seeds gameStore
    EngineContext.ts, useEngine.ts — plumbing to read the client elsewhere
    eventCardGrid.ts          — sprite-sheet cell math for the event-card sheet — UNUSED dead code
                                 as of Iteration 2 (the sheet it sliced was retired upstream; event
                                 cards are now individual files, see fixtures/catalog.ts)
    fixtures/                 — hand-authored mock PlayerView (playerView.ts) + Catalog (catalog.ts)
      planetManifest.ts         — [Iter. 2] typed table: planet id -> {directions, areaCount},
                                   hand-verified against on-disk marker filenames (the source of
                                   truth for both — see fixtures.test.ts / planetManifest.test.ts)

  state/                  — [STATE] zustand stores, no middleware
    gameStore.ts             — server-owned snapshot (players/planets/hand/etc); seed() + moveUnitGroup()
    uiStore.ts                — client-local interaction state (focus, hover, drag, drop registry);
                                 [Iter. 4, item 5] `DropTarget` gained optional `planetId`/
                                 `areaIndex` fields (see the frozen-contracts section below);
                                 [Iter. 4, item 1] gained the resource-modal open/ownership trio
                                 (`resourceModalOpen`/`resourceModalOpenedByBuild`/
                                 `openResourceModal`/`closeResourceModal`/
                                 `closeResourceModalIfBuildOwned`)
    palette.ts                 — PLAYER_COLORS + playerColor()/raceColor() — the one color source
    placementStore.ts           — [Iter. 4, item 5, NEW] the parking→map placement gesture's state:
                                 zustand `drag`/`pending` (discrete, mount/unmount-frequency) PLUS a
                                 module-level ground ref (`setPlacementGround`/`getPlacementGround`,
                                 OUTSIDE zustand — written every `pointermove`, read in `useFrame`,
                                 per the repo's no-`setState`-in-`useFrame`/per-pointermove rule).
                                 Lives in `state/` (not `hud/` or `live/`) because both `scene/**`
                                 and `hud/**` need it and there is no established `hud ↔ scene` edge
                                 — the same reason `uiStore`'s `DropTarget` mirror exists there.
                                 `PendingUnit`s are removed the moment their `BuildUnit` submit
                                 RESOLVES, not when the re-seed is observed to contain the new unit
                                 — a documented one-frame gap, see 10-known-limitations.md
    buildStagingStore.ts          — [Iter. 4, item 4, NEW] the client-local, uncommitted build-
                                 PAYMENT staging map (ui resource-card id → staged worker count);
                                 thin zustand wrapper over the pure `buildStaging.ts` reducer. Must
                                 NOT touch `gameStore` — mutated only by the resource modal's new
                                 `'staging'` mode, never `gameStore.placeWorkerOnResource`
    buildStaging.ts                — [Iter. 4, NEW] pure `stageWorker(staged, cardId, delta)` —
                                 clamped at 0, NO upper clamp (the server validates the payment;
                                 see resourceLabels.ts's neighbor doc comment and hookup guide §3.1).
                                 [sc-boardgame/ui-browser#9] the module header's old "no capacity
                                 field exists client-side" premise was stale — projectView.ts has
                                 mapped `value: def.capacity` all along — corrected; the reason to
                                 still not clamp is now the real one (staging past capacity is a
                                 LEGAL, consequential force-mine up to two steps over, not always
                                 illegal — see resourceModalPolicy.ts/paymentClassification.ts above)
    confirmStore.ts               — [Iter. 6, Stream G, NEW] the reusable confirm-dialog request
                                 mailbox: `requestConfirm({title, detail?, confirmLabel?,
                                 denyLabel?})` returns a Promise resolving true/false, never a stored
                                 callback; one request at a time (a second call while one is pending
                                 resolves false immediately, the first untouched); Escape/×/unmount
                                 all resolve false (deny is the safe default). Lives in `state/`, not
                                 `hud/`, so a `live/**` caller (destroy, doc 08) can open the
                                 `hud/common/ConfirmModal.tsx` it backs without either side crossing
                                 the live→hud import boundary — the same store-in-state/component-in-
                                 hud split `placementStore.ts` already established. Knows nothing
                                 about *what* is being confirmed — see
                                 [ui-element-hookup-guide.md](../ui-element-hookup-guide.md) §1.6

  scene/                  — [SCENE] everything inside the one <Canvas>
    MapViewport.tsx           — the <Canvas>; Scene.tsx — camera/lights/layers
    constants.ts               — FROZEN: world scale, direction→OBJ map, camera, chrome colors
    sceneConstants.ts           — scene-local: pan/zoom feel, thresholds, token sizes, debug flags
                                   ([Iter. 3] BASE_MARKER_* removed; ORDER_HEX_LOCAL/
                                   ORDER_MARKER_SCALE/UNIT_TOKEN_SIZE retuned; ROUTE_MARKER_RADIUS/
                                   _HEIGHT/_COLOR added; Z_AXIS_STUB_FRAC removed; [live-testing bug
                                   fix] the four Z_AXIS_*/STUB_BRIDGE_HALF_WIDTH constants Iter. 3/
                                   3.1 added there are gone too — the z-axis marker render path
                                   they served was removed entirely, see map/ below)
    camera/                    — CameraRig (mounts PerspectiveCamera), cameraController.ts
                                  (imperative pan/zoom/focus/rotate, refs not state),
                                  CameraControlProvider. [Iter. 5, doc 08] azimuth (compass
                                  direction) is now user-controlled via rotateBy/resetView; tilt
                                  (CAMERA_TILT_DEG) and dolly distance behavior are unchanged —
                                  see cameraController.ts's header for the fixed-angle contract as
                                  it now reads.
    controls/                   — usePanZoom.ts (drag-pan/wheel-zoom/right-drag-rotate),
                                   useDragToken.ts (token DnD, [Iter. 3] origin-anchor resolution
                                   generalized for 'routeMarker' drags via drag.fromRoute). [Iter.
                                   5, doc 08] usePanZoom.ts also installs a right-button
                                   (button===2) drag-to-orbit listener + contextmenu suppression
                                   directly on gl.domElement (not an R3F prop — some meshes above
                                   GroundPlane stop propagation on pointerdown for any button).
                                   [Iter. 6, Stream A/F] useDragToken.ts's pointer-up gained the
                                   three-way unit-drop split: a legal-target release commits as
                                   before, a near-zero-movement release opens the entity chooser
                                   (`handleUnitEntityClick`, doc 08) via `clickVsDrag.ts`'s shared
                                   threshold, and a genuine miss now calls the new
                                   `reportUnitDropMiss` (A2's honest toast) instead of silently
                                   snapping back — a drop back on the drag's own starting area is
                                   still a no-op, deliberately excluded from the miss report (doc 02
                                   §3.2.1); new colocated `useDragToken.test.ts` pins all three
                                   branches
    lib/orbit.ts                — [Iter. 5, NEW] pure azimuth math (wrapAzimuth, rotateOffsetDir,
                                   azimuthDelta), unit-tested without a live camera/pointer.
    map/                        — PlanetsLayer/Planet (OBJ load+texture, no more client-drawn name
                                   label as of Iter. 2, no more <BaseMarker/> as of Iter. 3),
                                   useWorldModel.ts (split+cache), ownerColor.ts, DragLayer.tsx
                                   ([Iter. 3] switch(drag.kind) — floating UnitChip or
                                   RouteMarkerToken), ConnectionsLayer.tsx (debug, off)
    map/areas.ts                 — [Iter. 2] artToLocal transform (x=u, z=-v) + areaSnappoints
                                    (2/3/4-area centroids); [Iter. 3] CENTROIDS[3] raised; [Iter. 4,
                                    item 5, NEW] worldToPlanetLocal(ground, world, rotationY) — the
                                    exact inverse of the world+rotationY transform, unit-tested for
                                    all four rotations; shared by AreaMarkers' unit-group drop
                                    (existing) and PendingUnitTokens' render-time world→local
                                    conversion (new) so there is one implementation, not two;
                                    [Iter. 5, B1, 07-live-defects.md] `CENTROIDS[4]` indices 2/3
                                    were transposed against the printed board's clockwise
                                    convention (a data error in the table, not a transform bug —
                                    `artToLocal`/`worldToPlanetLocal` were untouched); fixed, and
                                    the doc comment now states "clockwise from top-left" so the
                                    convention doesn't get re-broken. Every area-targeted command
                                    inherited the fix (`MoveUnit`/`TransportUnit`'s
                                    `destAreaIndex`, `BuildUnit`/`BuildBase`'s `areaIndex`, Setup's
                                    `PlaceBase`, the parking→map placement, M11's
                                    `GainUnitsChoice` destination) — one table, one fix
    map/routes.ts                 — [Iter. 2] routeSnappoints — world-space midpoint per real
                                    connection; [Iter. 3] routeMarkerWorldPosition (pure lookup);
                                    [live-testing bug fix] a marker whose routeId doesn't resolve
                                    to a normal-route snap (e.g. a z-axis one) already degrades to
                                    "render nothing" via this function's null return — no change
                                    needed here when the z-axis marker was removed (see map/tokens/)
    map/AreaMarkers.tsx             — [Iter. 2] per-area anchor ring + per-area DropTarget registration
                                     (registers the target's `planetId`/`areaIndex`, [Iter. 4, item
                                     5]); `accepts`/`onDrop` still branch on `payload.kind` between
                                     unit-group and 'buildUnit' drops, unchanged in shape by
                                     Iteration 4 — the parking→map placement does NOT go through
                                     this `onDrop` at all (see 08-deviations.md)
    map/BuildPlacementLayer.tsx        — [Iter. 4, item 5, NEW] the in-flight parking→map placement,
                                     rendered as the REAL unit model on the board — a `<UnitModel>`
                                     positioned every frame from `placementStore`'s ground ref, same
                                     shape as `DragLayer`'s floating token but driven by a DOM
                                     pointer stream (the drag starts inside a `position:fixed` modal,
                                     so the map canvas never sees the pointer). Mounted in
                                     `Scene.tsx` beside `<DragLayer/>`
    map/tokens/PendingUnitTokens.tsx     — [Iter. 4, item 5, NEW] one provisional token per
                                     `placementStore.pending` entry, world→planet-local via
                                     `worldToPlanetLocal` (above); visually distinct (emissive) so a
                                     not-yet-confirmed placement never reads as a committed unit
    map/RouteMarkers.tsx             — [Iter. 2] world-space route-midpoint anchors (sibling of
                                       PlanetsLayer); [Iter. 3] registers a 'routeMarker' DropTarget
                                       per snap + renders draggable RouteMarkerToken placeholders
    map/tokens/                       — OrderSlots (OrderMarkerStack — exact stacked pile; [Iter.
                                        2.1] the real textured `hexagon.obj` model + order-kind
                                        JPGs, no longer an owner-tinted primitive; [live-testing bug
                                        fix] texture set now picked PER SLOT by that order's owner's
                                        leader, not always Arcturus Mengsk's — see
                                        orderMarkerAssets.ts below; [regression fix #2] every
                                        marker's MESH rotates 180° about Z for exactly ONE of
                                        {revealed, face-down} (NOT X, which flips this scene's
                                        screen-vertical axis and renders upside-down; caught from
                                        real play and corrected) so hexagon.obj's OTHER cap shows
                                        instead, rather than either a wrong-shaped `defend.jpg`
                                        [regression #1] or a shared Mengsk-only `specialorder.jpg`
                                        [regression #2's first, ownership-breaking attempt]; [
                                        regression fix #3] WHICH kind gets rotated was shipped
                                        backwards — revealed orders showed the generic back,
                                        face-down orders showed the icon (confirmed by an actual
                                        headless-Chromium screenshot of the running app, not
                                        re-derived UV math) — orderMarkerRotationZ() now encodes
                                        the screenshot-verified direction: rotated for revealed
                                        kinds (shows the icon), unrotated for 'unknown' (shows the
                                        back)), orderMarkerAssets.ts — [live-testing bug fix, NEW]
                                        pure `orderMarkerLeaderSlug` (owner.heroArt -> leader
                                        slug) / `orderMarkerArt` (leader, kind -> public path) /
                                        `isOrderMarkerFaceDown` / `orderMarkerRotationZ` [
                                        regression fix #3, NEW] (kind -> mesh Z rotation,
                                        screenshot-verified); 'unknown' (face-down, ALL orders in
                                        live mode) maps to that SAME leader's own
                                        `build.jpg` (`ORDER_MARKER_BACK_SOURCE_KIND`) — no separate
                                        asset, its other hex-cap already IS the generic leader-
                                        colored back (confirmed pixel-identical to mobilize/
                                        research within a leader via `magick compare`), UnitGroupTokens/
                                        UnitChip (each group at its OWN area's centroid via the
                                        real `UnitGroup.areaIndex` field, [Iter. 2.1] — no longer
                                        round-robin display; [Iter. 3] multiple groups in one area
                                        use clusterOffsets' die-pip layout, not rowOffsets),
                                        layout.ts (orderStackY — rowOffsets removed [Iter. 3], see
                                        clusterLayout.ts below), clusterLayout.ts — [Iter. 3, NEW]
                                        clusterOffsets(n, step): pure die-pip layout (1-6 explicit,
                                        7+ grid fallback), RouteMarkerToken.tsx — [Iter. 3, NEW]
                                        draggable placeholder mesh shared by RouteMarkers.tsx (real
                                        routes) — [live-testing bug fix] ZAxisMarker.tsx (the other
                                        former consumer) is DELETED entirely, along with map/zAxis.ts
                                        (zAxisMarkerTransform/zAxisSnappoints/zAxisHalfDiscUVs) — see
                                        [`10-known-limitations.md`](./ui-design/10-known-limitations.md)
    dnd/                          — registry.ts, hitTest.ts, types.ts — the DropTarget abstraction
                                     ([Iter. 3] DragKind gained 'routeMarker'; [Hookup Phase 3]
                                     gained 'buildUnit'; [Iter. 4, item 5] `DropTarget` gained
                                     optional `planetId`/`areaIndex` — see the frozen-contracts
                                     section below — `registry.ts` mirrors them into `uiStore.ts`'s
                                     three-independent `DropTarget` on registration); [Iter. 6,
                                     Stream F, NEW] clickVsDrag.ts — the shared click-vs-drag
                                     screen-pixel threshold (`DRAG_THRESHOLD_PX = 4`,
                                     `isClickNotDrag`), extracted from `hud/build/placementDrag.ts`'s
                                     own prior copy so `scene/controls/useDragToken.ts` can reuse the
                                     identical predicate for the unit-token pointer-up three-way
                                     split (commit / click-opens-chooser / drag-missed-so-toast, doc
                                     08 §4.1) without crossing the forbidden `scene → hud` edge;
                                     `placementDrag.ts` now re-exports from here instead of declaring
                                     a second copy
    lib/                          — pure, three-independent math: ground.ts, mapBounds.ts, panZoom.ts
    PlayBoundary.tsx              — in-scene frame, present but DISABLED (see hud/PlayBoundary.tsx)
    GroundPlane.tsx                — invisible y=0 raycast target for pan + drop

  hud/                    — [HUD] the DOM overlay (pointer-events:none container; panels opt back in)
    HudOverlay.tsx            — composes PlayBoundary + PopLayerProvider(TopBar/LeftRail/BottomBar) —
                                 [Iter. 3.1] ResourceSummaryPanel is NO LONGER rendered here; it moved
                                 INSIDE BottomBar (see below), reversing [Iter. 3]'s choice to make it
                                 a fixed top-of-map overlay sibling of BottomBar; CardHand is back
                                 INSIDE BottomBar as of [Iter. 2.1] (it was briefly a fixed overlay
                                 sibling here too, in Iter. 2 only)
    PlayBoundary.tsx           — ACTIVE: CSS-fixed green frame
    top/TopBar.tsx              — phase strip + menu (no-op popover)
    left/LeftRail.tsx, PlayerCard.tsx — opponent cards (excludes local player). [Iter. 16]
                                  `PlayerCard` REPLACES `PlayerOverviewCard.tsx` (deleted) and, via
                                  `bottom/LocalPlayerCard.tsx`, `bottom/FactionPanel.tsx` (deleted)
                                  — one card, two placements, see the Iteration 16 paragraph above.
                                  Siblings: `playerCardModel.ts` (module grid + buildings column),
                                  `playerCardArt.ts` (asset paths + measured sprite rects).
    bottom/                       — BottomBar (7 segments: FactionPanel, BuildableUnits,
                                     ModuleSlots, ResourceSummaryPanel, EventCardsInPlay, CardHand,
                                     DrawDiscardPiles — CardHand rejoined the row in [Iter. 2.1],
                                     ResourceSummaryPanel joined it in [Iter. 3.1], then moved to the
                                     LEFT of EventCardsInPlay in a 3.1 follow-up)
    bottom/CardHand.tsx            — [Iter. 2.1, reworked again] compact inline hand — back inside
                                      BottomBar's right cluster (between EventCardsInPlay and
                                      DrawDiscardPiles), heavily overlapped at rest/hover; enlarging
                                      is now a persistent CLICK (uiStore.selectedCardId +
                                      `<Card forceEnlarged>`), not hover. The Iter. 2 MTG-Arena
                                      always-revealed overlay model is retired. [Iter. 3, D2] the
                                      outer `.hud-hand` slot is now FIXED-width (rest step only, via
                                      handLayout's `handContainerWidth`) with `overflow: visible`, so
                                      hover-spread no longer reflows EventCardsInPlay/DrawDiscardPiles
                                      [Hand-discard hookup] the hand is now also the EDITOR for
                                      Regrouping Step 9: while `live/handDiscard.ts` reports a discard
                                      owed, a click PICKS the card for the pile (marked with
                                      `.hud-hand__card--discard-picked` + `aria-pressed`) instead of
                                      opening the prominent display, and the Commands bar's
                                      `DiscardHandCardsRow` commits. Additive and live-gated at the
                                      click handler — in mock mode, and whenever no discard is owed,
                                      every path is byte-identical to the above (pinned by
                                      CardHand.discard.test.tsx's own regression cases). Two documented
                                      divergences while the step is open: the touch `pointerType`
                                      gate is bypassed (picking cannot be desktop-only) and an open
                                      prominent display is dismissed on the step's opening edge
                                      (click is rebound, so it would have no in-hand dismissal left)
    bottom/ResourceSummaryPanel.tsx — [Iter. 3, renamed+rewritten from ResourceCards.tsx] compact
                                      4-field summary (unavailable workers / worker pool / crystal /
                                      gas); [Iter. 3.1, item 1] now mounted INLINE inside BottomBar
                                      (was a fixed top-of-play-area overlay), to the LEFT of
                                      EventCardsInPlay (3.1 follow-up) with fields RESTACKED vertically
                                      (worker-pool strip on top, crystal/gas row below —
                                      flex-direction: column); the duplicate "MODULES" placeholder stub
                                      is REMOVED; [Iter. 3.1, item 3] unavailableWorkerYOffsetPx nudges
                                      the "Unavailable Workers" number lower than "Worker Pool"; single
                                      click target opening <Modal><ResourceModal/></Modal>; see resourceLayout.ts;
                                      [sc-boardgame/ui-browser#9] each of the crystal/gas fields now
                                      shows a per-type worst-depletion badge (resourceLayout.ts's
                                      worstDepletionOfType, reduced over the player's own real cards
                                      of that type — additive, nothing renders when none are depleted)
    bottom/ResourceModal.tsx        — [Iter. 3, NEW] the resource cards in detail (reuses
                                      groupResources/stackOffset) + a worker-pool region; workers
                                      drag onto per-card snappoints via the common/dnd/* DOM DnD,
                                      calling gameStore.placeWorkerOnResource; [Iter. 3.1, item 6]
                                      per-card value overlay removed, default-resource crystal/gas
                                      column headers added (catalog.resourceHeaders), each card's
                                      snap target + worker badge moved to a top-left anchor so
                                      stacked/covered cards stay reachable; [3.1 follow-up] the two
                                      default headers are themselves worker drop targets, backed by
                                      `default-crystal`/`default-gas` ResourceCardState (isDefault:true,
                                      filtered out of the per-planet grid) via the unchanged
                                      placeWorkerOnResource reducer + shared CardSnapOverlay;
                                      [sc-boardgame/ui-browser#9] CardSnapOverlay now takes the WHOLE
                                      card (not scattered id/type/value/workersPlaced fields) and
                                      renders, in every mode, a depletion badge
                                      (resourceLayout.ts's depletionLabel) when the card's own
                                      depletionState isn't NONE, plus, in 'staging' mode only, a
                                      force-mine consequence line (live/paymentClassification.ts's
                                      classifyStaging, bridging the core's classifyPayment, +
                                      resourceModalPolicy.ts's stagingForceMineHint/
                                      isSevereForceMineOutcome) — surfaced, never enforced (see
                                      state/buildStaging.ts below)
    bottom/resourceLayout.ts          — [Iter. 2] groupResources (per-planet crystal/gas grouping),
                                        stackOffset, STRIP_HEIGHT_PX (per-type, measured-aspect-derived)
                                        — now used by ResourceModal only; [Iter. 3, NEW] the compact
                                        panel's own field-geometry helpers: workerPoolHeightPx,
                                        resourceFieldHeightPx, workerPoolHalfCenters,
                                        RESOURCE_FIELD_ANCHORS; [sc-boardgame/ui-browser#9, NEW]
                                        worstDepletionOfType (severity-ranked reduction over a
                                        type's real, non-default cards) + depletionLabel
                                        (ResourceDepletionState -> short label, undefined for NONE)
    bottom/resourceModalPolicy.ts     — [Hookup Phase 3, NEW] the resource modal's live-mode/
                                        build-overlay DnD gate (mock/staging/readonly — see
                                        13-build-modal.md); [sc-boardgame/ui-browser#9, NEW]
                                        stagingForceMineHint (outcome -> the per-card 'staging'-mode
                                        text) + isSevereForceMineOutcome (DOUBLE_FORCE_MINE_FULL_DEPLETE/
                                        ILLEGAL -> true, drives the red-vs-amber styling)
    bottom/TechnologiesInPlay.tsx (+ .css) — [Iter. 6, Stream H3, NEW] the bottom bar's read-only
                                        technology-in-play strip, sitting beside
                                        `<EventCardsInPlay>` — display + hover-enlarge via `<Card>`
                                        only, a new sibling component rather than widening
                                        `EventCardsInPlay` (the two lists have unrelated semantics).
                                        Renders `localPlayer.playAreaTechnologies` verbatim, never
                                        inspecting a technology's outcome to decide inclusion — that
                                        is a purely server-side fact (doc 10 §9.1)
    common/                        — Card.tsx + useCardImage.ts (THE card model — preview/enlarge/
                                      load, reused everywhere; Card gained an additive
                                      `enlargeOnHover?` prop [Iter. 2] and a `forceEnlarged?` prop
                                      [Iter. 2.1] for CardHand's persistent click-enlarge; [Iter. 3,
                                      D1] `ENLARGED_LIFT_FRACTION = 0.35` lifted the enlarged overlay
                                      higher on both triggers, but was visibly ineffective; [Iter.
                                      3.1, D2] replaced by `ENLARGED_TOP_ANCHOR_FRACTION = 1`, which
                                      feeds `window.innerHeight` as `liftPx` — reliably pins the
                                      enlarged overlay to the TOP viewport margin instead of a
                                      card-height-relative nudge), CardBack,
                                      cardGeometry.ts (aspect ratio), cardSizes.ts ([Iter. 2]
                                      CARD_W_INPLAY=72, CARD_W_DRAW_DISCARD=68), cardPosition.ts
                                      (computeEnlargedPosition's `liftPx` param, added [Iter. 3, D1],
                                      now fed a viewport-scaled magnitude by Card.tsx [Iter. 3.1]),
                                      handLayout.ts (rewritten [Iter. 2] as a count-driven fan +
                                      reachability invariant, then rewritten AGAIN [Iter. 2.1] as a
                                      much simpler compact-inline-fan `handRestStep`/`handHoverStep`
                                      — the reachability invariant is gone; [Iter. 3, D2] gained
                                      `handContainerWidth`, rest-step-only), loadQueue.ts,
                                      PopLayer.tsx (shared z-40 portal target — CardHand stopped
                                      using it in [Iter. 2], then went back to using it in
                                      [Iter. 2.1] via `forceEnlarged`; [Iter. 3] Modal.tsx also
                                      portals into this same node), FactionBadge (gained
                                      `imageSrc?`, [Iter. 2]), TokenChip, SlotBox, IconStub,
                                      opponents.ts, initials.ts
    common/Modal.tsx                — [Iter. 3, NEW] generic reusable overlay (portals into the
                                       shared pop layer; default placement ~80vh×25vw far-left/
                                       far-top via --modal-* CSS vars) — ZERO resource-specific code,
                                       first consumed by ResourceSummaryPanel/ResourceModal
    common/ConfirmModal.tsx (+ .css) — [Iter. 6, Stream G, NEW] the reusable centred red/dotted
                                       confirm dialog (Confirm/Deny), a `<Modal>` consumer mounted
                                       once/unconditionally and driven entirely by
                                       `state/confirmStore.ts`'s mailbox — the reference pattern for
                                       "a Modal consumer that must be openable from `live/**`" (which
                                       may not import `hud/**` at all): split the REQUEST (the
                                       zustand store, in `state/`) from the RENDERING (this
                                       component, in `hud/common/`), so `live/**` reaches it through
                                       the allowed `live → state` edge instead of building a second
                                       bespoke popover the way `CommandChooser` had to — see
                                       [ui-element-hookup-guide.md](../ui-element-hookup-guide.md)
                                       §1.6. `--confirm-danger` is its one new design token (doc 09
                                       §4). First (and, as of this writing, only) consumer: entity-
                                       click destroy (doc 08)
    common/dnd/{useDomDrag,snapRegistry}.ts — [Iter. 3, NEW] reusable DOM drag-and-drop-with-
                                       snappoints — the DOM sibling of scene/dnd/*; continuous
                                       pointer position via refs/CSS transform, not per-frame
                                       setState; snapRegistry's pure nearestSnap is unit-tested

  build/                  — [pre-Iteration-4, then wired to a real command BY Iteration 4] the
                             Build overlay: a bottom-bar Build button opens a coordinated pair of
                             modals (Building modal + Parking-space modal); see
                             [ui-design/13-build-modal.md](./ui-design/13-build-modal.md).
                             [Iteration 6] the overlay stops being Build-only — its page cursor
                             widened to `OverlayPage` (`BuildPage`'s three pages + a Technology page
                             + Industrial Strategy's payment page, doc 10 §2), Parking Space was
                             renamed **Staging** (a mechanical rename, Stream J1), and the bottom-bar
                             button/right-hand modal is now a browsable 3-page **Inventory**
                             (Units / Buildings & Modules / Technology, Stream J) rather than a
                             build-order-only surface — see
                             [ui-design/13-build-modal.md](./ui-design/13-build-modal.md) §13.13
                             onward and [ui-design/12-live-map.md](./ui-design/12-live-map.md)
                             §12.4.7 for the bridge side
    BuildOverlay.tsx           — the mount point; [Iter. 4, item 1] its own mount/unmount effect
                                  now also opens/closes the resource detail modal in lockstep
                                  (`uiStore.openResourceModal('build')` /
                                  `closeResourceModalIfBuildOwned`) and clears
                                  `buildStagingStore`/`placementStore.pending` on unmount
    buildStore.ts               — zustand cart (`open`, `selectedTrackIndex`, `items`); [Iter. 4]
                                  gained `restoreItem` for the placement-rejection rollback
    buildComposition.ts, buildCost.ts — pure cart math (immutable mutators, cost summing),
                                  untouched by Iteration 4
    buildLayout.ts                — [Iter. 4, item 1, NEW] the three-modal placement constants that
                                  tile Resources/Parking/Build without overlap, leaving a
                                  contiguous map band for Stream D's drop. [Iter. 6, Stream D, M6]
                                  `RESOURCE_BUILD_PLACEMENT`/`INVENTORY_PLACEMENT` stopped using a
                                  flat guessed height and now anchor their bottom edge to the
                                  bar-aware `--hud-safe-bottom` var so they can never overlap the
                                  bottom bar. [Iter. 6, Stream J2, M19] the three-panel re-tile:
                                  Resources narrows to its actual two-column content width
                                  (`RESOURCES_FIXED_PX`, a `calc()`, not a guessed vw), Staging
                                  shortens (42vh→30vh) and moves left flush against Resources, and
                                  the renamed `INVENTORY_PLACEMENT` (aliased from the deprecated
                                  `BUILDING_PLACEMENT`) widens to take the remaining space via
                                  `width: 'auto'`. New pure `stagingRectPx`/`inventoryLeftEdgePx`/
                                  `mapDropBandPx` band-geometry helpers let `buildLayout.test.ts` pin
                                  the free map-drop band's size by calculation, not a screenshot
    BuildingModal.tsx, StagingModal.tsx, StagingCanvas.tsx — [renamed from ParkingSpaceModal.tsx/
                                  ParkingCanvas.tsx, Iter. 6, Stream J1, M18 — a pure, isolated rename
                                  commit, zero behaviour change: also `parkingDropTarget.ts` →
                                  `stagingDropTarget.ts`, `parkingDraggability.ts` →
                                  `stagingDraggability.ts`, the `'toParking'` → `'toStaging'` drag
                                  discriminator, every `parking-modal__*` class] the modals' content;
                                  [Iter. 4] track tabs + worker/transport tiles now render the
                                  PROCESSED front-face-only icons (below), not the raw two-sided
                                  scans; `StagingCanvas`/`StagingModal` thread a `leaderSlug`
                                  for real marker art and drive the staging→map drag;
                                  [sc-boardgame/ui-browser#9] `BuildingModal` renders a one-line
                                  special-Build-order note (special vs. discount-already-used
                                  wording) when `live/liveReact.ts`'s `useBuildSpecialOrderInfo`
                                  (backed by `live/buildStepFlow.ts`'s `buildSpecialOrderInfo`, same
                                  own-order-only guard as `useBuildPage`) says the open `BuildFrame`
                                  is special — additive, absent entirely for an ordinary order.
                                  [Iteration 6] `BuildingModal.tsx` also now renders, off the same
                                  `OverlayPage`-derived page: the Technology page (Stream H2, cart +
                                  cost + `PurchaseTechnology` submit), the Industrial Strategy page
                                  (Stream I-a) and the card-funded discounted-purchase page (Stream
                                  I-b), and — off a SEPARATE, locally-reconciled `InventoryPage` —
                                  the three Inventory pages (Units/Buildings & Modules/Technology,
                                  Stream J); see `inventoryNav.ts` below for how the two page
                                  cursors (one engine-derived, one locally browsable) coexist
    ImageTile.tsx                 — [Iter. 4, NEW] a plain draggable `<img>` tile (worker/transport
                                  flat purchases) — the DOM sibling of `ModelTile`, which still
                                  renders actual units (a mini `<Canvas>` per tile)
    buildModels.tsx                — `ModelView`, the one place a build-thing resolves to a mesh
                                  FOR THE PARKING-SPACE/BUILDING-MODAL RENDERING specifically;
                                  [Iter. 4] worker renders the real processed icon as a flat
                                  alpha-keyed quad (`WorkerMarker`, replacing a `.obj` model plus the
                                  `WORKER_MODEL_SCALE` fudge), transport reuses the map's own
                                  textured `RouteMarkerToken` (replacing a solid-color coin); THIS is
                                  also A point a unit's wire id is stripped to the bare
                                  model-registry id (`wireUnitTypeToDefId`) — see the frozen-
                                  contracts note below on the id-space bug this fixed. **Correction
                                  (interim fix, `51f4e76`): this was not the ONLY such point** — the
                                  on-map `BuildPlacementLayer.tsx`/`tokens/PendingUnitTokens.tsx`
                                  (§13.8) each did their own unstripped lookup and silently rendered
                                  the race's DEFAULT unit for any dragged unit; both now go through
                                  a shared `scene/map/tokens/unitModelFor(unitDefId, race)` instead
                                  — see [`ui-design/13-build-modal.md`](./ui-design/13-build-modal.md) §13.5
    buildAssets.ts                  — per-leader worker/building/resource-cost-strip asset paths;
                                  [Iter. 4, NEW] gained the three PROCESSED-icon resolvers
                                  (`factionWorkerIconArt`/`transportIconArt`/`buildingMarkerFrontArt`)
                                  alongside the pre-existing raw-scan resolvers (kept — nothing this
                                  iteration removed the raw two-sided-scan copy step)
    buildTrackIcons.ts               — building-name → marker filename table (unchanged)
    buildDragApi.ts, BuildDragContext.tsx — the cross-portal free-placement drag controller;
                                  [Iter. 4] `BuildDragPayload` gained a `target: 'toParking' |
                                  'toMap'` discriminator so ONE provider runs both the original
                                  building-modal→parking drag and the new parking→map drag, instead
                                  of a fourth drag controller being added beside it
    placementDrag.ts                  — [Iter. 4, item 5, NEW] the parking→map gesture's hud-side
                                  glue: `isClickNotDrag` ([Iter. 6, Stream F] now re-exported from
                                  `scene/dnd/clickVsDrag.ts` rather than declared here — see that
                                  entry above), `trackPlacementGround`/`releasePlacementDrag` (the
                                  drag's two window-event bodies — release resolves the target,
                                  stages the pending unit, submits, and rolls back on rejection),
                                  `useParkingItemPress` (per-item press orchestration).
                                  [sc-boardgame/ui-browser#9] all six release handlers now `consume()`
                                  `outcome.spent` — the exact map `liveGestures.ts`'s submit function
                                  drew the ACCEPTED payment from — instead of independently
                                  recomputing it here via a second `stagedToPaymentWire` call against
                                  the unit's FULL printed cost; once a special order's discount
                                  candidate could compose a smaller (sometimes empty) payment, that
                                  recompute would silently diverge and leave an already-spent worker
                                  marked as still-staged
    placementModalClass.ts             — [Iter. 4, NEW] the `hud-modal--placement-drag` fade class
                                  applied to all three modals while a parking→map drag is in flight
    stagingDropTarget.ts (renamed from parkingDropTarget.ts) — module-singleton bridging the
                                  building-modal/staging portals for the original toStaging drag
                                  (unchanged in substance by the Iter. 6 rename)
    stagingDraggability.ts (renamed from parkingDraggability.ts) — the pure parked-item drag/
                                  legality decision ("always allow the drag, show inert/warning if no
                                  legal command exists" — the same reversal precedent doc 10's
                                  "Multi-unit drag batching"/staging rows record); unchanged in
                                  substance by the Iter. 6 rename
    TechnologyTile.tsx                — [Iter. 6, Stream H2, NEW; extended Stream J6] one draggable
                                  source tile on the Technology page — a real `<Card>` (not
                                  `ImageTile`'s flat image), reusing its placeholder-face/hover-
                                  enlarge/art-seam machinery for free. Resolves `techName` → `CardId`
                                  via `Catalog.technologyCardIds` (or an explicit `cardId` prop the
                                  Inventory page passes, which must win over the name lookup for a
                                  same-named-design ambiguity — the two `Cloaking Field` designs).
                                  Gained an optional `locked`/`hint` pair (Stream J6) for the
                                  Inventory's two locked cases (already-owned, never-offered),
                                  mirroring `ModelTile`'s locked-tile CSS/a11y contract
    inPlayCount.ts                    — [Iter. 6, Stream J4, NEW] pure `<inPlay>/<total>` pairing — a
                                  projection READOUT, never a legality check — combining a real
                                  per-game count off `LocalPlayerState` with a real catalog maximum
                                  (`unitInPlayTotal`/`moduleInPlayTotal`/`moduleRaceInPlayTotal`/
                                  `raceBuildInPlayTotal`). Each renders nothing (not a fabricated
                                  `0`) when the catalog total or the whole source map is absent (e.g.
                                  mock mode) — see doc 13 §4's own warning against conflating this
                                  with `UnitBuildLimitExceeded`'s per-order allowance
    InventoryReadout.tsx              — [Iter. 6, Stream J4, NEW] the two shared Inventory-tile
                                  annotations: `<CostReadout>` (icon + number, mineral/gas) and
                                  `<InPlayCount>` (renders `inPlayCount.ts`'s pairing, or nothing
                                  when undefined). Used by every new/newly-wired Inventory consumer;
                                  `BuildingModal.tsx`'s own pre-existing glyph-text `CostReadout`
                                  stays scoped to the two pinned Technology pages whose tests assert
                                  the old text verbatim
    buildingsModulesRoster.ts         — [Iter. 6, Stream J5, NEW] the Inventory's Buildings/Modules
                                  page 2 roster — pure, CATALOG-driven (not `legal`, the same doc 12
                                  §1.1 reversal already applied to page 1): `buildBuildingRoster`
                                  returns one tile per building track showing the next purchasable
                                  level (or "Max Level"); `buildModuleRoster` lists every module type
                                  the race can field. `inventoryBuildingDraggability` is the
                                  structural (never `legal`-based) "there's a next level to buy"
                                  predicate
    technologyInventory.ts            — [Iter. 6, Stream J6, NEW] the Inventory's Technology page 3
                                  roster + exact-by-`CardId` pricing, built against the un-redacted
                                  `Player.technologyDeck` shape from the merged-but-not-yet-repinned
                                  `rulesEngine` PR #13. `buildTechnologyInventoryRoster` returns
                                  `{owned, available, degraded}`; while `technologyDeck` is empty
                                  (today's real wire state, pending a server re-pin) it renders
                                  `degraded: true` and suppresses `available` entirely rather than
                                  showing a fabricated near-whole-roster guess — "In Deck" still
                                  shows the always-public `playAreaTechnologies`, and no price is
                                  ever guessed by name as a fallback. `technologyRosterDraggability`
                                  is the "already owned = not draggable" structural predicate
    inventoryNav.ts                   — [Iter. 6, Stream J, NEW — the page-navigator milestone that
                                  closed a gap all three Inventory page milestones (J3/J5/J6)
                                  deferred] the Inventory's free-browsing page navigator: reconciles
                                  a locally-browsable `InventoryPage` (`UNITS`/`UPGRADES`/
                                  `TECHNOLOGY_INVENTORY`) against the engine-derived `OverlayPage`,
                                  mirroring `useScreenAutoSelect`'s seed-then-deviate-then-reseed
                                  policy (`console/screenSelection.ts`) but scoped per-derived-value
                                  rather than for the panel's whole lifetime, since the derived page
                                  can legitimately change several times while the modal stays open (a
                                  Build order walks UNITS→UPGRADES→BASE one `PassBuildStep` at a
                                  time). `reconcileInventoryPage` is the pure decision
                                  `BuildingModal.tsx` calls from a `useEffect`; the engine's `BASE`
                                  step folds into the same local `UPGRADES` page as Buildings/Modules
                                  (doc 12 titles its own page 2 "Buildings, Modules, Base" — one
                                  browsable page, three areas, not a fourth arrow position).
                                  Retired M23's own interim single-toggle browse mechanism outright
                                  — see [`13-build-modal.md`](./ui-design/13-build-modal.md) §13.25

  event/                  — [Iteration 11, NEW] `src/hud/event/` — the event-card tray and its
                             granted-unit staging area; see
                             [ui-design/16-event-cards.md](./ui-design/16-event-cards.md)
    EventCardTray.tsx (+.css) — the centred, clickable row of the local player's own `Revealed`
                             event cards (R1-R3) + the R5/R6 show/hide toggle. Lives here rather
                             than `live/hud/` (where the plan first placed it) because it reuses
                             `hud/common/Card.tsx`'s `forceEnlarged` portal-enlarge mechanism
                             EXACTLY, a `hud/**`-only capability; `live/**` may never import
                             `hud/**` — see §4.2's table above and doc 16 §16.2.1 for the full
                             correction. Its OWN store (`eventCardPlayStore.ts`) and pure R5/R6
                             policy (`eventCardTrayVisibility.ts`) stayed at `src/live/hud/`, per
                             the table below — only the rendering component moved
    EventCardStaging.tsx (+.css) — R4d's staging area: one tile per printed `GainUnitsChoice`
                             branch `legal` is offering for the selected card, carrying a real
                             printed label AND a real 3D model (Q2, closed — doc 16 §16.6.2),
                             dragged onto a map area via `hud/build/placementDrag.ts`'s new
                             `releaseGrantedUnitPlacement`. Built on the SAME `StagingTile`
                             component Setup's staging area (§14.4) and the build overlay's
                             Inventory tiles already share — zero changes needed to it. No draft
                             store, no Confirm row: one drag, one drop, one submit (a
                             `GainUnitsChoice` candidate is already a complete answer)

  console/                — [Hookup Phase 2, NEW] a self-contained real-server console panel —
                             a browser visualization of the sibling `ui-console` app — mounted
                             beside the mock map/HUD above (independent of engine/, state/, hud/);
                             see [ui-design/11-console-panel.md](./ui-design/11-console-panel.md)
    ConsoleProvider.tsx      — owns the ONE `GameSession` (from `sc-console/core`), StrictMode-safe
                               single-instance pattern mirroring EngineProvider.tsx; deferred
                               one-way close(); connect/addSeat/switchSeat/setHotseat/resync via
                               useConsole()
    ConsoleContext.ts, useConsole.ts — `{ session (getter), actions }` context plumbing
    consoleStore.ts            — zustand slice: panel `open` (persisted), connection/seat
                                  projection, a single monotonic seq-deduped `eventTail`(200)
                                  accumulated across every seat (`appendEvent` also advances
                                  `lastSeq` on every event), `notices`(20), `view`/`viewSeq`,
                                  `screen`/`screenArg` — frozen shape, independent of gameStore/
                                  uiStore
    sessionWiring.ts             — session callbacks → consoleStore + coalesced (one-microtask-
                                   per-burst) view-refresh, only while the panel is open on a
                                   view-backed screen; seat-change paths reset only the view
    sessionActions.ts             — addSeat/switchSeat/setHotseat/resync/restoreConnection +
                                    typed-transport-error → notice mapping + view-only reset on
                                    redaction change (feed is never reset by a seat switch)
    connectionConfig.ts            — localStorage-backed `{baseUrl, seats, adminToken?,
                                     activeSeat?, hotseat?, open?}` — the full state restored on
                                     mount via `restoreConnection` (StrictMode-safe one-shot);
                                     tolerant load/coerce, `redactConnection` (masks tokens)
    ConsolePanel.tsx + .css          — right-edge toggle + persistent floating top-right panel
                                       (bespoke, NOT common/Modal.tsx — must survive map clicks);
                                       3 tabs: Log (default, EventFeed) / Actions (DoMenu) /
                                       Overview (ScreenTabs+ScreenView, demoted); ConnectBar +
                                       useStatusLine are persistent chrome across all tabs
    ConnectBar.tsx + .css              — base URL / add-seat / seat switch / hotseat / connection
                                         indicator / resync / notices. The seat-token box now
                                         accepts three shapes of paste (a bare token, the manager's
                                         full `/join` link, or a bare fragment) via new
                                         `seatInputParse.ts`; `connectSubmit.ts`'s new
                                         `planSeatLinkSubmit` decides whether a link's own baseUrl
                                         needs a `connect()` first — see below and
                                         [ui-design/11-console-panel.md](./ui-design/11-console-panel.md)
                                         §11.16
    seatInputParse.ts                     — [NEW] classifies a seat-token-box paste as
                                         token/link/invalidLink/empty, reusing
                                         `../join/joinHandoff.ts`'s `parseJoinFragment` (one place
                                         that decides what a valid handoff looks like, not two)
    connectSubmit.ts                      — pure `planSeatSubmit` (pre-existing: re-commits the URL
                                         field before an "add seat" click when it differs from the
                                         committed baseUrl); gained `planSeatLinkSubmit` — the
                                         link-paste counterpart, comparing the link's own decoded
                                         `baseUrl` against the CURRENTLY committed one with
                                         trailing-slash normalization on both sides
    useStatusLine.ts                    — shared live status-line header (round/phase/turn/seat/
                                          connection), independent of `store.view`
    EventFeed.tsx + .css                  — live event narration via `formatEvent`, dimmed seq
                                            prefix (browserAnsi.padSeq), auto-scroll-unless-
                                            scrolled-up
    ScreenView.tsx + .css, ScreenTabs        — [Iter. 5, doc 05 §4] now the 9 `sc-console`
                                              screens rendered via screenBuilders.ts (the M10/M11
                                              catch-up's `research`/`eventcards` joined the
                                              pre-existing 7 — Option A, doc 04 §4.4/§4.5: separate
                                              screens, not folded into `player`), raw-JSON toggle,
                                              context-aware default screen; the tab strip already
                                              wraps onto a 2nd row at 9 tabs
                                              (`.console-tabs{flex-wrap:wrap}`, no CSS change needed)
    screenSelection.ts, useScreenAutoSelect.ts — pure `defaultScreen(view)` (battle/research/
                                                 eventcards/setup/board — [Iter. 5] gained the
                                                 ResearchFrame/RegroupingFrame branches) + the "stop
                                                 auto-selecting once user picks a tab" policy
    screenBuilders.ts                          — pure ScreenKey → `sc-console/core` build*
                                                 dispatch table ([Iter. 5] + `buildResearch`/
                                                 `buildEventCards` cases)
    contextBanner.ts                             — pure "why these commands are on offer" banner
                                                   `DoMenu.tsx` derives from the view's top frame
                                                   (extracted during the M9 catch-up so `DoMenu.tsx`
                                                   stays components-only); `battleBanner` is its own
                                                   export, tested separately. [Iter. 5, doc 05 §4]
                                                   gained a `ResearchFrame` case, pending-roster
                                                   facets on `PlanningFrame`/`RegroupingFrame`
                                                   (`pendingPreemptiveActionChoices`/
                                                   `pendingUnexpectedActionChoices`/
                                                   `pendingStrategyChoices`/`owesDiscard`), and two
                                                   more `battleBanner` facets —
                                                   `mustPlayCardsFirstFaceUp`/`pendingAdaptiveDraw`
                                                   — appended additively so every pre-iteration-5
                                                   fixture (both null) renders unchanged.
                                                   [sc-boardgame/ui-browser#9] `BuildFrame`'s case
                                                   now names a SPECIAL order and whether its
                                                   `SPO-BG-060` one-resource discount is still
                                                   available (`frame.order.special`/
                                                   `frame.specialDiscountUsed`, both already on the
                                                   wire since M10.4, just never surfaced) —
                                                   additive, byte-identical banner for a non-special
                                                   order
    connectionLabel.ts                           — StreamState → live/reconnecting/resyncing/
                                                   offline label
    browserAnsi.ts                                — padSeq + colorForPlayer (playerColor reuse) —
                                                    tiny presentation layer, no ANSI/Node
    DoMenu.tsx + .css                               — legal-command drill-down (buildMenuTree
                                                      incl. orderStacks for planet-named reveal-
                                                      order labels, lazy children, context banner,
                                                      rebuilds whenever lastSeq advances — incl.
                                                      after your own accepted command); [Iter. 5]
                                                      also keeps the raw `legal` list it fetched in
                                                      local state (`legalCommands`), threaded to
                                                      `ConfirmSend`/`ResolutionEditor` as
                                                      `EditorProps.candidates` — see
                                                      `editorTypes.ts`/`resolutionSteps.ts` below
    menuNav.ts                                        — pure `menuReducer` (open/push/pop/rebuild)
                                                        — component-local nav state, never in
                                                        consoleStore. [Iter. 5] `buildMenuTree`
                                                        (sibling `sc-console/core`) changed so a
                                                        command type with exactly one legal
                                                        candidate hoists to a top-level LEAF instead
                                                        of a one-child GROUP — `menuNav.test.ts`'s
                                                        M9 fixture updated to assert the new shape
    ConfirmSend.tsx                                     — labelCommand + toWireJson preview +
                                                          Send/Edit/Back; ApiVersionError →
                                                          blocking banner; [Iter. 5] threads
                                                          `candidates` through to the active
                                                          editor's `EditorProps` and registers
                                                          `ResolutionEditor` under the new
                                                          `'eventCardResolution'` aspect
    submit.ts                                            — pure runSubmit outcome classifier
                                                           (sent/reject-editable/reject-sticky/
                                                           error/fatal)
    editorTypes.ts                                        — shared `EditorProps` for the five
                                                            editors below. [Iter. 5] gained
                                                            `candidates?: Command[]` — the raw
                                                            `legal-commands` list `DoMenu` already
                                                            fetched, `ResolutionEditor`'s exclusive
                                                            use (doc 05 §4.1's plumbing decision,
                                                            adapted: the doc's literal
                                                            recommendation was a `MenuNode.
                                                            collapsedCommands` extension in
                                                            `sc-console`, but that sibling is a
                                                            READ-ONLY reference checkout for this
                                                            stream, so the already-fetched list is
                                                            threaded through props instead — same
                                                            "no second fetch, no `legalSeq` race"
                                                            property, no sibling-repo edit)
    PaymentEditor.tsx, CardSetEditor.tsx,
    RetreatEditor.tsx, StartingForcesEditor.tsx              — thin React drivers over
                                                               `sc-console/core`'s pure payment/
                                                               set/starting-forces editors;
                                                               PaymentEditor also shows a worker
                                                               availability line + cost "need"
                                                               hints (core's buildCostOf/
                                                               workerAvailabilityLine); the
                                                               deferred manual-compose/raw-send
                                                               stretch is a disabled
                                                               `[manual compose]` placeholder in
                                                               DoMenu.tsx. [Iter. 5] `CardSetEditor`
                                                               now switches on `command['@type']`
                                                               to pick `recoverableCardChoices`
                                                               (`UseSpecializedStrategy` — own
                                                               discard pile + own combat-card draw
                                                               pile) vs. the pre-existing
                                                               `cardSetChoices` (`DiscardCombatCards`
                                                               — hand); both return the same
                                                               `CardChoice[]` shape with the source
                                                               already baked into `.label`.
                                                               [sc-boardgame/ui-browser#9]
                                                               `PaymentEditor` also renders a
                                                               `costHintLine` discount hint (via new
                                                               pure `paymentEditorHint.ts`'s
                                                               `discountHintLine`, mirroring
                                                               `ui-console/src/tui/editors.ts`'s
                                                               `runPaymentEditor` exactly) whenever
                                                               the command itself claims
                                                               `useSpecialDiscount` — `undefined`
                                                               (nothing rendered) for every
                                                               non-special command, unchanged
    ResolutionEditor.tsx                                      — [Iter. 5, NEW — doc 05 §3] the
                                                               fifth editor, for the new
                                                               `eventCardResolution` aspect
                                                               (`PlayEventCard`): a small wizard,
                                                               one step per card in `cmd.cards` that
                                                               actually needs a resolution (a
                                                               two-card Versatile-Strategy play can
                                                               mix one that does with one that
                                                               doesn't), branch-select for the two
                                                               printed-OR designs, then one sub-form
                                                               per of the 12 `ResolutionModel` kinds
                                                               — all driven by `sc-console/core`'s
                                                               `resolutionModelsFor`/`toResolution`
                                                               via the colocated `resolutionSteps.ts`
                                                               (kept components-only per this repo's
                                                               react-refresh convention). Every
                                                               option list is seed-then-deviate (a
                                                               "— enter manually —" fallback
                                                               alongside every `<select>`, same
                                                               contract as `PaymentEditor`); the two
                                                               purchase kinds nest a payment via a
                                                               small `InlinePaymentStep` that reuses
                                                               `PaymentEditor`'s underlying PURE core
                                                               functions (not the component itself —
                                                               see the file's header comment for why)
    resolutionSteps.ts                                        — [Iter. 5, NEW] pure "which cards
                                                               need a resolution editor, and what
                                                               model(s) each needs" computation
                                                               `ResolutionEditor.tsx` drives —
                                                               mirrors `ui-console/src/tui/
                                                               editors.ts`'s `runResolutionEditor`
                                                               loop, minus its re-fetch (see
                                                               `editorTypes.ts` above)
    connectionConfig.test.ts, importBoundary.test.ts,
    consoleStore.test.ts, sessionWiring.test.ts,
    sessionActions.test.ts, menuNav.test.ts, submit.test.ts,
    screenSelection.test.ts, connectionLabel.test.ts,
    browserAnsi.test.ts, screenBuilders.test.ts,
    resolutionSteps.test.ts                                     — 11 Phase-2 test files + [Iter. 5,
                                                                  NEW] `resolutionSteps.test.ts`
                                                                  (step-building, the cap notice
                                                                  present/absent, and a redaction
                                                                  test pinning that a `DrawnUnread`
                                                                  event card is never named — see
                                                                  below); `contextBanner.test.ts`
                                                                  (pre-existing, from the M9
                                                                  catch-up) and `screenBuilders.
                                                                  test.ts`/`screenSelection.test.ts`
                                                                  extended with the Iter. 5 cases
                                                                  above; `importBoundary.test.ts`
                                                                  guards that console/** imports only
                                                                  `sc-console/core`, never
                                                                  ui-console/src/tui, core test
                                                                  files, or node:*

  live/                   — [Hookup Phase 3, NEW] the live-map subsystem: shares the console's
                             one `GameSession`, projects the real wire view onto the untouched
                             mock-shaped render tree, and turns existing gestures into real
                             commands; see [ui-design/12-live-map.md](./ui-design/12-live-map.md)
    projection/              — PURE wire→ui projection (no React/IO/stores):
      planetIdMap.ts            — engine `PlanetId` ↔ ui/manifest planet id (12 planets, pinned
                                   against PLANET_MANIFEST + engine connector sides by test)
      galaxyLayout.ts            — grid pos/rotation/zAxisStubs derived from NormalRoutes in
                                    RouteId order (rotationY = -quarterTurns·π/2, sign proven by
                                    test); ui↔wire route-id maps; golden-tested against a real
                                    recorded 12-planet Setup (__fixtures__/galaxySetup.json)
      projectView.ts              — wire PlayerView → ui PlayerView + ProjectionIndex
                                     (unitsByGroup, route maps, planet ids, layout); orders always
                                     kind:'unknown'; resourceSummary computed here (documented
                                     deviation); id conventions ug-/order-/tr-…; [live-testing bug
                                     fix] per-planet resource-card `art` now resolves via
                                     resourceArtManifest.ts (honoring `depleted`), replacing the old
                                     6-key RESOURCE_ART_KEYS allowlist; [Iter. 4, item 4/5]
                                     `ProjectionIndex` gained `resourceCardIdByUiId` (ui resource-
                                     card id → the wire id it was projected from), populated in the
                                     same push loops that already build `resourceCards` — see the
                                     frozen-contracts section below; [sc-boardgame/ui-browser#9] each
                                     resource card also carries the raw `depletionState` (the fine-
                                     grained sibling of the pre-existing `depleted` boolean — same
                                     `cell` read, not collapsed) alongside it; [Iter. 6, Stream U2 —
                                     doc 13 §4] `localPlayer` now also carries `moduleCounts` (the
                                     real per-type module count, a NEW sibling of the still-boolean
                                     `moduleSlots`) and `technologyUnlockedUnits` (Guardian/Archon's
                                     technology-sourced unlock, off `playAreaTechnologies` — see
                                     doc 06's Iteration 6 section)
      projectCatalog.ts            — wire catalog → ui Catalog; EVENT_CARD_ID_OFFSET namespacing;
                                      [live-testing bug fix] combat-card `art` now resolves via
                                      factionCardPool → leader → cardArtManifest.ts; event-card
                                      `art` resolves via eventCardArtManifest.ts (event-card-art-
                                      mapping task); Technology cards still render placeholder
                                      faces here — the art itself is now verified (Iter. 6, H4 —
                                      technologyArtManifest.ts below) but not yet wired into this
                                      file's `art` lookup, left to whichever stream lands the
                                      Technology page / play-area rendering;
                                      [Iter. 4, the id-space bug — see the frozen-contracts section
                                      below] `buildTracks`' units now carry the RAW wire unit id
                                      (matching `buildableUnits`/`Catalog.units`), not the race-
                                      stripped bare id a prior version minted — the strip
                                      (`wireUnitTypeToDefId`) moved to the single point of model
                                      lookup in `hud/build/buildModels.tsx`'s `ModelView`; [Iter. 6,
                                      Stream U2 — doc 13 §4] `Catalog` now also carries
                                      `unitComponentCounts`/`moduleComponentCounts`/
                                      `moduleSpaceLimit`/`raceBuildComponentCounts` — NEW sibling
                                      maps (never folded into `units`/`modules`/`raceBuildCosts`) for
                                      the Inventory overlay's `<inPlay>/<total>` maximums
      cardArtManifest.ts            — [live-testing bug fix, NEW] hand-verified per-leader combat
                                       card ordinal → printedName/art table (mirrors
                                       planetManifest.ts's precedent) + cardArtManifest.test.ts's
                                       on-disk cross-check
      resourceArtManifest.ts        — [live-testing bug fix, NEW] hand-verified per-(planet, area)
                                       resource-card → art/depleted-art table (26 real cards across
                                       all 12 live-mode planets) + resourceArtManifest.test.ts's
                                       on-disk cross-check
      technologyArtManifest.ts      — [Iteration 6, Stream H4, NEW] hand-verified per-(race,
                                       printedName) Technology-card → art table, all 36 base-game
                                       designs (11 protoss/12 terran/13 zerg — TechCardFixtures.java's
                                       exact per-race counts); one leader picked per race as sole
                                       art source (arcturusmengsk has no technology/ dir at all);
                                       race-keyed public path (not leader-keyed — technologies are
                                       race-level); technologyArtManifest.test.ts's on-disk
                                       cross-check self-skips without ../assets (5faa30f's
                                       convention). Lookup API (`technologyArt(leader,
                                       printedName)`) built and tested; NOT yet merged into
                                       projectCatalog.ts's `art` resolution — see that file's row
                                       above and ui-design/05-card-display-model.md
    liveMode.ts               — isLiveMode = mapLive && activeSeat (cross-checked by test against
                                 sessionWiring's local liveMapWantsView predicate)
    liveStore.ts               — zustand: {wireView, index, legal, legalSeq} for the bridge
    SessionEngineClient.ts      — EngineClient impl over GameSession + projection (view/catalog
                                   seam ONLY; commands go through the bridge, not sendCommand)
    liveWiring.ts                — consoleStore.viewSeq subscription → project + gameStore.seed +
                                    coalesced legal-commands refetch (one per burst)
    sessionRegistry.ts, cameraRegistry.ts — module holders so scene/hud/live code reaches the
                                   session / CameraController without forbidden import edges
    commandBridge.ts              — PURE gesture matchers (unit drop / place order / reveal /
                                     follow-up / place base / build-unit drop) + submitDirect
                                     outcome classifier; presence-of-legal-command ONLY.
                                     [sc-boardgame/ui-browser#9] `SubmitOutcome` gained an optional
                                     `spent`, populated ONLY by the five staging submit
                                     functions below that compose a payment from
                                     `buildStagingStore` — the exact ui-card-id→amount map
                                     `selectConstructionPayment` drew the accepted payment from, so
                                     `placementDrag.ts` never has to (and can't safely) recompute it
    liveGestures.ts, liveReact.ts — the scene/hud-facing surface (getState actions + hooks).
                                     [sc-boardgame/ui-browser#9] the five staging submit
                                     functions (`submitBuildPlacement`/`submitBuildWorkersPlacement`/
                                     `submitBuildTransportPlacement`/
                                     `submitPurchaseBuildingOrModulePlacement`/
                                     `submitBuildBasePlacement`) now route their >1-candidate case
                                     through `buildPayment.ts`'s `selectConstructionPayment` first —
                                     a special order's discounted/non-discounted pair of the SAME
                                     build is resolved deterministically from the staged payment;
                                     only a genuine multi-way ambiguity (e.g. alternate `destroys`
                                     sets) still falls back to the existing chooser
    confirmHandoff.ts              — openConfirmFor(cmd): consoleStore.pendingConfirm mailbox →
                                      console ConfirmSend/editors (payment etc.)
    commandsArea.ts                — [Iter. 6, Stream E, NEW] pure classification behind the
                                      bottom-centre Commands strip: a hand-maintained allowlist
                                      (`COMMANDS_AREA_TIERS` — Tier 1 "prompted", Tier 2 "common") of
                                      the command types with NO board target at all (pass-step/
                                      decline/draw-combat-cards buttons), plus a deliberate-absence
                                      table (`EXCLUDED_COMMAND_TYPES`) so `commandsArea.test.ts`'s
                                      drift-alarm test catches any engine command neither table has
                                      ever classified. `promptedCommandTypes(view, seat)` is the one
                                      new decision (which Tier-1 types auto-expand right now, from
                                      `topFrame(view)` + a seat comparison — no wire-level "awaiting
                                      your answer" flag exists, README §5's assumption 4);
                                      `commandsAreaEntries`/`commandsAreaVisibility` narrow `legal`
                                      to what renders, never construct a command. `Correction
                                      (integration fix):` `UseIndustrialStrategy`/
                                      `DeclineStrategyChoice` briefly classified here (M11) moved to
                                      `EXCLUDED_COMMAND_TYPES` once Stream I's overlay Strategy page
                                      (doc 11) turned out to own the same commands — one surface per
                                      command, never two (doc 12 §4.7's "single-surface rule").
                                      [Iter. 11, M3] `EXCLUDED_COMMAND_TYPES`'s `PlayEventCard`/
                                      `ResolveDrawnEventCard` reason strings updated, in the SAME
                                      commit that landed their row, to name `EventCardOptionsRow`
                                      by name — a reason string that stops being true is the drift
                                      the alarm can't catch on its own
    handDiscard.ts                 — [Hand-discard hookup, NEW] the pure resolver for Regrouping
                                      Step 9's hand-limit discard (`RuleId.REGR_BG_180`).
                                      `handDiscardState(legal, wireView, selected)` answers: is a
                                      discard owed (an offered `DiscardCombatCards` exists at all),
                                      how many cards — **Y is the offer's own `cards.length`, never
                                      a client-side `hand.length - handLimit`** — which picks are
                                      still real hand cards, and whether they compose to a
                                      submittable `withCards(offer, picked)`. Read by BOTH
                                      `hud/bottom/CardHand.tsx` (which cards render marked) and
                                      `live/hud/CommandsArea.tsx`'s `DiscardHandCardsRow` (the
                                      "Discard X/Y selected cards" button), so a marked card and a
                                      counted card are the same card — the hookup guide §5.2 rule's
                                      fifth instance, and the first with no board surface on either
                                      side. Gates on X === Y, not X >= Y: the step means "discard TO
                                      the limit" and over-discarding is irreversible. This is what
                                      retired console-only discarding; the console's `CardSetEditor`
                                      stays as the general editor.
    eventCardPlay.ts               — [Iter. 11, M3, NEW] the pure "pick vs form" classifier —
                                      `EventCardPlayPlan` (`confirm`/`pick`/`handoff`/`unsupported`),
                                      built by CALLING `sc-console/core`'s `needsResolution`/
                                      `needsResolutionEditor` rather than re-deriving either. Read
                                      by BOTH `EventCardTray.tsx` and `EventCardOptionsRow.tsx`, so
                                      the two can never disagree about what a selected card offers.
                                      Guards `def === undefined` before either predicate — the
                                      order matters, since `needsResolution(undefined)` and
                                      `needsResolutionEditor(undefined)` fail toward OPPOSITE
                                      answers (`false` vs `true`) and checking the wrong one first
                                      would turn an unrecognised design into a one-click submit. See
                                      [ui-design/16-event-cards.md](./ui-design/16-event-cards.md)
    grantedUnits.ts                 — [Iter. 11, M7, NEW] the DISPLAY half of a unit-gift branch:
                                      the printed label (via `sc-console/core`'s
                                      `resolutionModelsFor`) and the branch's real wire unit ids
                                      (read from `CatalogIndex.eventCardDef`, never parsed back out
                                      of the label — Q2, closed). `legal` decides which branches
                                      EXIST; this module decides what they're called and what they
                                      grant, and is written unable to answer the first question
    technologyCost.ts              — [Iter. 6, Stream H2, NEW] what an offered `PurchaseTechnology`
                                      costs, read off the offered command's own `canonicalPayment` —
                                      never a `techName → cost` catalog lookup (two same-named
                                      designs can price differently, and the player's own
                                      `technologyDeck` is redacted regardless). Houses the one
                                      `{mineral,gas}` → `{crystal,gas}` conversion point for this
                                      stream (`costFromOfferedPayment`/`resourceTypeByWireCardKey`,
                                      also reused by `cardFundedPurchase.ts`);
                                      `technologyOffersFromLegal`/`currentTechnologyOffers`/
                                      `offeredTechnologyCost` are the Technology page's tile list +
                                      cost source, `legal`-only, never the catalog
    cardFundedPurchase.ts          — [Iter. 6, Stream I-b, NEW] prices the `PurchaseTechnologyChoice`
                                      a `PlayEventCard` (Technological Advance/Breakthrough) carries,
                                      reusing `technologyCost.ts`'s two pure helpers verbatim.
                                      Deliberately named `price`, not `cost` — the server may
                                      pre-fill a discounted (one-resource-short) or fully-free
                                      payment when the player can't afford full price, and this
                                      module never subtracts a discount client-side; it only sums
                                      whatever the server already offered
    strategyPayment.ts             — [Iter. 6, Stream I-a, NEW] the Industrial Strategy event card's
                                      cost, read straight off the card's own typed catalog effect
                                      (`OffersConquestPointForResourceCostAtRegroupingOpen`) rather
                                      than a literal or a name lookup, so a future differently-priced
                                      design renders correctly with zero code changes here.
                                      `industrialStrategyCost(catalog, card)` degrades to `null`,
                                      never a guess, when the catalog/effect is unavailable —
                                      consumed only through `liveReact.ts`'s
                                      `useIndustrialStrategyPayment` by `BuildingModal.tsx`'s
                                      `StrategyPage`
    buildDrop.ts, buildDragStore.ts — [Iter. 4, item 5] now TWO DOM→scene drops share this file:
                                      the original `BuildableUnits` tile → area target
                                      (`handleBuildUnitDrop`, invokes `onDrop`) and the parking-
                                      space → map unit placement (`resolveBuildPlacementTarget`,
                                      RETURNS the resolution instead — it must compose a payment and
                                      await an outcome, which doesn't fit `onDrop: (p) => void`). The
                                      shared raycast + nearest-accepting-target search is factored
                                      into one private function with two public callers, rather than
                                      generalizing both DnD systems into one abstraction (the hookup
                                      guide §3.7 decision this iteration made — see
                                      ui-element-hookup-guide.md and 08-deviations.md)
    buildPayment.ts                    — [Iter. 4, item 4/5, NEW] stagedToPaymentWire(staged, index)
                                      — the client-staged worker counts → the wire `PaymentWire` a
                                      `BuildUnit` carries, via `ProjectionIndex.
                                      resourceCardIdByUiId` (below). Lives in `live/`, not `hud/`
                                      (hud/** may not import sc-console/core).
                                      [sc-boardgame/ui-browser#9, NEW] `selectConstructionPayment` —
                                      given 1-2 same-build candidates, prefers the non-discounted
                                      one at full staged price (never spend `SPO-BG-060`'s discount
                                      for nothing — `BuildApplier` burns it from the raw request
                                      flag even when the full price was paid), falls to the
                                      discounted candidate only when staged is exactly one resource
                                      (mineral, then gas) short, and treats a genuinely EMPTY
                                      composed payment (a 1-mineral item made free) as `'ok'`, never
                                      `'insufficient'` — issue #9's own reported scenario
    paymentClassification.ts             — [sc-boardgame/ui-browser#9, NEW] `classifyStaging(card,
                                      paying)` bridges `sc-console/core`'s new `classifyPayment` so
                                      `hud/**` (which may not import `sc-console/core` directly) can
                                      ask what staging `paying` more workers onto `card` would DO to
                                      it (`NORMAL`/`SINGLE_FORCE_MINE`/
                                      `DOUBLE_FORCE_MINE_FULL_DEPLETE`/`ILLEGAL`) — the same
                                      classification the console's own payment editor now shows
                                      (ui-console PR #3, open as of this writing)
    hud/                       — CommandChooser (N-candidate popover + "open in console ▸"),
                                  LiveToasts (formatRejection toasts, also fed to notices),
                                  LiveHud (mounts both, live mode only) — self-contained,
                                  deliberately NOT reusing common/Modal.tsx (live→hud imports are
                                  forbidden by the boundary tests). [Iter. 6, Stream B, NEW]
                                  CommandsArea.tsx (+ .css) — renders `commandsArea.ts`'s output:
                                  Tier 1 auto-expanded above a Tier 2 "Commands ▲" toggle, rendering
                                  nothing at all when both tiers are empty (the doc-flagged "most
                                  likely way this ships wrong" case); mounted by LiveHud. Most
                                  buttons submit verbatim through `submitAndReport`; the one
                                  exception is `UseSpecializedStrategy`'s `StrategyCardSetRow`, a
                                  small in-bar checkbox menu over `sc-console/core`'s
                                  `recoverableCardChoices`/`withCards`, submitted through the
                                  narrower `submitStrategyChoice` — the sole remaining bend of the
                                  bar's "no editable-aspect commands" rule (README §5, decision 4).
                                  [Hand-discard hookup] `DiscardHandCardsRow` — the THIRD
                                  gesture-owned row (after StartingForcesConfirmRow and
                                  EventCardOptionsRow), sourced from `handDiscard.ts` via
                                  `useHandDiscardRow()` rather than from `commandsAreaEntries`:
                                  "Discard X/Y selected cards", disabled until X === Y, submitting
                                  through `submitHandDiscard`. `DiscardCombatCards` stays in
                                  EXCLUDED_COMMAND_TYPES (a flat `legal` entry would pitch the
                                  server's canonical lowest-id cards without asking) with a reason
                                  string naming this row, pinned by commandsArea.test.ts.
                                  handDiscardStore.ts — the picks themselves, a third independent
                                  selection cursor beside uiStore.selectedCardId (the hand's enlarge
                                  cursor) and eventCardPlayStore.selectedCardId.
                                  RetreatPicker.tsx, retreatPickerStore.ts — the in-HUD "which units
                                  retreat?" panel, opened by `submitAndReport` whenever a drag/
                                  gesture resolves to a `Retreat`: a checkbox list + tally, driven by
                                  the SAME pure `sc-console/core` functions
                                  (`retreatUnitChoices`/`withRetreatUnits`) the console's own
                                  `RetreatEditor` is itself a thin driver over — a second *surface*,
                                  not a second rules implementation, built specifically because
                                  README §5 decision 5 forbids redirecting a map gesture into the
                                  console. Renders a static (never computed) overflow-destruction
                                  caution copy, since the engine silently destroys excess retreating
                                  units in list order and no client-side count of "how many die"
                                  would be honest (doc 03 §5). `retreatPickerStore.ts` holds the
                                  tiny zustand `pending`/`open`/`close` state plus
                                  `retreatForSelection` (selection → command, via
                                  `withRetreatUnits`, never hand-assembled) and
                                  `initialRetreatSelection`. [Iter. 11, M2/M3, NEW]
                                  eventCardPlayStore.ts — the tray's OWN `selectedCardId`/
                                  `trayHidden`, deliberately NOT `uiStore.selectedCardId` (the
                                  combat hand's own field — sharing it would let a hand selection
                                  and a tray selection silently overwrite each other);
                                  eventCardTrayVisibility.ts — the pure R5/R6 policy
                                  (`'absent'`/`'row'`/`'rowWithToggle'` + a colocated toggle-only
                                  predicate), mirroring `commandsAreaVisibility`'s pure-policy/
                                  untested-component split. BOTH stayed here — only their
                                  component, `EventCardTray.tsx`, moved to `hud/event/` (see that
                                  entry above and §4.2's table in the hookup guide) — because
                                  neither needs a `hud/**` capability of its own.
                                  EventCardOptionsRow.tsx — the SECOND gesture-owned row rendered
                                  by CommandsArea.tsx, on StartingForcesConfirmRow's exact
                                  precedent: R4a/R4b's buttons, sourced from `eventCardPlay.ts` via
                                  `useEventCardPlayOptions()`, never from `commandsAreaEntries`.
                                  Submits through the narrow `submitEventCardOption` (throws on any
                                  command type outside the three this feature covers); its
                                  `handoff` branch for `overlayTechnology`/`overlayUpgrades` bumps
                                  `uiStore.buildOverlayOpenRequest` instead of submitting anything
                                  — opening the Build overlay is not a command. See
                                  [ui-design/16-event-cards.md](./ui-design/16-event-cards.md)
    importBoundary.test.ts + colocated *.test.ts per module — boundary: scene/hud→live→
                                  console(store)/core; nothing outside console/ + live/ imports
                                  `sc-console/core`
```

## The frozen contracts (know these before touching anything)

**`EngineClient`** (`src/engine/engineClient.ts`) — the only server-shaped seam. Never import
`mockClient.ts` outside `EngineProvider.tsx`.
```ts
interface EngineClient {
  getView(): Promise<PlayerView>
  getCatalog(): Promise<Catalog>
  subscribeEvents(cb: (event: Event) => void): () => void
  getLegalCommands(): Promise<Command[]>
  sendCommand(cmd: Command): Promise<void>
}
```

**`gameStore`** (`src/state/gameStore.ts`) — server-owned. Read via narrow selectors
(`useGameStore(s => s.players)`), never destructure the whole store.
```ts
{ phase, round, localPlayerId, players, planets, connections, localPlayer, catalog, ready,
  routeMarkers }                                       // [Iter. 3] routeMarkers: RouteMarkerState[]
seed(view: PlayerView, catalog: Catalog): void        // called once, by EngineProvider only
moveUnitGroup(unitGroupId, fromPlanetId, toPlanetId, toAreaIndex): void
  // optimistic, TODO: reconcile w/ events. [Iter. 2.1] gained `toAreaIndex` — sets the moved
  // group's real `areaIndex`; a same-planet area→area move (fromPlanetId === toPlanetId) is
  // handled in its own branch so the group is updated in place, never dropped.
moveRouteMarker(markerId: string, toRouteId: string): void
  // [Iter. 3, A5/B3] optimistic, TODO: reconcile w/ events. Moves a placeholder route marker onto
  // a different route/z-axis snappoint (toRouteId == that snappoint's own DropTarget id).
placeWorkerOnResource(resourceId: string, delta: number): void
  // [Iter. 3, C] optimistic, TODO: reconcile w/ events. Moves `delta` workers between the pool and
  // a resource card, clamped so nothing goes negative; adjusts workersPlaced + workers.available/
  // .unavailable + resourceSummary[type].workers together.
```

**Engine types** (`src/engine/types.ts`) — changed by Iteration 2 (full detail:
[`ui-design/06-data-contracts.md`](./ui-design/06-data-contracts.md)):
- `Catalog` gained `resourceHeaders: { crystal: string; gas: string }`.
- `PlayerSummary` gained `heroArt: string` (real hero/leader logo).
- `PlanetState` gained `areaCount: 2|3|4`, `areas: PlanetArea[]` (`length === areaCount`), and
  `zAxisStubs?: Direction[]` (⊆ `directions`); `conquestMarker?` is **deprecated** — kept in the
  type, no fixture populates it, its old render path is gone (re-cast as the z-axis marker
  instead — and as of a [live-testing bug fix], **that** render path is gone too: `zAxisStubs?` is
  now ALSO deprecated, kept only because mock fixtures still populate it; the live projection
  always emits `[]` and nothing renders from it in either mode — see
  [`10-known-limitations.md`](./ui-design/10-known-limitations.md)).
- `LocalPlayerState.resourceCards` changed from `{ id, value }[]` to `ResourceCardState[]`
  (`{ id, planetId, areaIndex, type: 'crystal'|'gas', value, art, depleted? }`).
- New `src/engine/fixtures/planetManifest.ts` is the source of truth for `directions`/`areaCount`,
  hand-verified against the on-disk planet-marker filenames (see the folder map above).
- **[Iter. 2.1]** `UnitGroup` gained `areaIndex: number` — real per-area membership (which of its
  planet's `areas` the group occupies), replacing Iteration 2's round-robin *display-only*
  placement. Fixtures now seed `areaIndex` per group; `gameStore.moveUnitGroup` updates it on drop.
- **[Iter. 3, the ONLY iteration-3 contract touch, Stream C]** `ResourceCardState` gained
  `workersPlaced: number`; new `WorkerPoolState { available, unavailable }` and
  `ResourceSummary { value, workers }`; `LocalPlayerState` gained `workers: WorkerPoolState` and
  `resourceSummary: { crystal: ResourceSummary; gas: ResourceSummary }` — all server-provided, the
  UI never sums them itself. Also (shared A5/B3) new `RouteMarkerState { id, routeId }` and optional
  `PlayerView.routeMarkers?: RouteMarkerState[]`, seeded once and owned by `gameStore.routeMarkers`.
- **[Hookup Phase 3]** `Phase` gained `'SETUP' | 'GAME_OVER'`, and `CardDef.art` became optional
  (an art-less card renders `hud/common/cardFace.ts`'s data-driven placeholder face). Everything
  else is untouched **on purpose** — the live projection (`src/live/projection/`) targets this
  exact contract, which is what let the whole render tree go live unchanged. In live mode the
  snapshot is re-seeded from projected real views; the optimistic mutations below run only in
  mock mode (gated at the gesture call sites, never inside the store).
- **[sc-boardgame/ui-browser#9]** new `ResourceDepletionState = 'NONE' | 'PARTIALLY_DEPLETED' |
  'FULLY_DEPLETED'` (its own UI-local type, same convention as `ResourceType` — this file never
  needs to import `sc-console/core`); `ResourceCardState` gained `depletionState?:
  ResourceDepletionState` alongside the pre-existing coarse `depleted?: boolean` flag (now also
  read directly by `ResourceModal`/`ResourceSummaryPanel`/`worstDepletionOfType`, not just the art
  variant it always picked). `undefined` for the two synthetic default-resource header cards (a
  permanent resource can never deplete, `RES-BG-060`) and for any real card the projection couldn't
  read a cell for — never guessed worse than `undefined`. See
  [`06-data-contracts.md`](./ui-design/06-data-contracts.md) for the full account, including the
  client-visible consequence of the two *sibling-repo* engine fixes this issue also required: a
  construction command can now appear TWICE in `legal-commands` (once per `useSpecialDiscount`
  value), and a discounted one-mineral item's payment can legitimately be an EMPTY payment map, not
  a missing field.

**`uiStore`** (`src/state/uiStore.ts`) — client-local, three-independent (no `THREE.Vector3` in its
types — plain `{x,y,z}`). Continuous per-frame values (drag position, camera damping) live in
`refs`/the imperative `CameraController`, **not** in this store. `handOpen` was **retired** in
Iteration 2 and stays retired — the hand's open/closed state doesn't exist; its own hover state
lives in `CardHand.tsx`'s local component state.
```ts
{ focusTarget, hoveredCardId, enlargedCardId, selectedCardId, selectedEntityId, drag, dropTargets }
```
- `enlargedCardId` — pre-existing, **hover/focus-driven**: whichever `<Card>` is currently
  hover-enlarged app-wide (shared by every `<Card>` instance, e.g. event-cards-in-play, discard).
- `selectedCardId` (**[Iter. 2.1]**, new field) — the hand card the user explicitly **clicked**, if
  any. Persistent: sticks until a different card is clicked or the user clicks away, independent of
  `enlargedCardId` so a click-selected hand card can't be clobbered by hovering some other card
  elsewhere and vice versa. `CardHand.tsx` passes `selectedCardId === id` as `<Card forceEnlarged>`.
- `drag` (**[Iter. 3]**) — `DragKind` gained `'routeMarker'` alongside `'unitGroup'`/`'order'`/
  `'card'`; `DragState` gained an optional `fromRoute?: string | null` (a route-marker drag
  originates at a route/z-axis snappoint, not a planet, so it needs its own origin field alongside
  the pre-existing `fromPlanet`).
- `dropTargets` / **`DropTarget`** (**[Iter. 4, item 5]**) — `DropTarget` (both here and its scene-
  side richer mirror, `src/scene/dnd/types.ts`) gained optional `planetId?: string` /
  `areaIndex?: number`: for an AREA target, which planet/area it is, so a resolver
  (`live/buildDrop.ts`'s `resolveBuildPlacementTarget`) can report the destination WITHOUT parsing
  `id` (target ids, `${planetId}#area${index}`, are deliberately not delimiter-safe — same reasoning
  as `commandBridge.ts`'s `sourceUiPlanetOf`). Non-area targets (route snappoints) leave them unset.
  `AreaMarkers.tsx` populates them on registration; `scene/dnd/registry.ts` mirrors them from the
  scene-side `DropTarget` into this three-independent one.
- **[Iter. 4, item 1]** gained the resource-detail-modal open/ownership trio: `resourceModalOpen`,
  `resourceModalOpenedByBuild`, `openResourceModal(source?: 'user' | 'build')`,
  `closeResourceModal()`, `closeResourceModalIfBuildOwned()` — lifted out of
  `ResourceSummaryPanel`'s local `useState` so the build overlay's own mount/unmount effect can open
  the modal too, with an ownership bit so a modal the user opened themselves survives the build
  overlay closing (full transition table: `docs/agents/tasks/iteration4/01-resource-modal-coupling.md`
  §2; pinned by `src/state/uiStore.test.ts`).

**`ProjectionIndex`** (`src/live/projection/projectView.ts`, frozen-but-growable — see the hookup
guide §2.2): **[Iter. 4, item 4/5]** gained `resourceCardIdByUiId: ReadonlyMap<string,
ResourceCardId>` — ui resource-card id (`res-<uiPlanet>-<n>`, `default-crystal`, `default-gas`) →
the wire id it was projected from (an `AreaResourceCardId` for a planet card, a `PermanentResourceId`
for a default header). Populated in the same two loops that already build `resourceCards` — no new
traversal. The one reverse lookup a composed `BuildUnit` payment needs
(`src/live/buildPayment.ts`'s `stagedToPaymentWire`).

**The id-space bug, fixed in `b8ae652`** (Iteration 4's merge commit — see
[`08-deviations.md`](./ui-design/08-deviations.md) for the full account): `Catalog.buildTracks`'
units and `LocalPlayerState.buildableUnits`/`Catalog.units` must key on the SAME id space — the RAW
wire unit id (`terran_marine` in live mode) — never a race-stripped bare id. A prior version of
`projectCatalog.ts` minted the stripped id (`marine`) for `buildTracks` only, which silently
diverged from every other consumer and made a unit staged via the Building modal undraggable to the
map (its draggable gate was unconditionally false) while every unit test passed. The bare
model-registry id (`wireUnitTypeToDefId`'s output, e.g. `marine` — the id `scene/map/tokens/
unitModels.ts`'s `UNIT_MODEL_DEFS` keys on) still exists, but is now stripped at exactly ONE point:
`hud/build/buildModels.tsx`'s `ModelView`, the single function both the building-modal tiles and the
parking space render through. `src/live/projection/unitDefSpaces.test.ts` (new) pins that
`Catalog.units`' key and `BuildingTrack.units[].unitDefId` are the same string for the same unit, so
the two spaces cannot drift apart again.

**`palette`** (`src/state/palette.ts`): `PLAYER_COLORS` (6 fixed colors), `playerColor(colorIndex)`,
`raceColor(race)` — the only place a player/race color is decided.

**`scene/constants.ts`** (frozen — do not add scene-local numbers here; use `sceneConstants.ts`):
world scale (`PLANET_DISC_RADIUS = 1.7`, `STUB_REACH = 2.5`), `DIRECTION_AXIS` (`U→-Z, D→+Z, L→-X, R→+X`),
`gridToWorld(col, row)`, `worldModelUrl(directions)` (`['L','R'] → /assets/models/WorldLR.obj`),
camera constants (`CAMERA_FOV_DEG=40`, `CAMERA_TILT_DEG=60`, min/max distance `4`/`22`).

## Conventions & guardrails

- **TS strict-ish**: `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` (use
  `import type` for type-only imports). Keep `npm run build` green.
- **No `setState` in `useFrame`.** Continuous values (camera position, drag position) live in refs
  or the imperative `CameraController`; only discrete, low-frequency changes go through zustand/React
  state. See `CameraRig.tsx`/`cameraController.ts` and `DragLayer.tsx`/`useDragToken.ts` as the
  reference pattern.
- **Narrow zustand selectors** everywhere — `useGameStore(s => s.players)`, not
  `const store = useGameStore()`.
- **Only-permitted-assets policy**: real art is limited to combat cards, the card back, planet
  marker textures, `World*.obj` models, event-card files, and — as of Iteration 2 — the z-axis
  marker texture, resource-card art + headers, and hero/faction logos, plus — as of Iteration 3 —
  the worker-pool strip, blank crystal/gas cards, and the worker symbol (all under `public/assets/`,
  copied by `scripts/prep-assets.mjs`; see [`ui-design/07-design-tokens.md`](./ui-design/07-design-tokens.md)
  for the full asset-set table). The route-marker placeholder is a deliberate exception — no art was
  added for it this iteration (`[PLACEHOLDER]` geometry, by design).
  Everything else is a `[PLACEHOLDER]` (CSS/geometry/text) — check the header comment of any HUD
  component before assuming an icon/badge/chip is real art.
- **Terminology: "conquest", never "siege"** (per-player victory counter). This is called out
  explicitly in `types.ts` and fixture comments.
- **Terminology (Iteration 4): the blue resource is "Minerals", never the old capitalized name.**
  The wire already calls it `MINERAL`; only the UI layer's internal `ResourceType` id stays
  `'crystal'` (a deferred mechanical rename — see `docs/agents/tasks/iteration4/03-minerals-requested-available.md`
  §2). Every user-visible string routes through `src/hud/common/resourceLabels.ts`'s
  `RESOURCE_LABEL` — the one place the two spellings meet.
- **Central constants over magic numbers.** World/camera/chrome numbers go in `scene/constants.ts`
  (frozen, cross-cutting); scene-implementation-only numbers (pan/zoom feel, token sizes, debug
  flags) go in `scene/sceneConstants.ts`. Layout/chrome CSS values are `:root` custom properties in
  `src/index.css`.
- **All game logic is stubbed behind `engineClient`.** No client-side rulebook — affordances are
  placeholders or (eventually) driven by `getLegalCommands()`. Token drops mutate `gameStore`
  directly for now (`// TODO: reconcile with server events` marks every such spot) — don't build
  more of this pattern without a TODO marker matching the existing ones.
- **StrictMode idempotency + texture disposal.** Effects that create listeners/textures/clients must
  tear down cleanly (see `Planet.tsx`'s texture-load `useEffect` with its `disposed` guard, and
  `EngineProvider.tsx`'s `useRef` holding the single `MockEngineClient` instance).

## Where to look for X

| I want to... | Look at |
|---|---|
| Change the map camera (FOV, tilt, zoom limits, focus distance) | `src/scene/constants.ts` (values) + `src/scene/camera/cameraController.ts` (behavior) |
| Change the right-drag camera rotation (azimuth only, tilt fixed) | `src/scene/controls/usePanZoom.ts` (gesture) + `src/scene/lib/orbit.ts` (pure math) + `ROTATE_DRAG_SENSITIVITY`/`DOUBLE_RIGHT_CLICK_MS` in `src/scene/sceneConstants.ts` |
| Add/change a HUD panel | `src/hud/{top,left,bottom}/` — follow an existing sibling's file for the pointer-events pattern |
| Change mock data (planets, players, hand, catalog) | `src/engine/fixtures/{playerView.ts,catalog.ts}` — keep `directions` ↔ `connections` consistent (see `fixtures.test.ts`) |
| Add a new card-bearing UI spot | Reuse `<Card id width />` from `src/hud/common/Card.tsx` — do not build a second preview/enlarge/load path |
| Change how cards load (concurrency, prefetch) | `src/hud/common/useCardImage.ts` + `loadQueue.ts` |
| Add a new draggable token type | `src/scene/dnd/types.ts` (`DragKind`), `src/scene/controls/useDragToken.ts`, register a `DropTarget` via `src/scene/dnd/registry.ts` |
| Change planet model/texture logic | `src/scene/map/Planet.tsx` (texturing) + `useWorldModel.ts` (OBJ split/cache) + `constants.ts` (`worldModelUrl`) |
| Change pan/zoom/rotate feel | `src/scene/sceneConstants.ts` (sensitivity/margins) + `src/scene/lib/panZoom.ts` / `src/scene/lib/orbit.ts` (pure math, tested) |
| Toggle the in-scene vs. CSS play boundary | `SHOW_IN_SCENE_PLAY_BOUNDARY` in `src/scene/sceneConstants.ts` (CSS version in `src/hud/PlayBoundary.tsx` is active by default) |
| Change planet area subdivision / marker snappoints (iter. 2) | `src/scene/map/areas.ts` (`areaSnappoints`, `artToLocal`) + `src/scene/map/AreaMarkers.tsx` (anchors + per-area drop targets) + `src/scene/sceneConstants.ts` (`AREA_SNAP_RADIUS_FRAC`, `ORDER_HEX_LOCAL`) |
| Change per-area unit membership (iter. 2.1 — now real data, not display-only) | `UnitGroup.areaIndex` (`src/engine/types.ts`) + `src/scene/map/tokens/UnitGroupTokens.tsx` + `gameStore.moveUnitGroup` (`src/state/gameStore.ts`, gained `toAreaIndex`) |
| Change the order marker (model/art/size, iter. 2.1/3; per-leader art, live-testing bug fix) | `src/scene/map/tokens/OrderSlots.tsx` (`hexagon.obj` + order-kind JPGs, keyed per slot by the owner's leader) + `src/scene/map/tokens/orderMarkerAssets.ts` (`orderMarkerLeaderSlug`/`orderMarkerArt` — the leader→asset mapping, unit-tested) + `src/scene/sceneConstants.ts` (`ORDER_MARKER_SCALE`, `ORDER_HEX_LOCAL`) + `scripts/prep-assets.mjs` (per-leader copy list) |
| Change route markers / the draggable route-marker placeholder (iter. 2/3) | `src/scene/map/routes.ts` (`routeSnappoints`, `routeMarkerWorldPosition`) + `src/scene/map/RouteMarkers.tsx` + `src/scene/map/tokens/RouteMarkerToken.tsx` (iter. 3) + `gameStore.routeMarkers`/`moveRouteMarker` |
| z-axis (dangling-stub) markers | **REMOVED entirely as of a live-testing bug fix** — `src/scene/map/zAxis.ts`, `src/scene/map/tokens/ZAxisMarker.tsx`, and the `Z_AXIS_MARKER_RADIUS`/`Z_AXIS_MARKER_SEGMENTS`/`Z_AXIS_TEX_INSET`/`STUB_BRIDGE_HALF_WIDTH` `sceneConstants.ts` entries no longer exist; `PlanetState.zAxisStubs?`/`GalaxyLayout`'s `zAxisStubs` are deprecated-but-still-typed/computed, projected as `[]`. See [`10-known-limitations.md`](./ui-design/10-known-limitations.md) for why (rendering it live meant a marker on every not-yet-connected Setup stub) |
| Change the unit-token cluster layout (dice-pip pattern, iter. 3) | `src/scene/map/tokens/clusterLayout.ts` (`clusterOffsets`) + `src/scene/sceneConstants.ts` (`UNIT_TOKEN_SIZE`) |
| Change the hand's layout/spacing/click-enlarge feel (iter. 2.1/3) | `src/hud/common/handLayout.ts` (`computeHandLayout`, `handRestStep`, `handHoverStep`, `handContainerWidth` [iter. 3], `DEFAULT_HAND_CONFIG`) + `src/hud/bottom/CardHand.tsx` + `uiStore.selectedCardId` / `Card.tsx`'s `forceEnlarged` prop + `--hand-shift-left` (iter. 3) |
| Change how far an enlarged card lifts above its preview (iter. 3, retuned iter. 3.1) | `src/hud/common/cardPosition.ts` (`computeEnlargedPosition`'s `liftPx` param) + `src/hud/common/Card.tsx` (`ENLARGED_TOP_ANCHOR_FRACTION` — iter. 3.1, replaces the retired `ENLARGED_LIFT_FRACTION`; feeds `window.innerHeight * fraction`, not the card's own height, as `liftPx`) |
| Change the resource summary panel or its detail modal (iter. 2, rewritten iter. 3, relocated + polished iter. 3.1) | `src/hud/bottom/ResourceSummaryPanel.tsx` (compact 4 fields — now mounted inline in `BottomBar.tsx`, no "MODULES" stub) + `src/hud/bottom/ResourceModal.tsx` (detail + worker DnD — no per-card value overlay, `catalog.resourceHeaders` column headers, top-left-anchored snap targets) + `resourceLayout.ts` (`groupResources`/`stackOffset` for the modal, `workerPoolHeightPx`/`resourceFieldHeightPx`/`workerPoolHalfCenters`/`RESOURCE_FIELD_ANCHORS`/`unavailableWorkerYOffsetPx` [iter. 3.1] for the compact panel) + `gameStore.placeWorkerOnResource` + `--worker-icon-size`/`--worker-icon-size-detail` (`index.css`, iter. 3.1) |
| Add a new reusable modal (iter. 3) | `src/hud/common/Modal.tsx` — generic, feature-free; pass `placement` to reposition/resize |
| Add a new DOM (non-scene) drag-and-drop interaction (iter. 3) | `src/hud/common/dnd/{useDomDrag.ts, snapRegistry.ts}` — the DOM sibling of `scene/dnd/*` |
| Change the console panel (hookup Phase 2) — tabs, connect bar, event feed, command menu/editors, or the `sc-console/core` consumption seam | `src/console/` (see [ui-design/11-console-panel.md](./ui-design/11-console-panel.md)) — `ConsolePanel.tsx` (tabs/toggle), `ConnectBar.tsx`/`EventFeed.tsx`/`ScreenView.tsx` (chrome), `DoMenu.tsx`/`ConfirmSend.tsx`/the five `*Editor.tsx` files (Stream D, plus [Iter. 5] `ResolutionEditor.tsx`), `ConsoleProvider.tsx`/`consoleStore.ts` (session/state — frozen shape, independent of `gameStore`/`MockEngineClient`); the package boundary itself is `ui-console/package.json`'s `exports["./core"]` + `ui-browser/vite.config.ts`'s dev proxy + `ui-browser/deploy/` (prod reverse-proxy reference configs) |
| Change the M10/M11 Overview screens (`research`/`eventcards`), the resolution editor, or the console's own refresh behavior (Iteration 5) | `src/console/screenBuilders.ts`/`screenSelection.ts` (the two new screens), `src/console/ResolutionEditor.tsx` + `resolutionSteps.ts` (the M11 event-card wizard), `src/console/refreshPolicy.ts` (B4's auto-refresh/re-root logic, extracted pure) — see [ui-design/11-console-panel.md](./ui-design/11-console-panel.md) and `docs/agents/tasks/iteration5/05-ui-browser-console-panel.md` |
| Change the Build overlay's step flow, or add a new Build sub-step page (Iteration 5) | `src/live/buildStepFlow.ts` (pure `BuildFrame.step` → page derivation), `src/hud/build/moduleBaseFrontCrop.ts`/`moduleMarkerIcons.ts` (the module/base front-face crop table) — see [ui-design/13-build-modal.md](./ui-design/13-build-modal.md) and `docs/agents/tasks/iteration5/09-build-overlay-step-flow.md` |
| Change how the live map projects the real game (hookup Phase 3) — galaxy layout, field mapping, id conventions | `src/live/projection/` (`galaxyLayout.ts`, `projectView.ts`, `projectCatalog.ts`, `planetIdMap.ts`) — pure + golden-tested; see [ui-design/12-live-map.md](./ui-design/12-live-map.md) |
| Change live-mode switching, the re-seed loop, or the shared-session plumbing (Phase 3) | `src/live/{liveMode,liveWiring,SessionEngineClient,liveStore}.ts` + `src/engine/EngineProvider.tsx` (client selection) + `src/console/sessionWiring.ts` (`liveMapWantsView` refresh gate) + `ConnectBar.tsx` ("Map: live/mock" toggle, persisted `mapLive`) |
| Add/change a map gesture that issues a real command (Phase 3) | `src/live/commandBridge.ts` (pure matchers + `submitDirect`) + `src/live/{liveGestures,liveReact}.ts` (the scene/hud-facing surface) + the gesture site (`AreaMarkers`/`OrderSlots`/`Planet` click/`BuildableUnits`) + `src/live/hud/CommandChooser.tsx` (ambiguity) — and read [`../ui-element-hookup-guide.md`](../ui-element-hookup-guide.md) first |
| Route a map gesture through the console's confirm/payment flow (Phase 3) | `src/live/confirmHandoff.ts` (`openConfirmFor`) + `consoleStore.pendingConfirm` + `DoMenu.tsx`'s mailbox-sourced confirm |
| Change the Build/purchase overlay (Building modal / Staging modal, renamed from Parking-space modal in Iteration 6), its cart, or its 3D model resolution (Iteration 4, renamed Iteration 6) | `src/hud/build/` (see [ui-design/13-build-modal.md](./ui-design/13-build-modal.md)) — `BuildOverlay.tsx` (mount point + resource-modal coupling), `buildStore.ts`/`buildComposition.ts`/`buildCost.ts` (the cart), `BuildingModal.tsx`/`StagingModal.tsx`/`StagingCanvas.tsx`/`ImageTile.tsx`/`ModelTile.tsx`/`buildModels.tsx` (rendering), `buildAssets.ts` (asset paths, incl. the processed-icon resolvers) |
| Change the build-payment staging (Requested/Available, Minerals terminology) | `src/hud/common/resourceLabels.ts` (`RESOURCE_LABEL`), `src/state/{buildStagingStore,buildStaging}.ts` (the staging map), `src/hud/bottom/resourceModalPolicy.ts` (`mock`/`staging`/`readonly` mode), `src/hud/build/buildResources.ts` (`availableFromStaging`), `src/live/buildPayment.ts` (`stagedToPaymentWire`) — see [ui-design/08-deviations.md](./ui-design/08-deviations.md) |
| Change the staging → map unit-placement drag, or add a second DOM→scene drop (Iteration 4, item 5) | `src/state/placementStore.ts` (state), `src/hud/build/placementDrag.ts` (hud-side glue) + `BuildDragContext.tsx`'s `target` discriminator, `src/live/buildDrop.ts`'s `resolveBuildPlacementTarget` + `src/live/liveGestures.ts`'s `submitBuildPlacement`, `src/scene/map/BuildPlacementLayer.tsx` + `tokens/PendingUnitTokens.tsx` (render) — read [`../ui-element-hookup-guide.md`](../ui-element-hookup-guide.md) §3.7 first, which now records the decision this drop made |
| Process a new per-leader marker scan into a UI-ready icon (Iteration 4) | `scripts/buildArtCrop.mjs` (`sharp`-based front-face-only, background-keyed crop) + `scripts/prep-assets.mjs`'s wiring + `src/hud/build/buildAssets.ts`'s processed-icon resolvers + `scripts/assetDimensions.test.ts` (dimension/alpha/aspect regression guards) |
| Change how the browser picks up a manager-issued `/join` link (seat handoff), interim work | `src/join/` — `joinHandoff.ts` (pure parse/merge), `consumeJoin.ts` (the one-shot effect), `bootstrap.ts` (module-eval-time wiring, import order guarded by `entryOrder.test.ts`) — see [ui-design/11-console-panel.md](./ui-design/11-console-panel.md) §11.14 |
| Change which construction payment gets submitted when a special Build order's `SPO-BG-060` discount is on offer (sc-boardgame/ui-browser#9) | `src/live/buildPayment.ts`'s `selectConstructionPayment` (the rule + `rulesEngine` citations live in its header) + its five call sites in `src/live/liveGestures.ts` + `src/hud/build/placementDrag.ts` (must `consume()` `outcome.spent`, never recompute) — see [ui-design/08-deviations.md](./ui-design/08-deviations.md) |
| Change how depletion/force-mine consequences are shown (sc-boardgame/ui-browser#9) | `src/engine/types.ts`'s `ResourceDepletionState`, `src/live/paymentClassification.ts` (`classifyStaging`, bridges `sc-console/core`'s `classifyPayment`), `src/hud/bottom/resourceModalPolicy.ts` (`stagingForceMineHint`/`isSevereForceMineOutcome`), `src/hud/bottom/resourceLayout.ts` (`depletionLabel`/`worstDepletionOfType`), `src/hud/bottom/ResourceModal.tsx`'s `CardSnapOverlay` — see [ui-design/06-data-contracts.md](./ui-design/06-data-contracts.md) |
| Add a new unit-drop mover (a gesture that resolves a unit drag to a real command), or change the retreat/recall/lift-base gestures (Iteration 6) | `src/live/liveGestures.ts`'s `UNIT_DROP_MATCHERS` (append a matcher) + the matching pure matcher in `src/live/commandBridge.ts` — see [`../ui-element-hookup-guide.md`](../ui-element-hookup-guide.md) §5.2, [ui-design/12-live-map.md](./ui-design/12-live-map.md) §12.4.8–§12.4.11; `src/live/hud/RetreatPicker.tsx`/`retreatPickerStore.ts` for the Retreat picker itself |
| Change the bottom-centre Commands area (prompted pass/draw/decline commands, Iteration 6) | `src/live/commandsArea.ts` (`COMMANDS_AREA_TIERS`/`EXCLUDED_COMMAND_TYPES`, the classification) + `src/live/hud/CommandsArea.tsx` (rendering) — see [ui-design/12-live-map.md](./ui-design/12-live-map.md) §12.4.7 |
| Change the hand-limit discard (Regrouping Step 9 — click hand cards, "Discard X/Y selected cards") | `src/live/handDiscard.ts` (the pure resolver — Y, the pruning, the composed command) + `src/live/hud/handDiscardStore.ts` (the picks) + `src/hud/bottom/CardHand.tsx` (click-to-pick + the mark) + `src/live/hud/CommandsArea.tsx`'s `DiscardHandCardsRow` (the button) + `src/live/liveGestures.ts` (`submitHandDiscard`/`toggleHandDiscardPick`) — see [`../ui-element-hookup-guide.md`](../ui-element-hookup-guide.md) §5.2 |
| Add a new confirm-gated destructive action, or reuse the reusable confirm dialog (Iteration 6) | `src/state/confirmStore.ts` (`requestConfirm`, the mailbox) + `src/hud/common/ConfirmModal.tsx` (rendering) — see [`../ui-element-hookup-guide.md`](../ui-element-hookup-guide.md) §1.6 |
| Change entity-click destroy (unit/base/transport → chooser → confirm → `Destroy*`, Iteration 6) | `src/scene/controls/useDragToken.ts` (click-vs-drag split, via `scene/dnd/clickVsDrag.ts`) + `src/live/liveGestures.ts` (`handleUnitEntityClick`) + `src/live/commandBridge.ts` (the `Destroy*` matchers) + `src/state/confirmStore.ts` — see [ui-design/12-live-map.md](./ui-design/12-live-map.md) §12.4.9 |
| Change the Technology page, its cart/cost/art, or a technology's play-area rendering (Iteration 6) | `src/live/technologyCost.ts` (cost, from the offered command's own payment), `src/live/projection/technologyArtManifest.ts` (the 36/36 art table), `src/hud/build/TechnologyTile.tsx` (the tile), `src/hud/bottom/TechnologiesInPlay.tsx` (play-area rendering) — see [ui-design/13-build-modal.md](./ui-design/13-build-modal.md) |
| Change Industrial Strategy's payment or the card-funded discounted technology purchase (Iteration 6) | `src/live/strategyPayment.ts` (Industrial Strategy's cost, off the card's own catalog effect) / `src/live/cardFundedPurchase.ts` (the `PlayEventCard` resolution's price) — see [ui-design/13-build-modal.md](./ui-design/13-build-modal.md) |
| Change the Inventory overlay (Units / Buildings & Modules / Technology pages), its `<inPlay>/<total>` readouts, or its page navigator (Iteration 6) | `src/hud/build/inPlayCount.ts` + `InventoryReadout.tsx` (the shared readout), `src/hud/build/buildingsModulesRoster.ts` (page 2), `src/hud/build/technologyInventory.ts` (page 3, degrades honestly while `technologyDeck` stays redacted), `src/hud/build/inventoryNav.ts` (the free-browsing navigator reconciling the local page against the engine-derived one) — see [ui-design/13-build-modal.md](./ui-design/13-build-modal.md) §13.13 onward and [ui-design/12-live-map.md](./ui-design/12-live-map.md) §12.4.7 |
| Disable another browser built-in on touch (long-press menu/selection, page zoom, pull-to-refresh, image drag), or find out which engine a switch actually reaches | [`ui-design/17-platform-input.md`](./ui-design/17-platform-input.md) §17.1's per-engine table first — several switches are WebKit-only. Then `src/index.css`'s `#app-root` block (CSS-reachable behaviours), `src/platform/contextMenuPolicy.ts` + `src/hud/ContextMenuSuppressor.tsx` (the `contextmenu` event — Android's long-press menu), `src/scene/controls/useTouchGestures.ts` (WebKit's `gesture*` events), `index.html`'s viewport meta |
| Open a popover at the pointer's own coordinates from a pointerup, without one tap also picking from it | `src/live/hud/tapActivation.ts`'s `useTapSafeActivation` — every activatable row must use it (Blink hit-tests the tap's compatibility `click` after `pointerup` has already rendered the popover). `src/live/hud/CommandChooser.tsx`'s `<ChooserRow>` is the worked example; see [`ui-design/17-platform-input.md`](./ui-design/17-platform-input.md) §17.3 |
| Add a `<Canvas>`, or work out why the map went blank | [`ui-design/18-gpu-budget.md`](./ui-design/18-gpu-budget.md) first — a browser bounds live WebGL contexts and enforces the bound by killing the OLDEST, which is always the map. `src/state/webglContextBudget.ts` (the admission cap tiles pass through), `src/hud/common/staging/tileCanvasSettings.ts` (per-tile renderer settings), `src/scene/mapContextRecovery.ts` (what gets the board back) |
| Load a texture | `loadCappedTexture` / `capTextureSize` from `src/scene/lib/cappedTexture.ts`, never a bare `new THREE.TextureLoader()` — `textureCapSweep.test.ts` fails the build otherwise. This repo's art is scanned at print resolution and a texture costs `w * h * 4` bytes on the GPU whatever its file size; see [`ui-design/18-gpu-budget.md`](./ui-design/18-gpu-budget.md) §18.1 |
| Add an `<img>` for committed art, or work out why `dist/` is so large | [`ui-design/18-gpu-budget.md`](./ui-design/18-gpu-budget.md) §18.5. `public/assets` is the 893 MB print-resolution archive and is never served directly: `scripts/prep-derivatives.mjs` builds `public-derived/` (every image resized to what its surface can display, plus `@256w`/`@512w` card variants) and `vite.config.ts`'s `publicDir` points there. Budgets live in `src/assets/assetBudgets.ts`; a card `<img>` spreads `cardImageSizing()` from `src/hud/common/cardSrcSet.ts` so the browser fetches the right variant |
| Add a test | Prefer a pure module + `*.test.ts` next to it (see `src/scene/lib/*.test.ts` for the pattern) over a component/DOM test |

## Current state & TODO seams

**Done**: all four screen areas (top/left/bottom/map), pan+zoom+planet-click-focus, unit-group
drag-and-drop with a per-area drop-target registry, the full card display model (preview→enlarge,
on-demand load, concurrency cap), `EngineClient`/`MockEngineClient` seam, **309 passing tests (23
files)**. **Iteration 2** on top of that: each planet's face is subdivided into 2/3/4 areas with
per-area marker snappoints + drop targets, route-midpoint markers, an exact stacked order-marker
pile, and textured z-axis half-disc markers on dangling stubs (replacing the old `ConquestChip`);
the hand was rebuilt as an always-revealed, count-driven-spacing MTG-Arena fan with a unit-tested
reachability invariant; the resource-card placeholder became a real per-planet crystal/gas panel;
and faction badges everywhere now render real hero-logo art. **Iteration 2.1** is a follow-up fix
pass on top of that: per-area unit membership became real data (`UnitGroup.areaIndex`, replacing
Iteration 2's round-robin display-only placement); the order marker became the real, textured
`hexagon.obj` model (no longer owner-tinted); the z-axis marker's rotation formula was corrected
(the arc now actually faces away from the planet, matching what the docs always claimed); and the
hand's Iteration 2 MTG-Arena overlay + reachability invariant were retired in favor of a compact
inline hand in `BottomBar` with click-to-persistently-enlarge. **Iteration 3** landed four parallel
streams on top of that: (A) the stray `BaseMarker` square is deleted, order hexagons/unit tokens
retuned+shrunk, 3-area-planet snappoints raised, multiple unit-groups-per-area now cluster in a
die-pip layout, and a draggable placeholder route-marker token snaps onto any route/z-axis
snappoint; (B) the z-axis marker's texture now fully fills its geometry (authored UVs, no more
black margin) and sits flush at its stub's seam instead of floating near the tip, with its own
world-space route snappoint reusing (A)'s drag contract; (C) the resource-card strip became a
compact 4-field summary panel (server-provided worker-pool + per-type aggregates) that opens a new
**reusable** `<Modal>` hosting the cards in detail with worker-token drag-and-drop, via a new
reusable DOM drag-and-drop-with-snappoints system; (D) hover/click-enlarged cards now float higher
above the lower play area, and hovering the hand spreads it symmetrically without shoving the
event-card/draw-discard sections sideways. **Iteration 3.1** is a short fix pass on top of that,
driven by maintainer feedback plus fresh screenshots that showed three Iteration-3 fixes hadn't
actually landed as intended once viewed live: (C2) the resource summary panel moved from a fixed
top-of-map overlay into `BottomBar`'s normal flex flow, next to `EventCardsInPlay`; its duplicate
"MODULES" placeholder is gone; the worker-symbol icon is doubled everywhere (compact panel +
modal, via `--worker-icon-size`/`--worker-icon-size-detail`); the compact panel's "Unavailable
Workers" number now sits lower than "Worker Pool" to match the art; and the resource modal's
per-planet cards lost their duplicate value overlay, gained default-resource crystal/gas column
headers (`catalog.resourceHeaders`), and moved their snap targets/worker badges to a top-left
anchor so stacked cards stay reachable; (B2) the z-axis half-disc marker's radius is retuned to a
new `STUB_BRIDGE_HALF_WIDTH` derived from the stub bridge's own geometry, so its diameter caps the
bridge flush instead of floating as a smaller, detached disc; (D2) the ineffective card-height-
relative enlarge lift is replaced by a viewport-height-scaled top anchor
(`ENLARGED_TOP_ANCHOR_FRACTION`) that reliably pins enlarged cards to the top margin.
**Hookup Phase 3** landed on top of Phase 2 in five milestones (M0–M4, commits `5b9cc86`,
`ff1311a`, `5267b7a`, `ec1ad11`, `ad229dc`): the pure projection layer + galaxy-layout derivation
(`src/live/projection/`, golden-tested against a recorded real 12-planet Setup), the shared-session
live mode (providers hoisted, `SessionEngineClient`, re-seed loop, persisted "Map: live/mock"
toggle), the gesture→command bridge (unit drags → `MoveUnit`/`TransportUnit`, order-stack clicks →
`RevealOrder` + execute/event-card chooser, planet clicks → `PlaceOrder`, Setup area clicks →
`PlaceBase`, buildable-tile drags → `BuildUnit` via the console's payment confirm), rejection
toasts, and the `pendingConfirm` console handoff — growing the suite from 449 tests / 37 files
(pre-phase baseline) to **721 tests / 55 files**. See
[`ui-design.md`](./ui-design.md) (§1) and its [`ui-design/`](./ui-design/) files (§2–7) for the
full breakdown — [`ui-design/08-deviations.md`](./ui-design/08-deviations.md) has the Iteration 2,
2.1, 3, and 3.1 one-paragraph summaries.

Two live-testing bug-fix passes followed Hookup Phase 3 (721/55 → 697/55 → 789/57, see above and
[`10-known-limitations.md`](./ui-design/10-known-limitations.md)), then the Build overlay
(`src/hud/build/**`) landed as a client-only prototype (§13 of `ui-design/`), taking the suite to
**1369 tests / 87 files** — the measured baseline **Iteration 4** started from. Iteration 4's five
commits wire that overlay to a real `BuildUnit` command (summarized at the top of this file, full
detail in [`ui-design/13-build-modal.md`](./ui-design/13-build-modal.md) and
[`ui-design/08-deviations.md`](./ui-design/08-deviations.md)), landing at **1614 tests / 96 files**.
**Iteration 5** (the console-panel M10/M11 catch-up, five live-defect fixes B1–B5, right-drag
camera rotation, and the Build overlay step-flow rework — summarized at the top of this file, full
detail in [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md),
[`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md), and doc 09) lands, as
measured on `feat/iteration5` when this file's own docs pass (`b706bb3`) was written, at
**1998 tests / 109 files**. Interim fixes since then — on the same branch, and after it merged to
`main` (see this file's interim-work paragraph near the top, and
[`ui-design/12-live-map.md`](./ui-design/12-live-map.md) §12.11,
[`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) §11.13–§11.15,
[`ui-design/13-build-modal.md`](./ui-design/13-build-modal.md) §13.8.2 for the full account) — land
at 2130 tests / 117 files, measured on `main` at `5b4b1af`, and the seat-join fix (PR #11, §11.16)
takes that to 2151 tests / 118 files. **Issue #9**'s fix (summarized at the top of this file, full
detail in [`ui-design/08-deviations.md`](./ui-design/08-deviations.md) and
[`ui-design/06-data-contracts.md`](./ui-design/06-data-contracts.md)) then took it to 2204 tests /
119 files (PR #10) and on to **2241 tests / 120 files** (PR #13), both measured after merging
`main`.

**TODO seams** (each marked with a `TODO` comment in source — grep for `TODO` in `src/`):

| Seam | File(s) |
|---|---|
| Real command dispatch — **RESOLVED in live mode (Phase 3)** via `src/live/commandBridge.ts`; the mock path's no-op/log TODOs remain, mock-only by design | `src/engine/mockClient.ts`, `src/scene/controls/useDragToken.ts`, `src/scene/map/AreaMarkers.tsx` (per-area `onDrop`) |
| Event-driven reconciliation — **RESOLVED in live mode (Phase 3)** by the re-seed loop (`src/live/liveWiring.ts`, no client-side event folding); the optimistic mutations remain the mock-mode path | `src/engine/EngineProvider.tsx`, `src/state/gameStore.ts` (`moveUnitGroup`; **iter. 3** `moveRouteMarker`, `placeWorkerOnResource` — same pattern) |
| Card → map drag (playing a card) | `src/hud/bottom/CardHand.tsx` header comment; `DragKind = 'card'` exists in `uiStore.ts` but unused |
| Unit tile → map drag (building) | `src/hud/bottom/BuildableUnits.tsx` |
| Cross-boundary DOM→Canvas drop | `src/scene/dnd/types.ts`, `src/scene/lib/ground.ts` (reusable raycast helpers, documented not implemented) |
| Real menu/settings panel | `src/hud/top/TopBar.tsx` |
| Dead code: event-card sprite-sheet slicing (iter. 2) | `src/engine/eventCardGrid.ts`/`.test.ts` — no longer called from anywhere |
| Route-marker placeholder has no real art (iter. 3, by design) | `src/scene/map/tokens/RouteMarkerToken.tsx` |
| Oversized `worker.png` source asset (iter. 3, still unresolved post-3.1 — the on-screen icon doubled in 3.1, the 6000×9000/~17MB source file did not) | `public/assets/markers/special/worker.png` — drawn at icon size, not downscaled at copy time |

**Resolved in Iteration 2**: the Iteration-1 "planet name labels can bleed past the disc edge at
close zoom" polish item is gone — the client no longer draws a name label at all (it's baked into
the planet's face art).

**Resolved in Iteration 2.1**: the "Per-area unit occupancy" seam that used to be listed above
(`UnitGroupTokens.tsx` round-robin display + `AreaMarkers.tsx`'s `onDrop` TODO) is gone —
`UnitGroup.areaIndex` is real data now, seeded per fixture group and updated by
`gameStore.moveUnitGroup` on every area-targeted drop.

**Resolved in Iteration 3**: the stray `BaseMarker` square is gone (component + constants deleted
outright); the z-axis marker's "UV crop, not a real chroma-key" texture defect is fixed by authoring
explicit UVs (still a UV-space technique, not a shader, but the black-margin symptom is gone); the
resource-card panel's "read-only, no worker interaction" limitation is gone — worker tokens can now
be dragged onto per-card snappoints in the new resource modal.

**Resolved in Iteration 3.1**: a fix pass on six numbered defects that live-render checking turned
up in Iteration 3's fixes — the resource summary panel no longer floats over the map (moved inline
into `BottomBar`, its duplicate "MODULES" placeholder deleted); the worker-symbol icon is doubled
in both places it renders; the compact panel's "Unavailable Workers"/"Worker Pool" numbers are no
longer wrongly aligned at the same height; the z-axis half-disc marker is sized to the stub bridge's
own width so it caps the bridge flush instead of floating small and detached (screenshot-matched
against the figma); the enlarged-card lift — ineffective in Iteration 3 — is replaced by a reliable
viewport-height-scaled top anchor; and the resource modal's per-planet cards dropped their
duplicate value overlay, gained default-resource column headers, and moved their snap
targets/worker badges to always-reachable top-left anchors. See
[`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md) for the full list. The
screenshots in `../agents/verification/` predate Iteration 2, 2.1, 3, **and 3.1** and no longer
reflect the current hand/area/marker/resource-panel layout — no fresh screenshots exist yet for any
of the four; Iteration 3.1 itself was verified against two ad hoc defect screenshots
(`../agents/tasks/iteration3/current-2.png`, `.../cards.png`) and the figma, not a fresh capture
of `../agents/verification/`.

**Resolved in Iteration 5**: five defects found in live play (07-live-defects.md) —
**B1** the 4-area *and* 3-area planet `areaIndex`→wedge tables in `src/scene/map/areas.ts` were
transposed (both render *and* drop targets inherited the bug; fixed together, one table); **B2**
the reveal-order chooser could not tell which planet it was revealing on — the console-side fix
was an honest "reveal one of your face-down orders" warning, and the *engine* fix that made the
warning unnecessary (`Command.RevealOrder(player, planet)`, `bf6039b`) landed in the same
iteration, so the warning was retired again (`f3d82ce`) rather than kept as a live known
limitation; **B3** Retreat's menu (`ui-console`-side `groupBy`) now shows the destination planet,
not just a bare area number, before collapsing into the unit-subset editor; **B4** the console's
`DoMenu` now refreshes itself both when it becomes your turn (was stuck on "Nothing to do") and
after your own accepted command (was stuck on the sub-menu you drilled into), plus a
newly-confirmed defect fixed alongside it — opening the panel after a quiet period never refetched
the view; **B5** the parking-modal `×` no longer overlaps the `Clear` button (a shared
`--hud-modal-close-*` CSS custom property, `Modal.css`, published for any future modal header to
consume). Also new: **right-drag camera azimuth rotation** with a double-right-click reset
(`src/scene/lib/orbit.ts`, doc 08), and the **Build overlay step-flow rework** (doc 09) — the
overlay is now driven by `BuildFrame.step` instead of a local counter, gained a Next-step button,
`legal`-sourced Buildings/Modules tiles, a Base page, and the module/base front-face crop table.

**Resolved after Iteration 5** (interim fixes, not a numbered iteration — see this file's
interim-work paragraph near the top): the map's legal-command cache is now keyed on the SEAT, not
just the event sequence — a hotseat turn change used to leave the cache holding the *previous*
seat's (often empty) legal set, which was the root cause behind planet clicks, staging drags,
the Build overlay's Next-step button, and the Buildings/Modules pages all going inert at once
(`src/live/legalCache.ts`); the order reveal-flip animation now plays on `RevealOrder`, not
`ExecuteOrder` (it had regressed to firing on execute); a stale-HTTP-response race that could make a
just-placed planet vanish until an unrelated later placement nudged the view again is fixed
(`liveWiring.ts` is now monotonic in `viewSeq`); the post-reveal "execute or take an event card"
chooser now actually appears (it needed no gesture-matching fix of its own — the legal-cache fix
above was the whole cause); a labels fix threads `view` into all three of this repo's `LabelCtx`
construction sites, so a unit's area suffix (already fixed in `sc-console/core`) actually renders
here too; and a regression IN the reveal-flip fix above — a stale per-planet reveal signal that
never retired, so a brand-new order placed on a planet that had *ever* had any order revealed
rendered instantly revealed, wearing the wrong (previous) order's type — is fixed by having the
signal retire itself on `OrderPlaced`/`OrderReturned`/a new round/a new game. Full account:
[`ui-design/12-live-map.md`](./ui-design/12-live-map.md) §12.11. Separately, the console's persisted
event feed is now keyed on the GAME, not the base URL (one server serves many games over its life at
one base URL, and the old key let a new game's feed rehydrate — and then get wedged shut by — the
previous game's tail): [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) §11.15.

## The console panel (hookup Phase 2)

Landed on top of everything above, as an addition rather than a modification: `src/console/`, a
self-contained real-server console — a browser visualization of the sibling `ui-console` terminal
app — mounted as one extra sibling inside `HudOverlay.tsx`, independent of `EngineClient`/
`gameStore`/`uiStore`/`MockEngineClient` by design. Full detail:
[`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md); summary:

- **Consumption seam**: `ui-browser` depends on the sibling package (`"sc-console":
  "file:../ui-console"`) and imports only `sc-console/core` — built `dist/core/index.js` +
  `dist/core/index.d.ts`, resolved via an `exports["./core"]` map in `ui-console/package.json`.
  `ui-console` was library-ified to support this (a new `src/core/index.ts` public barrel +
  `declaration`/`declarationMap` emit) — no `core` game/session logic changed. `ui-browser` never
  recompiles `ui-console`'s source, and inherits the cross-repo wire-contract drift alarm
  automatically by consuming `core`'s types (no second mirror added here).
- **Transport — superseded, see [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) §11.3**:
  at Iteration 5's landing the game server had no CORS and couldn't be reached cross-origin from a
  browser, so the console issued relative requests (`baseUrl = ''`) behind a same-origin proxy —
  Vite's dev proxy (`vite.config.ts`) and a committed prod reverse-proxy reference config.
  **Interim fix**: the server now implements CORS and the deployment topology gives every game its
  own Route, so cross-origin is now the PRIMARY transport (`134e945`/`2a973c3`) — the dev proxy
  remains, as a dev convenience only. Production identity/token-issuance, an open upstream
  dependency at Iteration 5's landing, is also resolved — the manager's `/join` handoff (see this
  file's interim-work paragraph near the top, and [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) §11.14)
  hands the browser its seat token; manual paste-a-token into `connectionConfig.ts`'s localStorage
  remains only for a locally-run server with no manager in front of it.
- **Session & state**: `ConsoleProvider.tsx` owns the one `GameSession`, StrictMode-safe with a
  deferred one-way `close()`, and — on mount — replays the full persisted connection (seats,
  active seat, hotseat, panel-open; previously only `baseUrl` survived a reload) via a StrictMode-
  safe one-shot `restoreConnection`; `consoleStore.ts` (zustand) is a frozen-shape slice fed by
  `sessionWiring.ts` (callback → store + coalesced view-refresh) and `sessionActions.ts` (seat/
  hotseat/resync/restoreConnection + typed-error → notice mapping). A seat switch/resync/hotseat
  auto-switch resets only the per-seat-redacted **view**; the event feed is a single, monotonic,
  seq-deduped accumulation across every seat's stream for the whole connection, so it survives a
  seat switch instead of reloading from that seat's own (gappy) history — and `lastSeq` now
  advances on every received event, so `DoMenu` (below) rebuilds after your own accepted command
  too. Fully independent of the map side's stores.
- **Panel IA**: a right-edge toggle opens a persistent floating top-right panel (bespoke, not
  `common/Modal.tsx` — it must survive clicking the map) organized as three tabs: **Log**
  (`EventFeed`, default) and **Actions** (`DoMenu`) are primary; **Overview** (all `ui-console`
  screens via `ScreenTabs`/`ScreenView` — seven at Phase 2's landing, nine as of Iteration 5's
  `research`/`eventcards` additions, the tab strip wrapping onto a second row) is demoted to one
  optional tab — a deliberate deviation from the plan's stacked single-column layout, made per user
  direction during the build
  (see [§11.8](./ui-design/11-console-panel.md#118-deviation-from-the-plan-tabbed-not-stacked)).
  `ConnectBar` + a status line are persistent chrome across all tabs.
- **Command menu & editors**: `DoMenu.tsx`'s legal-command drill-down (`buildMenuTree`, a pure
  `menuNav.ts` reducer) → `ConfirmSend.tsx` (label + wire preview + Send/Edit/Back, a pure
  `submit.ts` outcome classifier) → editor drivers (`PaymentEditor`/`CardSetEditor`/`RetreatEditor`/
  `StartingForcesEditor`, plus [Iter. 5, NEW] `ResolutionEditor` for `PlayEventCard`) over
  `sc-console/core`'s pure editors — `PaymentEditor` also renders a worker-availability line and
  cost "need" hints via core's `buildCostOf`/`workerAvailabilityLine`. No client-side rulebook
  anywhere. The manual-compose/raw-send stretch was deferred (a disabled `[manual compose]`
  placeholder marks it). **Historical note, now moot:** an earlier plan to pass `view.orderStacks`
  into `buildMenuTree` so a reveal-order leaf could name its planet was never needed — engine
  `bf6039b` (Iteration 5) changed `RevealOrder` to carry the planet directly
  (`ui-console`'s `catalogOfCommands.ts` now groups it by `planet`), so no client-side
  reconstruction from `orderStacks` was ever required.
- **Tests**: grew the suite from 309 tests (23 files) to 407 tests (34 files) at Phase 2's own
  landing — 11 new files under `src/console/`, including `importBoundary.test.ts` (guards the
  `sc-console/core`-only import boundary) and pure-logic suites for the reducer/classifier/
  selection helpers above. See the top of this file for the current total
  (2130 tests / 117 files, measured on `main`).
- **Phase-3 seam — now LANDED**: `ConsoleProvider` is hoisted to the App root and its
  `GameSession` is shared with the map side: `EngineProvider` swaps in a `SessionEngineClient`
  (view/catalog seam over the session + `src/live/projection/`) whenever live mode is on, and map
  gestures submit through `src/live/commandBridge.ts`. The console panel itself is unchanged
  except for the `pendingConfirm` mailbox (map→console confirm handoff) and the persisted
  "Map: live/mock" toggle in `ConnectBar`. `TODO(phase-prod)` (identity/token issuance) remains
  the one open upstream seam (`connectionConfig.ts`). See
  [`ui-design/12-live-map.md`](./ui-design/12-live-map.md).

## Deeper docs

- [`ui-design.md`](./ui-design.md) — the as-built design doc's overview/scope (§1) plus the
  Contents index into the split files below.
- The full as-built detail lives in [`ui-design/`](./ui-design/), one file per section:
  - [`ui-design/02-architecture.md`](./ui-design/02-architecture.md) — Canvas+DOM hybrid, component
    tree, `gameStore`/`uiStore` state topology, the `engineClient` seam.
  - [`ui-design/03-screen-areas.md`](./ui-design/03-screen-areas.md) — the four HUD chrome areas
    (left rail, bottom bar, main map, top bar) and the play-boundary frame.
  - [`ui-design/04-map-viewport.md`](./ui-design/04-map-viewport.md) — the 3D map: camera, planet
    model pipeline, coordinate system, tokens/attachments, pan/zoom, drag-and-drop.
  - [`ui-design/05-card-display-model.md`](./ui-design/05-card-display-model.md) — the shared
    `<Card>` component, image loading queue, the hand, the shared pop layer.
  - [`ui-design/06-data-contracts.md`](./ui-design/06-data-contracts.md) — `src/engine/types.ts`,
    the planet manifest, fixture content, the palette.
  - [`ui-design/07-design-tokens.md`](./ui-design/07-design-tokens.md) — colors/spacing/radii
    tokens, the placeholder-vs-real-asset table.
  - [`ui-design/08-deviations.md`](./ui-design/08-deviations.md) — where the as-built code differs
    from the original plan, Iteration 2 / 2.1 / 3 / 3.1 summaries.
  - [`ui-design/09-testing.md`](./ui-design/09-testing.md) — test runner, current suite status,
    file-by-file coverage table.
  - [`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md) — open TODO seams,
    resolved-in-iteration notes, remaining known gaps.
  - [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) — the hookup-Phase-2 console
    panel: the `sc-console/core` consumption seam, transport/proxy, session/state, the tabbed
    panel + command menu/editors, tests, and the Phase-3 seam.
  - [`ui-design/12-live-map.md`](./ui-design/12-live-map.md) — the hookup-Phase-3 live map:
    projection + galaxy layout, session unification/live mode, the gesture→command bridge, the
    confirm handoff, boundaries, tests, deviations from the plan.
  - [`ui-design/13-build-modal.md`](./ui-design/13-build-modal.md) — the Build overlay: the
    Building/Parking-space modals, the cart's pure/reactive split, 3D model resolution, the
    processed-icon asset pipeline, and (as of Iteration 4) the real `BuildUnit` wiring.
  - [`ui-design/17-platform-input.md`](./ui-design/17-platform-input.md) — platform input: the
    per-engine table of browser built-ins the app suppresses and which switch reaches which engine,
    the scoped context-menu policy and its console/editable-field carve-outs, and the pointer→click
    activation contract for popovers opened at the pointer's own coordinates.
  - [`ui-design/18-gpu-budget.md`](./ui-design/18-gpu-budget.md) — the asset budget: the build-time
    asset pipeline and card `srcset` variants, the runtime texture cap, the WebGL context admission
    budget, the map's context-loss recovery, and the per-surface renderer settings. Read it before
    adding a `<Canvas>`, a texture load, or an `<img>` pointing at committed art.
- [`../ui-element-hookup-guide.md`](../ui-element-hookup-guide.md) — **the developer guide** for
  building a new UI element and hooking it to real gameplay (mock-first render → live data via the
  projection → acting via the bridge → boundaries/tests), with a worked example and checklist.
- [`../agents/tasks/hookup1-plan/hookup1-phase3/README.md`](../agents/tasks/hookup1-plan/hookup1-phase3/README.md)
  — the **hookup Phase 3 plan** (five docs: live-view-projection, session-unification-and-live-mode,
  map-command-affordances, console-interplay-and-shared-flows, milestones-testing-acceptance). Read
  it for rationale; where it disagrees with the code, `ui-design/12-live-map.md`'s deviations
  section documents the difference and the code wins.
- [`../agents/tasks/hookup1-plan/hookup1-phase2/README.md`](../agents/tasks/hookup1-plan/hookup1-phase2/README.md)
  — the **hookup Phase 2 plan** (four streams: core-consumption-and-transport, console-session-
  and-state, panel-shell-and-screens, command-menu-and-editors). Read it for rationale; where it
  disagrees with the code, [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md)'s
  §11.8 documents the one deviation (a tabbed panel, not the plan's stacked layout) and the code
  wins.
- [`../agents/tasks/iteration5/README.md`](../agents/tasks/iteration5/README.md) — the
  **Iteration 5 plan** (docs 00–09: server/engine re-pin, wire-contract catch-up, M10 command
  layer, M11 event cards, screens/narration, the browser console panel, milestones/acceptance,
  five live defects B1–B5, camera rotation, the Build overlay step-flow rework). Read it for
  rationale/scope boundaries and the measured wire-roster deltas; where it disagrees with the
  code, [`ui-design/11-console-panel.md`](./ui-design/11-console-panel.md) and
  [`ui-design/10-known-limitations.md`](./ui-design/10-known-limitations.md) document the
  difference and the code wins. Live end-to-end verification against a running server:
  [`../agents/tasks/iteration5/live-verification.md`](../agents/tasks/iteration5/live-verification.md).
- [`../agents/tasks/iteration4/README.md`](../agents/tasks/iteration4/README.md) — the **Iteration 4
  plan** (five items across four streams: marker-art processing, resource-modal coupling, Minerals/
  Requested-Available, parking→map placement). Read it for rationale/scope boundaries; where it
  disagrees with the code — including its own baseline claim about this file
  (`docs/design/summarization.md` §5) — the code wins, and [`ui-design/08-deviations.md`](./ui-design/08-deviations.md)'s
  Iteration 4 section documents the difference, including the two deviations the plan didn't
  anticipate (a live `flow.stack` bug in the sibling `rulesEngine`, and the id-space split).
- [`../agents/tasks/iteration3.1/README.md`](../agents/tasks/iteration3.1/README.md) — the
  **Iteration 3.1 plan** (a short fix pass, three streams: resource-panel relocation + worker art +
  modal detail, z-axis marker sizing, enlarged-card top-anchor). Read it for rationale/screenshot
  evidence; where it disagrees with the code, [`ui-design/08-deviations.md`](./ui-design/08-deviations.md)'s
  Iteration 3.1 note documents the difference and the code wins.
- [`../agents/tasks/iteration3/README.md`](../agents/tasks/iteration3/README.md) — the **Iteration 3
  plan** (four work streams: scene markers & snappoints, z-axis rework, resources/worker-pool/
  modal, card display & hand polish). Read it for rationale/alternatives-considered; where it
  disagrees with the code, [`ui-design/08-deviations.md`](./ui-design/08-deviations.md)'s
  Iteration 3 note + table documents the difference and the code wins.
- [`../agents/tasks/iteration2/README.md`](../agents/tasks/iteration2/README.md) — the **Iteration 2
  plan** (four work streams: data model & assets, planets/areas/snappoints, cards & hand,
  resources & faction UI). Read it for rationale/alternatives-considered; where it disagrees with
  the code, [`ui-design/08-deviations.md`](./ui-design/08-deviations.md)'s Iteration 2 note + table
  documents the difference and the code wins.
- [`../agents/tasks/implementation-init/`](../agents/tasks/implementation-init/README.md) — the
  **original (Iteration 0) plan** this was originally built from (01–08).
- [`main-screen-figma.png`](./main-screen-figma.png) — the reference mockup.
- [`../agents/verification/`](../agents/verification/) — screenshots of the running app (predate
  Iteration 2, 2.1, 3, and 3.1 — see above).
