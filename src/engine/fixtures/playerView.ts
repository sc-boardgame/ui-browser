/**
 * Hard-coded PlayerView fixture (see docs .../06-assets-and-data.md §3.1).
 * A hand-built mid-game snapshot: local player = Arcturus Mengsk (terran), 3 opponents
 * (matching the mockup's three left-rail cards, conquest 5/6/7), 7 planets on a coarse
 * grid echoing the mockup cluster (Erebus Station - Vyctor V - Tarsonis - Bhekar Ro),
 * with two additional planets placed off the initial view to prove panning.
 *
 * Grid convention (see scene/constants.ts): col -> +X (R), row -> +Z (D). Every planet's
 * `directions` is consistent with `connections` (see the comment block below) and only
 * uses direction combos that have a real World*.obj file in assets/main/shared/models/:
 * available combos used here: {L,R} (WorldLR.obj), {L,R,D} (WorldLRD.obj), {U,R} (WorldUR.obj).
 */
import { cardId, planetId, playerId, unitDefId } from '../types'
import type { PlanetId, PlanetState, PlayerSummary, PlayerView } from '../types'

const ARCTURUS = playerId('arcturusmengsk')
const ALDARIS = playerId('aldaris')
const QUEEN_OF_BLADES = playerId('queenofblades')
const JIM_RAYNOR = playerId('jimraynor')

const players: PlayerSummary[] = [
  {
    id: ARCTURUS,
    name: 'Arcturus Mengsk',
    leader: 'Arcturus Mengsk',
    race: 'terran',
    colorIndex: 0, // red
    conquestPoints: 4,
    isActive: false,
  },
  {
    id: ALDARIS,
    name: 'Aldaris',
    leader: 'Aldaris',
    race: 'protoss',
    colorIndex: 1, // blue
    conquestPoints: 5,
    isActive: true,
  },
  {
    id: QUEEN_OF_BLADES,
    name: 'Queen of Blades',
    leader: 'Queen of Blades',
    race: 'zerg',
    colorIndex: 2, // green
    conquestPoints: 6,
    isActive: false,
  },
  {
    id: JIM_RAYNOR,
    name: 'Jim Raynor',
    leader: 'Jim Raynor',
    race: 'terran',
    colorIndex: 3, // yellow
    conquestPoints: 7,
    isActive: false,
  },
]

/*
 * Connection graph (undirected). Each entry below is annotated with which side of
 * which planet it uses, to keep `directions` <-> `connections` consistency auditable:
 *
 *   antigaprime(-1,0) --R/L-- erebusstation(0,0) --R/L-- vyctorv(1,0) --R/L-- tarsonis(2,0)
 *   tarsonis(2,0) --R/L-- chausara(3,0)
 *   tarsonis(2,0) --D/U-- bhekarro(2,1) --R/L-- paladinobelt(3,1)
 */
