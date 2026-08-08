/**
 * eventCardBranchLabels — the ONE place a R-D branch row's text comes from (iteration 12, M1; doc
 * `.../iteration12/07-implementation-seams.md` §4).
 *
 * ── The constraint this file exists to satisfy ───────────────────────────────────────────────
 * **This repo does not hand-write user-facing command text.** Every existing string comes from
 * `labelCommand` / `describeResolution` / `labelCost` in `sc-console/core`. A branch row breaks
 * that chain for one specific reason: a branch is **not a candidate**. `describeResolution`
 * (`labels.ts:195`) takes an `EventCardResolution`, and at branch time the player has not chosen
 * one — they are choosing between two *kinds* of action (R-D: Emergency Rerouting's "move my
 * transports" vs "gain a new one"), which is exactly the shape `resolutionModelsFor` returns as a
 * two-element array and which core has no labeller for.
 *
 * So the decision, made once and recorded here so nobody invents strings at a call site: **a branch
 * row is labelled from the `ResolutionModel` it represents**, by this pure function, with exactly
 * one line per model kind, each built from the model's **own numeric fields** — never from a card
 * name, never from an effect, never from a candidate.
 *
 * This is a NEW vocabulary, not a duplicate of an existing one, and that is why it gets its own
 * file with its own test rather than being inlined into `EventCardOptionsRow.tsx`. **If
 * `sc-console/core` later grows a `describeResolutionModel`, this module is the one place to
 * delete** — and its callers already thread the `LabelCtx` that function will want.
 *
 * ── Only reached when a card has MORE THAN ONE model ─────────────────────────────────────────
 * A single-model card never shows a branch row: its plan goes straight to `{kind:'target'}`. That
 * is `eventCardPlay.ts`'s rule, not this module's, and it is pinned there by a named test (Stellar
 * Maelstrom — one model — must never produce `{kind:'branch'}`).
 *
 * No React, no store, no I/O — see the colocated `eventCardBranchLabels.test.ts`.
 */
import type { LabelCtx, ResolutionModel } from 'sc-console/core'

/**
 * `relocateTransports` → `Move up to 2 transports`, `chooseRoute` → `Choose route`.
 *
 * The fallback is deliberate and total: an unlisted model kind gets its own kind name,
 * sentence-cased, rather than a thrown error or an empty row. That is the same honest-degradation
 * polarity the rest of this feature uses — a row the player can read and press beats a crash inside
 * a render, and the kind name is at least TRUE.
 */
function sentenceCase(kind: string): string {
  const spaced = kind
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    // …and again for an acronym run followed by a word, so `swapZAxis` reads "swap z axis" rather
    // than "swap zaxis". Two passes, because one regex cannot split both boundaries.
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/**
 * The button-area label for one branch of a split-effect card.
 *
 * `ctx` is threaded but currently unread: every line below is built from the model's own numeric
 * fields, which need no catalog. It is in the signature on purpose — this module's stated exit
 * condition is core growing a `describeResolutionModel(model, ctx)`, and every call site already
 * passing the shared `liveLabelCtx()` is what makes that a one-line deletion rather than a
 * signature change rippling through three files.
 */
export function branchLabel(model: ResolutionModel, ctx: LabelCtx): string {
  void ctx
  switch (model.kind) {
    case 'relocateTransports':
      return `Move up to ${model.max} transports`
    case 'gainTransports':
      return `Gain ${model.count} free transport${model.count === 1 ? '' : 's'}`
    case 'gainUnits':
      return 'Place granted units'
    case 'depleteAreas':
      return `Deplete up to ${model.max} areas`
    case 'relocateUnits':
      return `Move up to ${model.max} units`
    default:
      return sentenceCase(model.kind)
  }
}
