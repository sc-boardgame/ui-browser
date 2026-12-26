import { LEADER_NAME_BY_FACTION, type Faction } from '../../state/factions'

/** Hand-authored UI copy — NOT game data and never consulted by a gesture, matcher, or legality
 *  check (iteration7 README decision D4). The catalog carries starting units/workers/transports
 *  (read those; see factionPickerModel) but has no blurb and no ability text. Each `ability` cites
 *  the rulesEngine rule ID it paraphrases so a reader can check it against docs/rules.md. */
export interface FactionCopy { leaderName: string; blurb: string; ability: string; ruleId: string }

const TERRAN_LIFTOFF = {
  ability: 'Liftoff — during a Mobilize order, relocate your base to any other friendly area on the same planet.',
  ruleId: 'MOB-BG-130',
} as const

const ZERG_HEALING = {
  ability: 'Healing — draw 1 Combat card at the end of every battle you take part in, win or lose.',
  ruleId: 'BTL-BG-340',
} as const

const PROTOSS_SHIELDS = {
  ability: 'Shields — draw 2 extra Combat cards (3 total, instead of 1) whenever you defend in a battle.',
  ruleId: 'BTL-BG-330',
} as const

export const FACTION_COPY: Record<Faction, FactionCopy> = {
  MENGSK: {
    leaderName: LEADER_NAME_BY_FACTION.MENGSK,
    blurb: 'Terran Dominion emperor, commanding disciplined marines and mechanized armor to crush all rivals.',
    ...TERRAN_LIFTOFF,
  },
  RAYNOR: {
    leaderName: LEADER_NAME_BY_FACTION.RAYNOR,
    blurb: "Renegade commander of Raynor's Raiders, fighting the Dominion with grit and guerrilla tactics.",
    ...TERRAN_LIFTOFF,
  },
  OVERMIND: {
    leaderName: LEADER_NAME_BY_FACTION.OVERMIND,
    blurb: "The Zerg Swarm's ancient hive-mind, consuming worlds with endless waves of bio-engineered horrors.",
    ...ZERG_HEALING,
  },
  KERRIGAN: {
    leaderName: LEADER_NAME_BY_FACTION.KERRIGAN,
    blurb: 'The infested former Ghost, leading her own zerg broods with cunning, ferocity, and vengeance.',
    ...ZERG_HEALING,
  },
  TASSADAR: {
    leaderName: LEADER_NAME_BY_FACTION.TASSADAR,
    blurb: 'Protoss Executor wielding psionic power and high templar wisdom to defend his people.',
    ...PROTOSS_SHIELDS,
  },
  ALDARIS: {
    leaderName: LEADER_NAME_BY_FACTION.ALDARIS,
    blurb: "Protoss Judicator upholding the Conclave's traditions with zealous, unwavering discipline.",
    ...PROTOSS_SHIELDS,
  },
}
