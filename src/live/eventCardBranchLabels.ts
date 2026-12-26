/** eventCardBranchLabels — the ONE place a R-D branch row's text comes from. */
import type { LabelCtx, ResolutionModel } from 'sc-console/core'

/**
 * `relocateTransports` → `Move up to 2 transports`, `chooseRoute` → `Choose route`.
 *
 * The fallback is deliberate and total: an unlisted model kind gets its own kind name,
 * sentence-cased, rather than a thrown error or an empty row.
 */
function sentenceCase(kind: string): string {
  const spaced = kind
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    // …and again for an acronym run followed by a word, so `swapZAxis` reads "swap z axis" rather
    // than "swap zaxis". Two passes, because one regex cannot split both boundaries.
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** The button-area label for one branch of a split-effect card. */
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
