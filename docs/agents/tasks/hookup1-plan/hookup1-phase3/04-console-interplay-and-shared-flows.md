# Stream D — Console interplay & shared flows

**Goal:** the glue that makes the two surfaces feel like one client: map gestures that need
confirmation or editors reuse the console panel's existing flow; rejections and notices surface
on the map; live mode makes the remaining HUD panels truthful instead of subtly wrong.

## 4.1 The confirm/editor handoff (`openConfirmFor`)

Today the ConfirmSend → editors flow is reachable only by drilling `DoMenu`'s tree (its state is
component-local via `menuReducer`, deliberately not in `consoleStore`). Phase 3 needs a second
entry: *"here is a fully-formed command the map picked — confirm/edit/send it."*

Design (smallest honest extension, preserving Phase 2's "menu state stays component-local"
decision):

- `consoleStore` gains one field at the extension point the Phase-2 comment already marks:
  `pendingConfirm: Command | null` + `setPendingConfirm`. This is a *mailbox*, not menu state.
- A new `src/live/confirmHandoff.ts` exposes `openConfirmFor(cmd)`: sets `pendingConfirm`, opens
  the panel (`consoleStore.open`), switches it to the **Actions** tab. (Tab state is local to
  `ConsolePanel`; give it a narrow imperative channel — e.g. `ConsolePanel` subscribes to
  `pendingConfirm` becoming non-null and activates Actions itself — rather than lifting
  `activeTab` into the store.)
- `DoMenu` consumes the mailbox: when `pendingConfirm` is set, it renders the existing
  `ConfirmSend` for that command (same edit/editor routing driven by the command spec's
  `editable` aspects, same `runSubmit` classification, same rejection loop), clearing the mailbox
  on send/back. A command with a collapsed-editor aspect (e.g. `BuildUnit`'s payment) opens its
  editor exactly as a menu-selected leaf would.
- After a successful send the panel **stays open** on Actions (the user may be mid-build with
  more steps); the map has already moved via the re-seed loop.

This gives `BuildUnit` (Stream C §3.5), and any future payment/set-bearing map gesture, the full
existing editor stack — `PaymentEditor` with worker-availability + cost hints included — with
zero duplicated flow logic.

## 4.2 Rejections & notices on the map (`src/live/hud/LiveToasts.tsx`)

Map-initiated `submitDirect` outcomes need a surface that doesn't require the panel to be open:

- A small transient toast layer (top-center over the play area, `[PLACEHOLDER]` styling,
  pointer-events none, auto-dismiss ~6s) rendering:
  - rejections via `core`'s `formatRejection` (the same 3-line block: headline, bespoke
    explanation, rule id),
  - transport errors via the same typed-error → message mapping `sessionActions` uses (reuse its
    helper; extract if currently private),
  - nothing on success — the board moving *is* the feedback (matching the console's own
    "events narrate, never re-print" discipline).
- Everything also lands in `consoleStore.notices` (existing cap-20 path) so the panel's history
  agrees with what flashed by.

## 4.3 The resource modal & worker pool in live mode

Per the load-bearing fact (README): **no standalone worker-placement command exists.** Live-mode
policy for the existing surfaces:

- **Compact `ResourceSummaryPanel`:** already truthful — projected `workers` +
  `resourceSummary` render verbatim. No change.
- **`ResourceModal`:** becomes **read-only** in live mode — per-card `workersPlaced` (projected
  from `workerPool.working`) displays exactly as today, but the worker drag source is disabled
  and the snap overlays don't register (one `isLive` prop / hook check at the DnD wiring, mock
  path untouched). A one-line hint in the modal footer: *"workers are assigned when paying for
  builds — see the console's payment step"*.
- **Stretch (documented, not built):** when a `PaymentEditor` is open for a pending command,
  re-enable the modal's DnD as a *visual front-end to that editor's state* (drag worker onto a
  card ⇔ `inc(card)`). This is the one place the iteration-3 DnD investment could meet the real
  rules; it needs the editor state lifted out of `PaymentEditor.tsx`'s component scope, so it is
  explicitly deferred — the mailbox architecture (4.1) leaves room for it.

## 4.4 HUD truthfulness sweep (live mode)

Small fixes so live data renders honestly on the existing chrome — each is a targeted touch, not
a redesign:

- **`TopBar`:** render `'SETUP'`/`'GAME_OVER'` phases (Stream A extends the `Phase` union; the
  phase strip must not crash/misrender on them). Round `0`→"Setup" labeling choice documented in
  the component.
- **`LeftRail`/`PlayerOverviewCard`:** already keyed off `players`/`isActive` — verify the
  projected `colorIndex`/`heroArt`/`isActive` drive it correctly for 2–6 real players (the mock
  always had a fixed roster; a 2-player live game must not render phantom opponents).
- **`CardHand`:** renders projected real hand ids; with the placeholder card face (Stream A
  §1.6) for art-less cards. Hand *gestures* (playing combat cards) stay display-only — combat is
  console territory this phase (scope guard).
- **`EventCardsInPlay` / `DrawDiscardPiles`:** projected counts/ids; discard-top absent by
  design (unordered wire set — the existing `CardBack` fallback covers it).
- **`BuildableUnits`:** in live mode, tiles render the projected race roster; a subtle
  "buildable now" affordance (draggable vs. inert) driven by whether any legal `BuildUnit`
  exists for that def in `liveStore.legal` — presence-check only, no rule math.
- **Console `ConnectBar`:** gains the "Map: live/mock" toggle (Stream B) — visually part of this
  stream's chrome polish.

## 4.5 Docs to update as Phase 3 lands

Follow the established pattern (the plan is newest and wins until landed; then the as-built docs
win):

- `ui-browser/docs/design/summarization.md` — a "Hookup Phase 3" section: the `src/live/`
  subsystem, live-mode policy, the projection seam, gesture→command map, updated test counts.
- A new `ui-design/12-live-map.md` (sibling of `11-console-panel.md`) with the full as-built
  detail; `11-console-panel.md` §11.9 updated from "seam, not pre-wired" to a pointer.
- `ui-design/10-known-limitations.md` — the open items from [`05 §5.5`](./05-milestones-testing-acceptance.md)
  (card-art manifest, batching drags, payment-editor DnD stretch, combat-on-map).
- `ui-console/docs/design/02-architecture.md` — one paragraph noting Phase 3 consumes `core`
  from the map bridge as well (still exclusively through the barrel), plus any symbols added to
  the barrel (e.g. the reveal-order planet helper, Stream C §3.4).

## 4.6 Tests

| Test | Proves |
|---|---|
| `confirmHandoff.test.ts` | Mailbox set → panel opens → DoMenu renders confirm for the injected command → clear on send/back; editor routing for an `editable` command (fake session). |
| `LiveToasts` logic test | Outcome → rendered lines (pure formatting path; reuse `formatRejection` fixtures). |
| `ResourceModal` live-mode test | DnD disabled flag: no snap registration when live; mock path untouched (existing tests keep passing). |
| Existing console suites | **Unchanged and green** — `menuNav`/`submit`/`sessionActions`/`consoleStore` (the mailbox field is additive; `consoleStore.test.ts` extends for it). |
