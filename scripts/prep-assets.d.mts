// Co-located ambient declaration for `prep-assets.mjs` (a plain Node script with no other
// type-checking of its own). Exists solely so `coinModel.test.ts` can import the one exported
// pure helper (`stripObjLineElements`) with a real type instead of `tsc -b` reporting TS7016
// ("implicitly has an 'any' type") — kept minimal (just the one export a test needs), not a
// full re-declaration of the script's internals.
export declare function stripObjLineElements(text: string): string
