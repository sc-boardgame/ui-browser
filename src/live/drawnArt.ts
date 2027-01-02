/**
 * Draws the cards and planet tiles that differ from the scans, one after another in the
 * background. Until a picture is ready its card shows the placeholder face.
 */
import type { CatalogIndex } from 'sc-console/core'
import { createPainter, type DrawnFace, type Painter } from '../drawn'
import { applyCustomRules, pictureKey } from './customRules'

const ART = '/assets/cardart/'
/** 810 pixels wide, enough for the enlarged card on a phone and a desktop screen. */
const CARD_SCALE = 1.5
/** New pictures go on the board together, not each on its own. */
const SHOW_EVERY_MS = 400
const RETRY_MS = 5000
const ATTEMPTS = 4

const urls = new Map<string, string>()
const wanted = new Map<string, DrawnFace>()
const failures = new Map<string, number>()
const listeners = new Set<() => void>()
let painter: Painter | undefined
let working = false
/** The one that is being drawn right now. */
let current: string | undefined

/** Tells when there are new pictures, so that the board can be projected again. */
export function onDrawnArt(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Chrome writes a JPEG only while the page is idle, which takes it a second beside a moving map. */
let format = 'image/webp'

const pictureFile = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, format, 0.9))

async function pictureOf(face: DrawnFace): Promise<string> {
  painter ??= createPainter(ART)
  const canvas = await painter.draw(face, face.kind === 'planet' ? 1 : CARD_SCALE)
  let blob = await pictureFile(canvas)
  if (format === 'image/webp' && blob?.type !== format) {
    format = 'image/jpeg' // Safari can't write WebP
    blob = await pictureFile(canvas)
  }
  // Safari keeps the memory of a canvas until it is emptied.
  canvas.width = 0
  if (!blob) throw new Error('The picture could not be saved')
  return URL.createObjectURL(blob)
}

async function work(): Promise<void> {
  working = true
  let shown = Date.now()
  let fresh = false
  const show = () => {
    if (fresh) for (const listener of listeners) listener()
    fresh = false
    shown = Date.now()
  }
  while (wanted.size > 0) {
    const [id, face] = wanted.entries().next().value!
    wanted.delete(id)
    current = id
    try {
      urls.set(id, await pictureOf(face))
      fresh = true
    } catch (error) {
      const failed = (failures.get(id) ?? 0) + 1
      failures.set(id, failed)
      if (failed === 1) console.error('Drawing a card failed', error)
      if (failed < ATTEMPTS) setTimeout(() => want(id, face), RETRY_MS * failed)
    }
    current = undefined
    if (Date.now() - shown > SHOW_EVERY_MS) show()
    // Lets a click or a frame of the map in between.
    await new Promise((resolve) => setTimeout(resolve))
  }
  working = false
  show()
}

function want(id: string, face: DrawnFace): void {
  if (urls.has(id) || id === current) return
  wanted.set(id, face)
  if (!working) void work()
}

function drawFirst(ids: readonly string[]): void {
  const first = ids.filter((id) => wanted.has(id))
  if (first.length === 0) return
  const queue = new Map(wanted)
  wanted.clear()
  for (const id of [...first, ...queue.keys()]) wanted.set(id, queue.get(id)!)
}

export interface CardPictures {
  /** The picture of a card: its scan, or the drawn one, undefined while that isn't ready. */
  card: (uiCardId: number, scans: (uiCardId: number) => string | undefined) => string | undefined
  planet: (uiId: string, scan: string) => string
  resource: (
    uiId: string,
    areaIndex: number,
    depleted: boolean,
    scan: string | undefined,
  ) => string | undefined
  /** These are on the board or in the player's hand, so they are drawn before the rest. */
  hurry: (uiPlanetIds: readonly string[], uiCardIds: readonly number[]) => void
}

const SCANS: CardPictures = {
  card: (id, scans) => scans(id),
  planet: (_, scan) => scan,
  resource: (_uiId, _areaIndex, _depleted, scan) => scan,
  hurry: () => {},
}

let latest: { of: CatalogIndex; broodWar: boolean; pictures: CardPictures } | undefined

/** With the printed rules this is the scans and nothing gets drawn. */
export function cardPictures(catalog: CatalogIndex, broodWar: boolean): CardPictures {
  if (latest?.of === catalog && latest.broodWar === broodWar) return latest.pictures
  const custom = applyCustomRules(catalog, broodWar)
  let pictures = SCANS
  if (custom) {
    // Equal faces share one picture, such as the copies of a technology card.
    const ids = new Map([...custom.faces].map(([key, face]) => [key, JSON.stringify(face)]))
    if (typeof document !== 'undefined') {
      for (const [key, face] of custom.faces) want(ids.get(key)!, face)
    }
    const drawn = (key: string, scan: string | undefined): string | undefined => {
      const id = ids.get(key)
      return id === undefined ? scan : urls.get(id)
    }
    pictures = {
      card: (id, scans) => drawn(pictureKey.card(id), scans(custom.copyOf.get(id) ?? id)),
      planet: (uiId, scan) => drawn(pictureKey.planet(uiId), scan) ?? '',
      resource: (uiId, areaIndex, depleted, scan) =>
        drawn(pictureKey.resource(uiId, areaIndex, depleted), scan),
      hurry: (planets, cards) =>
        drawFirst(
          [...planets.map(pictureKey.planet), ...cards.map(pictureKey.card)].flatMap(
            (key) => ids.get(key) ?? [],
          ),
        ),
    }
  }
  latest = { of: catalog, broodWar, pictures }
  return pictures
}
