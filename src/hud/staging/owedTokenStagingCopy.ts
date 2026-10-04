/**
 * The owed-token staging tiles' instructions — their own module so the component files export only
 * components (fast refresh) and the tests read the SAME strings the components render (the
 * convention `hud/installation/installationStagingCopy.ts` follows).
 */

export function conquestPointTokenStagingHint(owed: number | null): string {
  const what = owed && owed > 1 ? `your ${owed} special conquest-point tokens` : 'your special conquest-point token'
  return `Tactical Mastery — place ${what}: drag one onto a highlighted area (one that provides no conquest points yet), or tap one.`
}
