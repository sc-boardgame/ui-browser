import { describe, expect, it } from 'vitest'
import { LEADER_SLUGS, FACTION_BY_SLUG } from '../../state/factions'
import { FACTION_COPY, shieldsText } from './factionCopy'

const RULE_ID_PATTERN = /^[A-Z]{3,4}-B[GW]-\d{3}$/

const ALL_FACTIONS = LEADER_SLUGS.map((slug) => FACTION_BY_SLUG[slug])

describe('FACTION_COPY', () => {
  it('has exactly the six known factions', () => {
    expect(new Set(Object.keys(FACTION_COPY))).toEqual(new Set(ALL_FACTIONS))
    expect(Object.keys(FACTION_COPY).length).toBe(6)
  })

  it.each(ALL_FACTIONS)('%s has a non-empty leaderName', (faction) => {
    expect(FACTION_COPY[faction].leaderName.length).toBeGreaterThan(0)
  })

  it.each(ALL_FACTIONS)('%s blurb is at most 120 characters', (faction) => {
    expect(FACTION_COPY[faction].blurb.length).toBeLessThanOrEqual(120)
  })

  it.each(ALL_FACTIONS)('%s ability cites a rule id matching the rulesEngine format', (faction) => {
    expect(FACTION_COPY[faction].ruleId).toMatch(RULE_ID_PATTERN)
  })

  it('describes Shields with the numbers of custom rules', () => {
    expect(shieldsText(3, 1)).toBe(FACTION_COPY.ALDARIS.ability)
    expect(shieldsText(3, 2)).toContain('draw 1 extra Combat card (3 total, instead of 2)')
    expect(shieldsText(2, 2)).toContain('draw 2 Combat cards whenever you defend')
  })

  it('the two leaders of a race that share a printed ability say the same thing', () => {
    expect(FACTION_COPY.MENGSK.ability).toBe(FACTION_COPY.RAYNOR.ability)
    expect(FACTION_COPY.MENGSK.ruleId).toBe(FACTION_COPY.RAYNOR.ruleId)
    expect(FACTION_COPY.OVERMIND.ability).toBe(FACTION_COPY.KERRIGAN.ability)
    expect(FACTION_COPY.OVERMIND.ruleId).toBe(FACTION_COPY.KERRIGAN.ruleId)
    expect(FACTION_COPY.TASSADAR.ability).toBe(FACTION_COPY.ALDARIS.ability)
    expect(FACTION_COPY.TASSADAR.ruleId).toBe(FACTION_COPY.ALDARIS.ruleId)
  })
})
