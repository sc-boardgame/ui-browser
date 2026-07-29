# 09 — Stream G: a reusable confirmation modal

**Goal.** One generic, attention-demanding "are you sure?" overlay — centred, red, dotted border —
with Confirm and Deny buttons, openable on demand from anywhere. First consumer: the destroy
actions (doc 08). Not destroy-specific in any way.

This is deliberately the *smallest* doc in the iteration: the whole point is that it reuses
`hud/common/Modal.tsx` rather than becoming a fourth bespoke overlay.

---

## 1. Reuse `Modal`, don't fork it

The hookup guide §1.6 is explicit: *"A detail view over the board reuses
`src/hud/common/Modal.tsx` (generic, feature-free — pass `placement` to reposition) portaling into
the shared pop-layer node. Don't build a bespoke overlay unless you have a specific reason not to —
and if you do, document why."*

`ConfirmModal` has **no** such reason. It needs exactly what `Modal` already provides: a pop-layer
portal, focus capture with restore-to-opener, Escape-to-dismiss, click-away, and a `placement`
override. Build it as a thin component *over* `Modal`, with its own CSS class for the red/dotted
treatment — the same relationship `ResourceModal` has to `Modal`.

Two `Modal` behaviours to configure rather than inherit blindly:

- **`dismissOnClickAway={false}`.** A destructive confirmation must not be dismissable by a stray
  click on the map. Escape-to-deny is fine and should stay on (it maps to Deny, §3).
- The existing `.hud-modal__close` `×` renders unconditionally. For a confirm dialog it is a third,
  ambiguous exit next to Confirm/Deny. Either suppress it via CSS in the confirm's own class, or
  treat it as Deny. **Pick one and say which** — do not leave a button whose meaning is undefined.

---

## 2. Where the state lives — the boundary problem, solved properly

The first consumer (destroy, doc 08) is driven from `src/live/**`, and **`live/**` may not import
`hud/**`** (`importBoundary.test.ts` rule 2). That is exactly the constraint that forced
`CommandChooser` to re-implement its own popover instead of reusing `Modal`
(`live/hud/CommandChooser.tsx`'s header documents the deviation).

**Do not repeat that.** Split the component from its state:

| Piece | Lives in | Why |
|---|---|---|
| `confirmStore` — the request mailbox | **`src/state/confirmStore.ts`** | `live/**` → `state/**` is an allowed edge (`liveGestures.ts` already imports `state/gameStore`), and so is `hud/**` → `state/**` |
| `ConfirmModal.tsx` + `.css` — the rendering | `src/hud/common/` | It is generic HUD chrome, and it needs `Modal` |

This is the **`state/placementStore.ts` precedent verbatim** — that store's own header says it
*"lives in `state/` (not `hud/` or `scene/`) because both `scene/**` and `hud/**` need it and there
is no established `hud ↔ scene` edge."* Same reasoning, same shelf. Cite it in the new file's
header so the placement reads as a decision rather than a coincidence.

`<ConfirmModal/>` mounts once, unconditionally, in `HudOverlay.tsx` beside the other pop-layer
consumers, and renders nothing when there is no request.

---

## 3. API — resolve a promise, don't store a callback

```ts
export interface ConfirmRequest {
  /** Short imperative title, e.g. "Destroy this unit?" */
  title: string
  /** Optional one-line detail, e.g. the unit's display name + its area. */
  detail?: string
  confirmLabel?: string   // default 'Confirm'
  denyLabel?: string      // default 'Deny'
}

/** Open the confirm modal and resolve TRUE on confirm, FALSE on deny/Escape/dismiss. */
export function requestConfirm(req: ConfirmRequest): Promise<boolean>
```

A promise-returning request reads far better at the call site than a stored callback:

```ts
if (!(await requestConfirm({ title: 'Destroy this unit?', detail: label }))) return
```

**Rules the store must hold to, each of which is a real failure mode:**

1. **Every path resolves exactly once.** Confirm → `true`; Deny, Escape, `×`, and unmount →
   `false`. A promise that never settles silently wedges the caller (doc 08's destroy flow
   `await`s it before submitting).
2. **One request at a time.** A second `requestConfirm` while one is open should resolve the *new*
   one `false` immediately (reject the interruption) rather than stacking dialogs or clobbering the
   pending promise. Two overlapping destructive confirmations is a state nobody wants to reason
   about.
3. **Deny is the safe default.** Anything ambiguous resolves `false`.

Keep the store free of any knowledge of *what* is being confirmed — no command types, no entity
ids. The caller composes `title`/`detail` and owns what happens on `true`. That is what makes it
reusable rather than a destroy dialog wearing a generic name.

---

## 4. Look: red, dotted, centred

Per the brief — *"red, dotted border, immediately grasping attention"*.

```css
.hud-modal--confirm {
  border: 2px dashed var(--confirm-danger);      /* new token in index.css */
  box-shadow: 0 8px 40px rgba(0, 0, 0, 0.7), 0 0 0 100vmax rgba(0, 0, 0, 0.35);
}
```

Applied via `Modal`'s existing additive `className` prop (`Modal.tsx:52-56`) — the same mechanism
`hud-modal--placement-drag` uses. `Modal` stays feature-free; the caller decides.

- **Add the red as a token** (`--confirm-danger`) in `index.css` beside the existing accent vars,
  not as an inline literal — the repo's standing convention, and doc 08's hover highlight needs the
  *same* red so the two read as one action.
- **Centre it** via a placement. `ModalPlacement` (`Modal.tsx:31-38`) has `top/left/right/bottom/
  width/height` but no `transform`, so true centring needs one additive field:

  ```ts
  transform?: string   // additive; Modal.tsx:118-125 already spreads placement into the style object
  ```

  ```ts
  const CONFIRM_PLACEMENT: ModalPlacement = {
    top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
    width: 'min(440px, 34vw)', height: 'auto',
  }
  ```

  `height: 'auto'` is **required** for the same reason doc 06 §2.3 gives — `.hud-modal` hard-codes
  `height: var(--modal-h)` and would otherwise render a short dialog 80vh tall.

- The `0 0 0 100vmax` shadow trick gives a scrim without a second DOM node or any `Modal` change.
  If that reads as too clever, a plain sibling `<div>` inside the portal is fine — but then it must
  not swallow the click-away the modal deliberately disables.

---

## 5. Accessibility, briefly

`Modal` already sets `role="dialog"`, `aria-modal="true"`, `tabIndex={-1}`, and focuses the panel on
open. Two additions specific to a confirm:

- Pass a meaningful `ariaLabel` (the `title`), not the default `'Dialog'`.
- **Focus the Deny button** on open, not Confirm — a stray Enter must not destroy a unit.

---

## 6. Test bar

| Test | File | Kind |
|---|---|---|
| `requestConfirm` resolves `true` on confirm, `false` on deny | `confirmStore.test.ts` (new) | pure |
| Escape and dismiss both resolve `false` | `confirmStore.test.ts` | pure |
| A second request while one is open resolves the new one `false`; the first stays pending | `confirmStore.test.ts` | pure — pins §3.2 |
| Unmount/clear resolves any pending promise `false` (never leaks a hung promise) | `confirmStore.test.ts` | pure — pins §3.1 |
| `CONFIRM_PLACEMENT` sets `height: 'auto'` | with doc 06's `buildLayout.test.ts` sibling | new — guards §4's trap |

The store is pure and DOM-free, so it gets real tests; `ConfirmModal.tsx` itself needs none beyond
that, per the repo's prefer-a-pure-module convention (hookup guide §4.4).
