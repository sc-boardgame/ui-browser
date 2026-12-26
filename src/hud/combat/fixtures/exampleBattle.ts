/**
 * exampleBattle — the hand-authored `CombatState` the debug menu opens, rebuilt to the **start**
 * of a battle for wave 2's item 1.
 */
import { cardId } from '../../../engine/types'
import type { CombatState } from '../combatTypes'

const VIEWER = 'arcturusmengsk' // matches the mock local player (engine/fixtures/playerView.ts)
const OPPONENT = 'aldaris' // a REAL seeded opponent (`ALDARIS` in engine/fixtures/playerView.ts's
// mock `players` list, protoss, colorIndex 1) — not an unseeded leader slug.

/** Three fully-empty skirmish rows — `skirmishCount(attackerUnits, defenderUnits) === 3` for both
 *  fixtures below (5v3 and 11v3 both floor to `min(_, 3)`). Shared so the two fixtures cannot
 *  silently drift out of sync on row shape. */
function emptyRow() {
  return {
    attackerUnit: null,
    defenderUnit: null,
    supportingUnits: [],
    attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
    defenderCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
  }
}

/**
 * The default debug battle. Nothing placed: every unit sits in its owner's staging area, every
 * row is empty, no cards are on the table.
 */
export const EXAMPLE_BATTLE: CombatState = {
  open: true,
  step: 'ESTABLISH_SKIRMISHES',
  // Deliberately STALE. `ATTACKER` is the side that actually acts; do not "fix" this to the
  // correct value.
  awaiting: 'DEFENDER',
  planetId: 'tarsonis',
  areaIndex: 0, // header displays "Area 1"
  attacker: OPPONENT,
  defender: VIEWER,
  viewer: VIEWER,

  units: {
    'v-marine-1': {
      id: 'v-marine-1',
      owner: VIEWER,
      unitDefId: 'marine',
      race: 'terran',
      assist: false,
    },
    'v-marine-2': {
      id: 'v-marine-2',
      owner: VIEWER,
      unitDefId: 'marine',
      race: 'terran',
      assist: false,
    },
    'v-firebat-1': {
      id: 'v-firebat-1',
      owner: VIEWER,
      unitDefId: 'firebat',
      race: 'terran',
      assist: false,
    },
    'v-siegetank-1': {
      id: 'v-siegetank-1',
      owner: VIEWER,
      unitDefId: 'siegetank',
      race: 'terran',
      assist: false,
    },
    'v-wraith-1': {
      id: 'v-wraith-1',
      owner: VIEWER,
      unitDefId: 'wraith',
      race: 'terran',
      assist: false,
    },
    'o-zealot-1': {
      id: 'o-zealot-1',
      owner: OPPONENT,
      unitDefId: 'zealot',
      race: 'protoss',
      assist: false,
    },
    'o-zealot-2': {
      id: 'o-zealot-2',
      owner: OPPONENT,
      unitDefId: 'zealot',
      race: 'protoss',
      assist: false,
    },
    'o-dragoon-1': {
      id: 'o-dragoon-1',
      owner: OPPONENT,
      unitDefId: 'dragoon',
      race: 'protoss',
      assist: false,
    },
  },

  // Item 1: every unit starts in its owner's staging area, nothing pre-placed on either side.
  staging: {
    viewer: ['v-marine-1', 'v-marine-2', 'v-firebat-1', 'v-siegetank-1', 'v-wraith-1'],
    opponent: ['o-zealot-1', 'o-zealot-2', 'o-dragoon-1'],
  },

  skirmishes: [emptyRow(), emptyRow(), emptyRow()],

  hands: { viewer: [0, 2, 4, 5, 6].map(cardId), opponentCount: 4 },

  modules: {
    viewer: [{ race: 'terran', type: 'AIR_SUPPORT' }],
    opponent: [{ race: 'protoss', type: 'AIR_SUPPORT' }],
  },

  resolvedRows: [],
}

/**
 * Nothing is placed here either: `staging.viewer` carries all 11 viewer units,
 * `staging.opponent` all 3 opponent units, every row is empty, exactly like `EXAMPLE_BATTLE`.
 * The debug menu offers both.
 *
 * Same viewer/opponent identity and 3-row shape as `EXAMPLE_BATTLE` (3 v 3 front line once
 * arranged, so `skirmishCount` is still 3 — only the roster size changes).
 */
