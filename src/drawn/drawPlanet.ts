import type { Context } from './colour'
import type { DrawnArea, DrawnSide, PlanetFace, PlanetLook } from './faces'
import { drawNumber, drawTitle } from './lettering'
import type { IconId, Pictures } from './pictures'
import { TILE, TILE_SIZE, tileFrame, wedgeOf, type TileFrame, type Wedge } from './planetLayout'

const TAU = Math.PI * 2
/** Degrees clockwise from the top as a canvas angle. */
const angle = (degrees: number) => ((degrees - 90) * Math.PI) / 180

interface Circle {
  x: number
  y: number
  r: number
}

export async function drawSurface(
  c: Context,
  pictures: Pictures,
  look: Pick<PlanetLook, 'surface' | 'colour'>,
  { x, y, r }: Circle,
): Promise<void> {
  const picture = await pictures.surface(look.surface, look.colour)
  c.save()
  c.beginPath()
  c.arc(x, y, r, 0, TAU)
  c.clip()
  c.drawImage(picture, x - r * 1.02, y - r * 1.02, r * 2.04, r * 2.04)
  c.restore()
}

export function traceWedge(c: Context, { from, to }: Wedge, { x, y, r }: Circle): void {
  c.beginPath()
  c.moveTo(x, y)
  c.arc(x, y, r, angle(from), angle(to))
  c.closePath()
}

export function drawBorders(
  c: Context,
  borders: readonly number[],
  { x, y, r }: Circle,
  width: number,
): void {
  c.save()
  for (const [colour, share] of [
    ['#20242b', 2],
    ['#a9b0ba', 0.7],
  ] as const) {
    c.strokeStyle = colour
    c.lineWidth = width * share
    c.beginPath()
    for (const border of borders) {
      c.moveTo(x, y)
      c.lineTo(x + Math.cos(angle(border)) * r, y + Math.sin(angle(border)) * r)
    }
    c.stroke()
  }
  c.restore()
}

const SIDE_ANGLE: Record<DrawnSide, number> = { N: 0, E: 90, S: 180, W: 270 }

function clipToTile(c: Context, sides: readonly DrawnSide[], frame: TileFrame, moon: boolean) {
  const { groundRadius, connectorHalfWidth, connectorReach, moonCentre, moonRadius } = TILE
  const shape = new Path2D()
  const at = new DOMMatrix([frame.unit, 0, 0, frame.unit, frame.centreX, frame.centreY])
  const add = (degrees: number, halfWidth: number, from: number, to: number) => {
    const arm = new Path2D()
    arm.rect(-halfWidth, -to, 2 * halfWidth, to - from)
    shape.addPath(arm, at.rotate(degrees))
  }
  const ground = new Path2D()
  ground.arc(0, 0, groundRadius, 0, TAU)
  shape.addPath(ground, at)
  for (const side of sides) add(SIDE_ANGLE[side], connectorHalfWidth, 0, connectorReach)
  if (moon) {
    add(45, TILE.bridgeHalfWidth, 0, moonCentre * Math.SQRT2)
    const disc = new Path2D()
    disc.arc(moonCentre, -moonCentre, moonRadius, 0, TAU)
    shape.addPath(disc, at)
  }
  c.clip(shape)
}

/** The same stars on every tile. */
function drawSpace(c: Context): void {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 26; i++) {
    const x = random() * TILE_SIZE
    const y = random() * TILE_SIZE
    const glow = c.createRadialGradient(x, y, 0, x, y, 170)
    const [r, g, b] = [40 + random() * 30, 50 + random() * 50, 110 + random() * 70]
    glow.addColorStop(0, `rgba(${r | 0},${g | 0},${b | 0},.28)`)
    glow.addColorStop(1, 'rgba(10,12,40,0)')
    c.fillStyle = glow
    c.fillRect(x - 170, y - 170, 340, 340)
  }
  for (let i = 0; i < 900; i++) {
    c.fillStyle = `rgba(215,228,255,${(0.25 + random() * 0.7).toFixed(2)})`
    c.beginPath()
    c.arc(random() * TILE_SIZE, random() * TILE_SIZE, random() ** 6 * 4 + 0.6, 0, TAU)
    c.fill()
  }
}

const SLOT_ICON: Record<DrawnArea['who'], IconId> = {
  ANY: 'any',
  FLYING: 'fly',
  GROUND: 'ground',
}

const SLOT_ROWS = [[], [1], [2], [1, 2], [2, 2], [2, 3], [3, 3]]
const WHITE = '#fff'
const outline = (width: number) => ({ colour: '#111', width })

async function drawSlots(c: Context, pictures: Pictures, area: DrawnArea, x: number, y: number) {
  const icon = SLOT_ICON[area.who]
  const rows = SLOT_ROWS[area.unitLimit]
  if (!rows) {
    await pictures.drawIcon(c, icon, x - 20, y, 33)
    drawNumber(c, area.unitLimit, { x: x + 20, y, size: 30, fill: WHITE, outline: outline(7) })
    return
  }
  for (const [row, count] of rows.entries()) {
    for (let i = 0; i < count; i++) {
      const top = y + (row - (rows.length - 1) / 2) * 31
      await pictures.drawIcon(c, icon, x + (i - (count - 1) / 2) * 34, top, 33)
    }
  }
}

