/**
 * Engine contract types — HAND-AUTHORED SUBSET of the eventual wire schema.
 *
 * This is NOT the full rules-engine/server schema. It only models the fields this
 * prototype actually renders. The real schema is owned by `server/` (see
 * docs/agents/tasks/implementation-init/01-integration-context.md) and will be
 * generated/validated there. Treat every interface here as versioned and subject
 * to change when the real transport lands — do not assume completeness.
 *
 * Design rules (see 01-integration-context.md §3):
 *  - The rest of the UI imports ONLY this file + `EngineClient` — never `mockClient`
 *    directly. The mock is wired once at the app root (see `EngineProvider.tsx`).
 *  - Ids are opaque and serialize to bare scalars (`CardId(47)` -> `47`). Modeled here
 *    as plain `string`/`number` branded types — see the `__brand` idea below; kept as
 *    lightweight nominal aliases so fixtures stay easy to author by hand.
 *  - Redaction is assumed already done server-side (e.g. opponents' hands are never
 *    modeled as card lists — only counts).
 */

// --- ids (opaque; bare scalars per engine convention) ---
// Branded so structurally-similar ids (e.g. two string ids) aren't accidentally
// interchangeable, while still being plain scalars at the wire boundary.
export type PlayerId = string & { readonly __brand: 'PlayerId' }
export type PlanetId = string & { readonly __brand: 'PlanetId' }
export type CardId = number & { readonly __brand: 'CardId' }
export type UnitDefId = string & { readonly __brand: 'UnitDefId' }

// Small helpers to construct branded ids from raw values without a cast at every
// fixture call site. Purely a fixture/authoring convenience — not part of the wire
// contract itself.
export function playerId(v: string): PlayerId {
  return v as PlayerId
}
export function planetId(v: string): PlanetId {
  return v as PlanetId
}
export function cardId(v: number): CardId {
  return v as CardId
}
export function unitDefId(v: string): UnitDefId {
  return v as UnitDefId
}

// --- catalog subset (static reference data, GET /api/catalog) ---
export interface UnitDef {
  id: UnitDefId
  name: string // e.g. 'Marine'
}

export interface CardDef {
  id: CardId
  name: string
  art: string // e.g. '/assets/cards/combat/5.jpg'
  attack?: number
  defense?: number
}

export interface PlanetMeta {
  name: string // 'Tarsonis'
  faceArt: string // '/assets/planets/tarsonis.jpg' (2D texture, set C)
  // The model is normally DERIVED from PlanetState.directions at load time
  // (directions -> World*.obj filename, see scene/constants.ts). Only set this when
  // a planet needs a specific model regardless of its directions (e.g. a moon variant).
  modelOverride?: string
}

export interface Catalog {
  units: Record<UnitDefId, UnitDef> // buildable units (name only for the prototype)
  cards: Record<CardId, CardDef> // combat + event cards: id -> { name, art }
  cardBackArt: string // '/assets/cards/back/genericcardbg.jpg' (shared card back, set B)
  planetsMeta: Record<PlanetId, PlanetMeta>
}

// --- player-view subset (per-player redacted snapshot, GET /api/view) ---
export type Phase = 'PLANNING' | 'EXECUTION' | 'REGROUPING'
export type Race = 'terran' | 'protoss' | 'zerg'

export interface PlayerSummary {
  id: PlayerId
  name: string
  leader: string // 'Arcturus Mengsk'
  race: Race
  colorIndex: number
  conquestPoints: number // maintainer: "conquest", never "siege"
  isActive: boolean // whose turn / priority (red marker)
}

// Cardinal route directions — match World*.obj naming (see scene/constants.ts).
export type Direction = 'U' | 'D' | 'L' | 'R'

export interface OrderSlot {
  id: string
  ownerId: PlayerId
  kind?: 'mobilize' | 'build' | 'research' | 'unknown'
}

export interface UnitGroup {
  id: string
  ownerId: PlayerId
  count: number
}

export interface PlanetState {
  id: PlanetId
  pos: { x: number; z: number } // grid/map coords (coarse grid — see scene/constants.ts gridToWorld)
  directions: Direction[] // which sides have routes; SELECTS the World*.obj variant
  //   e.g. ['U','L','R','D'] -> WorldULRD.obj, ['L','R'] -> WorldLR.obj
  rotationY?: number // optional extra yaw if the chosen model must be spun to align routes
  orderSlots: OrderSlot[] // 0..3
  unitGroups: UnitGroup[] // colored count tokens (draggable)
  base?: { ownerId: PlayerId } // base marker
  conquestMarker?: number // yellow 'N' half-circle, optional
}

export interface LocalPlayerState {
  buildableUnits: UnitDefId[]
  moduleSlots: { id: string; filled: boolean }[]
  resourceCards: { id: string; value: number }[]
  hand: CardId[] // face-up to the local player (combat-card art)
  eventCardsInPlay: CardId[]
  drawCount: number
  discardCount: number
  /** Optional: id of the top discard card, if the engine exposes one (it may not — a
   *  discard pile can be legitimately empty, or the server may only send a count). When
   *  absent, `<DrawDiscardPiles>` falls back to a plain `<CardBack>` for the discard pile. */
  discardTopId?: CardId
}

export interface PlayerView {
  phase: Phase
  round: number
  localPlayerId: PlayerId
  players: PlayerSummary[] // includes local + opponents
  planets: PlanetState[]
  connections: [PlanetId, PlanetId][] // adjacency for routes
  localPlayer: LocalPlayerState // richer data for the bottom bar
}

// --- thin command/event/rejection envelopes ---
// Deliberately NOT a full sealed hierarchy — see 01-integration-context.md §3/§4.
// The prototype never actually sends a real command; these exist so `EngineClient`'s
// signatures match the future transport shape.
export interface Command {
  type: string
  payload?: unknown
}

export interface Event {
  type: string
  payload?: unknown
}

export interface Rejection {
  commandType: string
  reason: string
}
