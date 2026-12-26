/**
 * THE display name of each resource type. Terminology: the blue resource is called **Minerals**,
 * never "Crystal" — matching the engine's own wire `ResourceType = 'MINERAL' | 'GAS'`
 * (`sc-console/core`). The internal ui `ResourceType` id stays `'crystal'` for now; this module
 * is the ONE place the two spellings meet, in the spirit of the existing "conquest, never siege"
 * guardrail.
 */
import type { ResourceType } from '../../engine/types'

export const RESOURCE_LABEL: Record<ResourceType, string> = { crystal: 'Minerals', gas: 'Gas' }
