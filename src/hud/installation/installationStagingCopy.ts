/**
 * The installation staging tile's instruction [sc-boardgame/ui-browser#100] — its own module so the
 * component file exports only components (fast refresh) and the tests read the SAME string the
 * component renders, the convention `live/setupTurn.ts`'s `WAITING_FOR_OTHER_PLAYER` set.
 */
export function installationStagingHint(name: string): string {
  return `Place your ${name} token — drag it onto a highlighted area (a friendly area without a base), or tap one.`
}
