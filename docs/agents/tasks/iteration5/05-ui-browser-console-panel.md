# 05 — Stream 5: the `ui-browser` console panel

Depends on Stream 3 (the new editor aspect) and Stream 4 (screens/banner). File paths relative to
`ui-browser/src/console/` unless stated.

## 0. What this stream is *not*

Most of M10/M11 reaches the browser **for free**. `src/console/**` consumes `sc-console/core`;
the command specs, menu tree, labels, serializer, formatters, rejection messages and screen
builders all live there. This stream is only the React surface that has no core equivalent:

| Concern | Where it already lives | Browser work |
|---|---|---|
| 17 new commands in the menu | `core`'s `COMMAND_SPECS` + `buildMenuTree` | **none** — `DoMenu` renders whatever the tree yields |
| 32 new event lines | `core`'s `formatEvent` | **none** — `EventFeed` is untouched |
| 22 new rejection blocks | `core`'s `formatRejection` | **none** |
| Payment for `PurchaseTechnology`/`UseIndustrialStrategy` | `core`'s `paymentEditor` | **none** — `PaymentEditor.tsx` is a thin driver |
| `UseSpecializedStrategy`'s card set | `core`'s new `recoverableCardChoices` | one `switch` in `CardSetEditor.tsx` (§2) |
| **`EventCardResolution`** | `core`'s new `resolutionEditor.ts` | **a new component** (§3) |
| Screens / banner / default-screen | `core`'s new builders | wiring only (§4) |

If a task in this stream starts to look like "reimplement X for the browser", stop — it belongs in
`ui-console/src/core/`.

## 1. The boundary rules (unchanged, enforced by tests)

`importBoundary.test.ts` guards them; do not weaken it:

- `src/console/**` imports **only** `sc-console/core` from the sibling — never `ui-console/src/tui`,
  never a `*.test.ts`, never `node:*`.
- The panel is independent of `gameStore`/`uiStore`/`EngineClient`. `consoleStore` is its own slice.
- `src/hud/**` may not import `sc-console/core`; `src/live/**` may. Nothing in this stream changes
  that, because nothing in this stream touches `hud/` or `live/`.

## 2. `CardSetEditor.tsx` — one branch

`UseSpecializedStrategy` reuses the `cardSet` aspect but a different source list (own discard +
own draw pile, not hand — doc 03 §2.2). Add a `switch (command['@type'])` picking
`recoverableCardChoices` vs `cardSetChoices`, and surface the per-row source label the core builder
returns. Keep the component otherwise unchanged.

## 3. `ResolutionEditor.tsx` — the one real new component

Driven entirely by `core`'s pure `resolutionModelFor` / `toResolution`. It renders whichever of
the ~12 `ResolutionModel` kinds it is handed; it decides nothing.

### 3.1 Shape

```tsx
// editorTypes.ts — the shared EditorProps already carries { command, view, catalog, onDone, onBack }
export function ResolutionEditor(props: EditorProps) {
  // 1. model = resolutionModelFor(card, def, candidates, view, catalog)
  // 2. render the matching sub-form (below)
  // 3. onDone(withResolution(command, card, toResolution(model, selection)))
}
```

Register it in `ConfirmSend.tsx`'s `editorFor(aspect, props)` switch under the new
`'eventCardResolution'` aspect, alongside the four existing editors. `menuNav.ts`'s
`editableAspects(command)` reads the spec, so it picks the new aspect up automatically once doc 03's
spec lands.

### 3.2 Sub-forms — reuse, don't invent

| Model kind | UI |
|---|---|
| `gainUnits` | radio list of printed OR-branches + a destination picker (planet → area) |
| `gainTransports` | multi-select over routes, with `count` enforced *visually* (a counter, not a hard block — the server validates) |
| `depleteAreas` | multi-select over areas, `max` shown |
| `undepleteArea` | single select + an explicit "none" option |
| `relocateTransports` | a row per own transport, each with a route select; unmoved rows keep their current route |
| `chooseRoute` | single select |
| `swapZAxis` | two endpoint selects (route + major/minor) |
| `relocateUnits` | multi-select over one source area's units + destination picker; "move none" as an explicit choice |
| `purchaseBuildingOrModule` | upgrade select, then **mount `PaymentEditor` inline** (or hand off to it) |
| `purchaseTechnology` | tech select + `addOneToHand` checkbox + payment |
| `chooseOpponentsEventCard` | grouped-by-owner card list |
| `endDrawsNear` | two radio branches (see doc 03 §7.4 — the recursive branch is limited this iteration) |
| `none` | render nothing; the leaf should never have opened an editor at all — if it does, that's a grouping bug, and the component should say so rather than silently succeed |

The two purchase kinds nest a payment. Do **not** duplicate `PaymentEditor`'s logic; either render
it as a child with the resolution's own `payment` slice, or run it as a second editor step. Pick
one and comment why.

### 3.3 Deviation is allowed