/** What the area gives: a resource card, conquest points or a strategic field, or two of them. */
async function drawYield(
  c: Context,
  pictures: Pictures,
  { resource, conquestPoints, strategic }: DrawnArea,
  x: number,
  y: number,
  scale: number,
) {
  if (resource) {
    const icon = resource.type === 'GAS' ? 'gas' : 'min'
    await pictures.drawIcon(c, icon, x, y, 138 * scale)
    const at = { x: x + 34 * scale, y: y + 24 * scale }
    drawNumber(c, resource.amount, {
      ...at,
      size: 38 * scale,
      fill: WHITE,
      outline: outline(8 * scale),
    })
    // A second yield sits on the corner of the first.
    x += 62 * scale
    y -= 46 * scale
    scale *= 0.53
  }
  if (!conquestPoints && !strategic) return
  await pictures.drawIcon(c, conquestPoints ? 'cp' : 'strat', x, y, 124 * scale)
  if (conquestPoints) {
    drawNumber(c, conquestPoints, {
      x,
      y,
      size: 42 * scale,
      fill: WHITE,
      outline: outline(9 * scale),
    })
  }
}

/** Half the size of a yield at full scale, and the box of the name plate's order field. */
const YIELD = { x: 69, y: 55 }
const PLATE = { left: -215, right: -42, top: 185 }

/** How far from the middle a yield sits, so that it stays in its area and off the name plate. */
export function yieldPlace({ from, to }: Wedge, radius: number) {
  const width = to - from
  const middle = angle((from + to) / 2)
  const half = (Math.min(width, 180) * Math.PI) / 360
  const scale = Math.min(1, Math.max(0.5, (radius * 0.64 * Math.sin(half)) / 100))
  let far = radius * (width > 200 ? 0.5 : 0.62)
  const hits = () => {
    const x = Math.cos(middle) * far
    const y = Math.sin(middle) * far
    return (
      y + YIELD.y * scale > PLATE.top &&
      x + YIELD.x * scale > PLATE.left &&
      x - YIELD.x * scale < PLATE.right
    )
  }
  while (hits() && far > radius * 0.4) far -= 4
  return { x: Math.cos(middle) * far, y: Math.sin(middle) * far, scale }
}

/** Between the middle and the yield, where the area is wide enough. */
function slotPlace({ from, to }: Wedge, radius: number) {
  const middle = angle((from + to) / 2)
  const half = (Math.min(to - from, 170) * Math.PI) / 360
  const near = Math.min(radius * 0.4, Math.max(radius * 0.2, 34 / Math.tan(half) + 24))
  return { x: Math.cos(middle) * near, y: Math.sin(middle) * near }
}

/** The square tile on the map, with connectors of the printed size in the printed places. */
export async function drawPlanet(c: Context, pictures: Pictures, face: PlanetFace): Promise<void> {
  const frame = tileFrame(face.layout.moon)
  const unit = tileFrame(false).unit
  if (face.sides) clipToTile(c, face.sides, frame, face.layout.moon)
  c.fillStyle = '#11163a'
  c.fillRect(0, 0, TILE_SIZE, TILE_SIZE)
  drawSpace(c)

  c.save()
  c.translate(frame.centreX, frame.centreY)
  c.scale(frame.unit / unit, frame.unit / unit)
  const disc = { x: 0, y: 0, r: TILE.discRadius * unit }
  const moon = {
    x: TILE.moonCentre * unit,
    y: -TILE.moonCentre * unit,
    r: TILE.moonRadius * unit * 0.8,
  }
  const glow = c.createRadialGradient(0, 0, disc.r - 6, 0, 0, disc.r + 34)
  glow.addColorStop(0, 'rgba(225,235,255,.75)')
  glow.addColorStop(1, 'rgba(150,180,255,0)')
  c.fillStyle = glow
  c.beginPath()
  c.arc(0, 0, disc.r + 34, 0, TAU)
  c.fill()
  await drawSurface(c, pictures, face, disc)
  drawBorders(c, face.layout.borders, disc, 5)
  if (face.layout.moon) {
    await drawSurface(c, pictures, { ...face, colour: ((face.colour ?? 0) + 40) % 360 }, moon)
  }
  // The plate lies below the yields, which may reach over its edge.
  await pictures.drawIcon(c, 'name', -2, 260, 420)
  for (const [i, area] of face.areas.entries()) {
    const wedge = wedgeOf(face.layout, i)
    const at = wedge ? yieldPlace(wedge, disc.r) : { x: moon.x, y: moon.y - 18, scale: 0.85 }
    await drawYield(c, pictures, area, at.x, at.y, at.scale)
    const slots = wedge ? slotPlace(wedge, disc.r) : { x: moon.x, y: moon.y + 74 }
    await drawSlots(c, pictures, area, slots.x, slots.y)
  }
  drawTitle(c, face.name, {
    x: 74,
    y: 291,
    maxWidth: 214,
    size: 30,
    lines: 1,
    fill: '#f6f6f6',
    outline: { colour: '#1c2026', width: 7 },
  })
  c.restore()
}