const planets: PlanetState[] = [
  {
    id: planetId('antigaprime'),
    pos: { x: -1, z: 0 },
    directions: ['L', 'R'], // R is real (-> erebusstation); L is an unconnected stub off-map
    orderSlots: [],
    unitGroups: [],
  },
  {
    id: planetId('erebusstation'),
    pos: { x: 0, z: 0 },
    directions: ['L', 'R'], // L -> antigaprime, R -> vyctorv (both real)
    orderSlots: [{ id: 'erebusstation-slot0', ownerId: ARCTURUS, kind: 'mobilize' }],
    unitGroups: [{ id: 'ug1', ownerId: ARCTURUS, count: 2 }],
    base: { ownerId: ARCTURUS },
  },
  {
    id: planetId('vyctorv'),
    pos: { x: 1, z: 0 },
    directions: ['L', 'R'], // L -> erebusstation, R -> tarsonis (both real)
    orderSlots: [
      { id: 'vyctorv-slot0', ownerId: ARCTURUS, kind: 'build' },
      { id: 'vyctorv-slot1', ownerId: ALDARIS, kind: 'unknown' },
    ],
    unitGroups: [{ id: 'ug2', ownerId: ALDARIS, count: 1 }],
    base: { ownerId: ALDARIS },
    conquestMarker: 9,
  },
  {
    id: planetId('tarsonis'),
    pos: { x: 2, z: 0 },
    directions: ['L', 'R', 'D'], // L -> vyctorv, R -> chausara, D -> bhekarro (all real)
    orderSlots: [
      { id: 'tarsonis-slot0', ownerId: ARCTURUS, kind: 'build' },
      { id: 'tarsonis-slot1', ownerId: QUEEN_OF_BLADES, kind: 'unknown' },
      { id: 'tarsonis-slot2', ownerId: ALDARIS, kind: 'research' },
    ],
    unitGroups: [
      { id: 'ug3', ownerId: ARCTURUS, count: 2 },
      { id: 'ug4', ownerId: QUEEN_OF_BLADES, count: 1 },
    ],
    base: { ownerId: ARCTURUS },
    conquestMarker: 5,
  },
  {
    id: planetId('chausara'),
    pos: { x: 3, z: 0 },
    directions: ['L', 'R'], // L -> tarsonis is real; R is an unconnected stub off-map
    orderSlots: [],
    unitGroups: [],
  },
  {
    id: planetId('bhekarro'),
    pos: { x: 2, z: 1 },
    directions: ['U', 'R'], // U -> tarsonis, R -> paladinobelt (both real)
    orderSlots: [
      { id: 'bhekarro-slot0', ownerId: JIM_RAYNOR, kind: 'mobilize' },
      { id: 'bhekarro-slot1', ownerId: QUEEN_OF_BLADES, kind: 'build' },
    ],
    unitGroups: [
      { id: 'ug5', ownerId: JIM_RAYNOR, count: 2 },
      { id: 'ug6', ownerId: QUEEN_OF_BLADES, count: 3 },
    ],
    base: { ownerId: JIM_RAYNOR },
  },
  {
    id: planetId('paladinobelt'),
    pos: { x: 3, z: 1 },
    directions: ['L', 'R'], // L -> bhekarro is real; R is an unconnected stub off-map
    orderSlots: [{ id: 'paladinobelt-slot0', ownerId: ALDARIS, kind: 'research' }],
    unitGroups: [{ id: 'ug7', ownerId: ALDARIS, count: 1 }],
  },
]

const connections: [PlanetId, PlanetId][] = [
  [planetId('antigaprime'), planetId('erebusstation')],
  [planetId('erebusstation'), planetId('vyctorv')],
  [planetId('vyctorv'), planetId('tarsonis')],
  [planetId('tarsonis'), planetId('chausara')],
  [planetId('tarsonis'), planetId('bhekarro')],
  [planetId('bhekarro'), planetId('paladinobelt')],
]

export const mockPlayerView: PlayerView = {
  phase: 'EXECUTION',
  round: 3,
  localPlayerId: ARCTURUS,
  players,
  planets,
  connections,
  localPlayer: {
    buildableUnits: [
      'marine',
      'firebat',
      'medic',
      'ghost',
      'vulture',
      'goliath',
      'siegetank',
      'wraith',
      'sciencevessel',
      'valkyrie',
      'battlecruiser',
    ].map(unitDefId),
    moduleSlots: [
      { id: 'module0', filled: false },
      { id: 'module1', filled: false },
      { id: 'module2', filled: true },
      { id: 'module3', filled: false },
      { id: 'module4', filled: false },
      { id: 'module5', filled: false },
    ],
    resourceCards: [
      { id: 'resource0', value: 4 },
      { id: 'resource1', value: 2 },
      { id: 'resource2', value: 3 },
    ],
    hand: [0, 1, 2, 3, 4, 5, 6].map(cardId),
    eventCardsInPlay: [101, 102].map(cardId),
    drawCount: 9,
    discardCount: 3,
    // Mockup shows a reference card face on the discard pile — reuse a combat card art
    // already in the catalog rather than a bare card back.
    discardTopId: cardId(4),
  },
}
