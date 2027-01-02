/**
 * Draws cards and planet tiles in the printed design from plain data: a blank frame, then
 * portraits, values and text. Knows nothing about the game's state, so that the rules app can use
 * it too; nothing in this folder may import from outside it.
 *
 *   const painter = createPainter('/assets/cardart/')
 *   const faces = new CatalogFaces(catalog) // the finished rules, as the server sends them
 *   const canvas = await painter.draw(faces.card(12)!)
 */
import { contextOf, newCanvas, type Canvas } from './colour'
import { CARD_HEIGHT, CARD_WIDTH, drawCard } from './drawCards'
import { drawPlanet } from './drawPlanet'
import type { DrawnFace } from './faces'
import { Pictures } from './pictures'
import { TILE_SIZE } from './planetLayout'

export type * from './faces'
export { CatalogFaces, unitIdsOn } from './catalogFaces'
export type { DrawableCatalog, PlanetLookRules, UnitLookRules } from './catalogFaces'
export { PORTRAITS, SURFACES } from './pictures'
export {
  TILE,
  TILE_SIZE,
  defaultLayout,
  layoutFor,
  tileFrame,
  wedgeContains,
  wedgeOf,
} from './planetLayout'
export type { Wedge } from './planetLayout'

export interface Painter {
  /** Cards are 540 x 840 times `scale`, planet tiles 1024 x 1024 times it. */
  draw: (face: DrawnFace, scale?: number) => Promise<Canvas>
}

/**
 * `artUrl` is the folder with the blank frames, portraits, icons and fonts, ending in a slash. On
 * another host it has to allow cross-origin use, as `deploy/nginx/default.conf` does.
 */
export function createPainter(artUrl: string): Painter {
  const pictures = new Pictures(artUrl)
  return {
    async draw(face, scale = face.kind === 'planet' ? 1 : 2) {
      await pictures.fonts()
      const planet = face.kind === 'planet'
      const canvas = newCanvas(
        Math.round((planet ? TILE_SIZE : CARD_WIDTH) * scale),
        Math.round((planet ? TILE_SIZE : CARD_HEIGHT) * scale),
      )
      const c = contextOf(canvas)
      c.scale(scale, scale)
      c.imageSmoothingQuality = 'high'
      if (planet) await drawPlanet(c, pictures, face)
      else await drawCard(c, pictures, face)
      return canvas
    },
  }
}
