/**
 * THE display name of each resource type (Iteration 4, doc .../iteration4/03 §2). Terminology:
 * the blue resource is called **Minerals**, never "Crystal" — matching the engine's own wire
 * `ResourceType = 'MINERAL' | 'GAS'` (`sc-console/core`). The internal ui `ResourceType` id
 * stays `'crystal'` for now (297 occurrences across 29 files — CSS class names, asset paths,
 * mock fixtures, eight test files; see doc 03 §2 for the deferral rationale); this module is the
 * ONE place the two spellings meet, in the spirit of the existing "conquest, never siege"
 * guardrail (`docs/design/summarization.md`'s Conventions & guardrails section).
 *
 * Every user-visible string that names a resource type routes through `RESOURCE_LABEL`, never a
 * hand-written "Crystal"/"crystal" literal — `resourceLabels.test.ts` pins both values so a
 * regression (someone typing "Crystal" again) is caught immediately, mirroring
 * `buildTrackIcons.test.ts`'s track→file contract pin.
 */
import type { ResourceType } from '../../engine/types'

export const RESOURCE_LABEL: Record<ResourceType, string> = { crystal: 'Minerals', gas: 'Gas' }