Same contract as `PaymentEditor`: the user may submit something not offered. Seed from a candidate,
allow edits, let `IllegalEventCardResolution` explain. Do not disable the Send button based on any
client-side check.

## 4. Wiring (all small, all tested)

| File | Change |
|---|---|
| `consoleStore.ts` | `ScreenKey` += `'research' \| 'eventcards'` (doc 04 Option A). Nothing else in the store's frozen shape changes — **do not** add event-card state here; it comes from `view`. |
| `screenBuilders.ts` | two dispatch cases |
| `screenSelection.ts` | `ResearchFrame` → `research`; Regrouping at `PLAY_EVENT_CARDS` or with a pending strategy roster → `eventcards` |
| `contextBanner.ts` | `ResearchFrame` case; Planning/Regrouping pending rosters; `battleBanner` gains `pendingAdaptiveDraw` + `mustPlayCardsFirstFaceUp` |
| `ScreenView.tsx` | two tabs in `ScreenTabs` — watch the tab strip's width at the panel's default size; seven tabs already crowd it, nine will wrap (a CSS-only fix, or a scrollable strip) |
| `DoMenu.tsx` | **no logic change expected**. It rebuilds the tree whenever `lastSeq` advances and renders `MenuNode`s. Verify the collapsed-leaf path (`leafOpensEditor`) fires for the new aspect — that helper reads the spec, so it should. |
| `ConfirmSend.tsx` | register `ResolutionEditor` in `editorFor` |
| `editorTypes.ts` | no shape change expected; confirm `EditorProps` carries enough (it has `command`, `view`, `catalog`) — the resolution editor also needs the **offered candidate list**, which is *not* currently threaded. See §4.1. |

### 4.1 Threading the candidates — the one plumbing decision

The resolution editor needs the sibling commands that were collapsed into its leaf (doc 03 §6's
second input). `EditorProps` today carries only the single chosen command.

Recommended: put the candidates on the **`MenuNode`** at collapse time (`grouping.ts` already
computes `collapsedCount`; carrying `collapsedCommands` alongside is a small, honest extension of a
core type) and thread them through `menuNav`'s confirm screen into `EditorProps.candidates?:
Command[]`. That keeps the browser and the TUI reading the same source and avoids a second
`legal-commands` fetch.

Rejected alternative: re-fetch `legal-commands` inside the editor and filter. It races the store's
`legalSeq` and duplicates work the menu already did.

## 5. What deliberately stays out

- **No new panel tab.** Log / Actions / Overview stay as they are; the new screens are Overview
  sub-tabs. The tabbed IA was a deliberate deviation from the Phase-2 plan
  (`ui-design/11-console-panel.md` §11.8) and is not reopened here.
- **No map affordance.** A Research order, a module purchase, a played Event card have no map
  gesture this iteration (README §5). If one is wanted, it goes through
  [`../../../ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md) in Iteration 6.
- **No `pendingConfirm` mailbox changes.** The map→console handoff (`live/confirmHandoff.ts`) is
  untouched because no new map gesture exists to hand off.

## 6. Tests

New/extended, all colocated per this repo's convention:

- `ResolutionEditor.test.tsx` — **or**, preferably, keep the component thin enough that the real
  coverage lives in `core`'s `resolutionEditor.test.ts` and the browser test only asserts
  "renders the right sub-form per model kind and calls `onDone` with what `toResolution` returned".
  This repo's stated preference is a pure module + colocated test over a DOM test; honour it.
- `screenBuilders.test.ts`, `screenSelection.test.ts`, `contextBanner.test.ts` — extended.
- `importBoundary.test.ts` — unchanged, must still pass (it is the canary for someone reaching into
  `ui-console/src/tui` for a prompt helper).

## 7. Documentation to update when this lands

- [`../../../design/ui-design/11-console-panel.md`](../../../design/ui-design/11-console-panel.md) —
  the panel's as-built section: the fifth editor, the two new Overview screens, the new banner cases.
- [`../../../design/summarization.md`](../../../design/summarization.md) — the `console/` folder map
  entry and the test-count line. **Measure, don't copy** the previous number.
- `ui-console/docs/design/{05-command-layer,06-formatting-and-screens,08-drift-alarm}.md` — the
  roster counts (48→65, 83→115, 96→118), the new editor, the new screens.
- [`../../../design/ui-design/08-deviations.md`](../../../design/ui-design/08-deviations.md) — any
  deviation this iteration takes from this plan, in the established one-paragraph form.

## 8. Definition of done

- [ ] `npm run build` (after rebuilding `ui-console`), `npm run lint`, `npm test` all clean.
- [ ] The Actions tab can drive a full Regrouping Step 8 with a resolution-bearing Event card,
      end to end, against a real server — including a deliberate illegal resolution to confirm the
      rejection renders with its new bespoke message.
- [ ] A screenshot of the resolution editor open, in the panel, at its default size, committed
      beside this plan. (Iterations 3, 3.1 and 4 each shipped work nobody had looked at; this is
      the cheapest guard against repeating that.)
