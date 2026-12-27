import * as THREE from 'three'
import { CARD_ASPECT } from './cardGeometry'

/** A printed card's corner radius as a fraction of its width; `--radius-card` is the CSS twin. */
export const CARD_CORNER_RADIUS = 0.1

/** A 1 x 1 card face with rounded corners: scale it to a card's width and height. */
function roundedCardFace(): THREE.BufferGeometry {
  const rx = CARD_CORNER_RADIUS
  const ry = CARD_CORNER_RADIUS / CARD_ASPECT
  const x = 0.5 - rx
  const y = 0.5 - ry
  const quarter = Math.PI / 2
  const outline = new THREE.Shape()
    .absellipse(x, y, rx, ry, 0, quarter)
    .absellipse(-x, y, rx, ry, quarter, 2 * quarter)
    .absellipse(-x, -y, rx, ry, 2 * quarter, 3 * quarter)
    .absellipse(x, -y, rx, ry, 3 * quarter, 4 * quarter)
  // ShapeGeometry uses positions as UVs, and they run from -0.5 to 0.5 here.
  const geometry = new THREE.ShapeGeometry(outline, 8)
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.5)
  return geometry
}

export const ROUNDED_CARD_FACE = roundedCardFace()