export const EXAMPLE_BATTLE_WIDE: CombatState = {
  ...EXAMPLE_BATTLE,
  units: {
    'v-marine-1': {
      id: 'v-marine-1',
      owner: VIEWER,
      unitDefId: 'marine',
      race: 'terran',
      assist: false,
    },
    'v-marine-2': {
      id: 'v-marine-2',
      owner: VIEWER,
      unitDefId: 'marine',
      race: 'terran',
      assist: false,
    },
    'v-firebat-1': {
      id: 'v-firebat-1',
      owner: VIEWER,
      unitDefId: 'firebat',
      race: 'terran',
      assist: false,
    },
    'v-siegetank-1': {
      id: 'v-siegetank-1',
      owner: VIEWER,
      unitDefId: 'siegetank',
      race: 'terran',
      assist: false,
    },
    'v-wraith-1': {
      id: 'v-wraith-1',
      owner: VIEWER,
      unitDefId: 'wraith',
      race: 'terran',
      assist: false,
    },
    'v-goliath-1': {
      id: 'v-goliath-1',
      owner: VIEWER,
      unitDefId: 'goliath',
      race: 'terran',
      assist: false,
    },
    'v-ghost-1': {
      id: 'v-ghost-1',
      owner: VIEWER,
      unitDefId: 'ghost',
      race: 'terran',
      assist: false,
    },
    'v-vulture-1': {
      id: 'v-vulture-1',
      owner: VIEWER,
      unitDefId: 'vulture',
      race: 'terran',
      assist: false,
    },
    'v-medic-1': {
      id: 'v-medic-1',
      owner: VIEWER,
      unitDefId: 'medic',
      race: 'terran',
      assist: false,
    },
    'v-sciencevessel-1': {
      id: 'v-sciencevessel-1',
      owner: VIEWER,
      unitDefId: 'sciencevessel',
      race: 'terran',
      assist: false,
    },
    'v-valkyrie-1': {
      id: 'v-valkyrie-1',
      owner: VIEWER,
      unitDefId: 'valkyrie',
      race: 'terran',
      assist: false,
    },
    'o-zealot-1': {
      id: 'o-zealot-1',
      owner: OPPONENT,
      unitDefId: 'zealot',
      race: 'protoss',
      assist: false,
    },
    'o-zealot-2': {
      id: 'o-zealot-2',
      owner: OPPONENT,
      unitDefId: 'zealot',
      race: 'protoss',
      assist: false,
    },
    'o-dragoon-1': {
      id: 'o-dragoon-1',
      owner: OPPONENT,
      unitDefId: 'dragoon',
      race: 'protoss',
      assist: false,
    },
  },

  // Item 1: nothing placed here either — all 11 viewer units + all 3 opponent units start staged.
  staging: {
    viewer: [
      'v-marine-1',
      'v-marine-2',
      'v-firebat-1',
      'v-siegetank-1',
      'v-wraith-1',
      'v-goliath-1',
      'v-ghost-1',
      'v-vulture-1',
      'v-medic-1',
      'v-sciencevessel-1',
      'v-valkyrie-1',
    ],
    opponent: ['o-zealot-1', 'o-zealot-2', 'o-dragoon-1'],
  },

  skirmishes: [emptyRow(), emptyRow(), emptyRow()],

  resolvedRows: [],
}

/**
 * `EXAMPLE_BATTLE_ATTACKER_VIEW` — `EXAMPLE_BATTLE`, with the viewer moved to the ATTACKER's
 * seat (`OPPONENT`, i.e. Aldaris/protoss) instead of the DEFENDER's (`VIEWER`, i.e. Arcturus
 * Mengsk/terran).
 */
export const EXAMPLE_BATTLE_ATTACKER_VIEW: CombatState = {
  ...EXAMPLE_BATTLE,
  viewer: OPPONENT, // the ATTACKER's player id — was VIEWER (the DEFENDER's) in EXAMPLE_BATTLE
  staging: { viewer: EXAMPLE_BATTLE.staging.opponent, opponent: EXAMPLE_BATTLE.staging.viewer },
  modules: { viewer: EXAMPLE_BATTLE.modules.opponent, opponent: EXAMPLE_BATTLE.modules.viewer },
  hands: {
    // Real ids invented for the attacker's hand (see the doc comment above for why they can't be
    // derived) — count matches EXAMPLE_BATTLE.hands.opponentCount, not a second hardcoded 4.
    viewer: [1, 3, 0, 6].map(cardId),
    // The defender's hand is now hidden behind a count only, like every non-viewer hand — matches
    // EXAMPLE_BATTLE.hands.viewer's length, not a second hardcoded 5.
    opponentCount: EXAMPLE_BATTLE.hands.viewer.length,
  },
}
