import type { Context } from './colour'
import { drawBorders, drawSurface, traceWedge } from './drawPlanet'
import type {
  CombatFace,
  CombatValues,
  DrawnCardFace,
  DrawnFaction,
  DrawnRace,
  DrawnUnit,
  EventFace,
  LeadershipFace,
  ResourceFace,
  TechnologyFace,
} from './faces'
import { drawBody, drawNarrow, drawNumber, drawTitle } from './lettering'
import type { IconId, Pictures } from './pictures'
import { wedgeOf } from './planetLayout'

/** All positions below are on a card of this size; the canvas scales it up. */
export const CARD_WIDTH = 540
export const CARD_HEIGHT = 840
const W = CARD_WIDTH
const H = CARD_HEIGHT

const STAGE_NUMBER = { I: 1, II: 2, III: 3 } as const
const box = (left: number, top: number, right: number, bottom: number) => ({
  left: left * W,
  top: top * H,
  right: right * W,
  bottom: bottom * H,
})

/** Rows of a strips sheet. */
const STRIP = {
  combat: { values: 0, plus: 1, none: 1 },
  tech: { values: 2, plus: 3, none: 4 },
} as const
const STRIP_ROWS = 5

async function drawStrip(
  c: Context,
  pictures: Pictures,
  faction: DrawnFaction,
  sheet: 'combat' | 'tech',
  kind: 'plus' | 'none',
  values: CombatValues | null,
) {
  const strips = await pictures.frame(faction, 'strips')
  const height = strips.height / STRIP_ROWS
  const row = STRIP[sheet][values ? 'values' : kind]
  c.save()
  c.beginPath()
  c.roundRect(0.05 * W, 0.036 * H, 0.9 * W, 0.106 * H, [26, 26, 0, 0])
  c.clip()
  c.drawImage(strips, 0, row * height, strips.width, height, 0, 0.03 * H, W, 0.13 * H)
  c.restore()
  if (!values) return
  const y = (sheet === 'combat' ? 0.0955 : 0.0905) * H
  const red = '#d8271f'
  const green = '#3f9a2a'
  const draw = (value: number, x: number, major: boolean, fill: string) =>
    drawNumber(c, value, {
      x: x * W,
      y,
      size: major ? 50 : 34,
      fill,
      outline: { colour: '#fff', width: major ? 8 : 6 },
      maxWidth: major ? 76 : 60,
    })
  draw(values.majorAttack, 0.218, true, red)
  draw(values.minorAttack, 0.355, false, red)
  draw(values.minorHealth, 0.66, false, green)
  draw(values.majorHealth, 0.8, true, green)
}

const WINDOW_CENTRES: Record<number, number[]> = {
  1: [0.497],
  2: [0.363, 0.631],
  3: [0.235, 0.497, 0.76],
}
const TAB: Record<DrawnRace, { icon: IconId; part: [number, number, number, number] }> = {
  TERRAN: { icon: 'tabT', part: [0.02, 0.02, 0.96, 0.667] },
  ZERG: { icon: 'tabZ', part: [0.02, 0.02, 0.96, 0.667] },
  PROTOSS: { icon: 'tabP', part: [0.04, 0.104, 0.925, 0.646] },
}

/** More than three units in one window stand in two rows, as many as it takes. */
async function drawCrowdedWindow(
  c: Context,
  pictures: Pictures,
  units: DrawnUnit[],
  support: boolean,
  top: number,
) {
  const columns = Math.max(3, Math.ceil(units.length / 2))
  const width = (0.79 * W) / columns
  const height = 0.0925 * H
  const name = 19
  const picture = height - name - 2
  for (const [i, unit] of units.entries()) {
    const second = i >= columns
    const inRow = second ? units.length - columns : columns
    const x = 0.497 * W + ((i % columns) - (inRow - 1) / 2) * width
    const y = top + 0.166 * H + (second ? height : 0)
    const wide = Math.min(width, picture * 1.19)
    await pictures.drawPortrait(c, unit, x - wide / 2, y, wide, wide / 1.19)
    if (support) await pictures.drawIcon(c, 'badge', x + wide * 0.42, y + picture - 11, 22)
    c.fillStyle = '#dfe3d8'
    c.beginPath()
    c.roundRect(x - width / 2 + 3, y + picture, width - 6, name, 4)
    c.fill()
    drawNarrow(c, unit.name, {
      x,
      y: y + picture + name / 2 + 1,
      size: 18,
      maxWidth: width - 12,
      fill: '#181818',
    })
  }
}

/** One dark window. Up to three units stand as on the printed cards. */
async function drawWindow(
  c: Context,
  pictures: Pictures,
  race: DrawnRace,
  units: DrawnUnit[],
  support: boolean,
  top: number,
) {
  const centres = WINDOW_CENTRES[units.length]
  if (!centres) return drawCrowdedWindow(c, pictures, units, support, top)
  const width = 0.262 * W
  for (const [i, unit] of units.entries()) {
    const x = centres[i]! * W
    await pictures.drawPortrait(c, unit, x - 0.135 * W, top + 0.166 * H, 0.27 * W, 0.147 * H)
    if (support) await pictures.drawIcon(c, 'badge', x + 0.082 * W, top + 0.29 * H, 38)
    const { icon, part } = TAB[race]
    await pictures.drawIconPart(c, icon, part, x - width / 2, top + 0.3165 * H, width, 0.0345 * H)
    drawNarrow(c, unit.name, {
      x,
      y: top + 0.3355 * H,
      size: 21,
      maxWidth: width - 16,
      fill: '#181818',
    })
  }
}

const unitsOrAny = (units: DrawnUnit[], faction: DrawnFaction): DrawnUnit[] =>
  units.length ? units : [{ name: 'Any', portrait: faction.frame }]

/** More than three units use the printed layout with two windows. */
async function drawCombat(c: Context, pictures: Pictures, face: CombatFace) {
  const { faction } = face
  const frame = await pictures.frame(faction, 'combat')
  c.drawImage(frame, 0, 0, W, H)
  const two = face.units.length > 3
  const second = 0.262 * H
  if (two) {
    c.drawImage(
      frame,
      0,
      0.142 * frame.height,
      frame.width,
      0.31 * frame.height,
      0,
      0.142 * H + second,
      W,
      0.31 * H,
    )
  }
  await drawStrip(c, pictures, faction, 'combat', 'plus', face.values)
  const units = unitsOrAny(face.units, faction)
  const inFirst = Math.max(3, Math.ceil(units.length / 2))
  await drawWindow(c, pictures, faction.race, units.slice(0, inFirst), face.support, 0)
  if (two) await drawWindow(c, pictures, faction.race, units.slice(inFirst), face.support, second)
  drawBody(c, face.text, box(0.155, two ? 0.695 : 0.43, 0.84, 0.865), 28)
}

async function drawTechnology(c: Context, pictures: Pictures, face: TechnologyFace) {
  const { faction } = face
  c.drawImage(await pictures.frame(faction, 'tech'), 0, 0, W, H)
  await drawStrip(c, pictures, faction, 'tech', face.staysInPlay ? 'none' : 'plus', face.values)
  const units = unitsOrAny(face.units, faction)
  await drawWindow(c, pictures, faction.race, units, face.support, 0)
  drawTitle(c, face.name, { x: 0.498 * W, y: 0.441 * H, maxWidth: 0.52 * W, size: 28 })
  drawBody(c, face.text, box(0.17, 0.525, 0.83, 0.85), 27)
  const price = (value: number, x: number, colour: string) =>
    drawNumber(c, value, {
      x: x * W,
      y: (faction.race === 'ZERG' ? 0.886 : 0.897) * H,
      size: 36,
      fill: '#fff',
      outline: { colour, width: 7 },
      maxWidth: 50,
    })
  price(face.minerals, faction.race === 'PROTOSS' ? 0.152 : 0.16, '#16243c')
  price(face.gas, 0.847, '#1a2c14')
  // One dot for each copy, as printed.
  c.fillStyle = '#222'
  const dots = Math.min(face.copies, 8)
  for (let i = 0; i < dots; i++) {
    c.beginPath()
    c.arc(0.5 * W + (i - (dots - 1) / 2) * 15, 0.872 * H, 5, 0, Math.PI * 2)
    c.fill()
  }
}

/** Joins short entries into rows of at most `longest` letters. */
export function startRows(start: readonly string[], longest = 23): string[] {
  const rows: string[] = []
  for (const entry of start) {
    const last = rows.pop()
    if (last === undefined) rows.push(entry)
    else if (last.length + 2 + entry.length <= longest) rows.push(`${last}, ${entry}`)
    else rows.push(`${last},`, entry)
  }
  return rows
}

async function drawLeadership(c: Context, pictures: Pictures, face: LeadershipFace) {
  c.drawImage(await pictures.frame(face.faction, 'lead'), 0, 0, W, H)
  drawTitle(c, face.name, { x: 0.5 * W, y: 0.1 * H, maxWidth: 0.5 * W, size: 31 })
  await pictures.drawIcon(c, `seal${STAGE_NUMBER[face.stage]}`, 0.498 * W, 0.9 * H, 96)
  const rows = face.start.length ? ['Starting Units:', ...startRows(face.start)] : []
  const textEnd = rows.length ? 0.825 * H - rows.length * 28 - 8 : 0.83 * H
  drawBody(c, face.text, { ...box(0.19, 0.195, 0.81, 0), bottom: textEnd }, 27)
  rows.forEach((text, i) =>
    drawNarrow(c, text, {
      x: 0.5 * W,
      y: 0.815 * H - (rows.length - 1 - i) * 28,
      size: 27,
      maxWidth: 0.62 * W,
      fill: '#1c1c1c',
    }),
  )
}

async function drawEvent(c: Context, pictures: Pictures, face: EventFace) {
  c.drawImage(await pictures.load(`event${STAGE_NUMBER[face.stage]}.webp`), 0, 0, W, H)
  drawTitle(c, face.name, { x: 0.496 * W, y: 0.139 * H, maxWidth: 0.62 * W, size: 34 })
  drawBody(c, face.text, box(0.175, 0.245, 0.815, 0.82), 29)
}

async function drawResource(c: Context, pictures: Pictures, face: ResourceFace) {
  const gas = face.type === 'GAS'
  const { planet } = face
  c.drawImage(await pictures.load(`res-${gas ? 'gas' : 'min'}.webp`), 0, 0, W, H)
  const disc = { x: 0.487 * W, y: 0.519 * H, r: 0.445 * W }
  const wedge = wedgeOf(planet.layout, face.areaIndex)
  const middle = wedge ? ((wedge.from + wedge.to) / 2 - 90) * (Math.PI / 180) : -Math.PI / 4

  c.save()
  c.beginPath()
  c.rect(0.052 * W, 0.2 * H, 0.876 * W, 0.62 * H)
  c.clip()
  await drawSurface(c, pictures, planet, disc)
  c.save()
  if (wedge) traceWedge(c, wedge, disc)
  else {
    c.beginPath()
    c.arc(disc.x + disc.r * 0.62, disc.y - disc.r * 0.7, disc.r * 0.34, 0, Math.PI * 2)
  }
  c.clip()
  const tone = face.depleted ? '190,170,60' : gas ? '120,205,20' : '60,160,235'
  c.fillStyle = `rgba(${tone},.42)`
  c.fillRect(0, 0, W, H)
  c.fillStyle = `rgba(${tone},.28)`
  for (let y = 0; y < H; y += 8) c.fillRect(0, y, W, 4)
  // The target rings on the area that the card stands for.
  const far = wedge ? 0.55 * disc.r : 0.94 * disc.r
  c.strokeStyle = face.depleted ? '#e0c52a' : gas ? '#3f8f10' : '#2563a8'
  c.lineWidth = 3
  for (const [size, dash] of [
    [0.27, [14, 5]],
    [0.19, [9, 4]],
    [0.1, []],
  ] as [number, number[]][]) {
    c.setLineDash(dash)
    c.beginPath()
    c.ellipse(
      disc.x + Math.cos(middle) * far,
      disc.y + Math.sin(middle) * far,
      size * disc.r * 1.1,
      size * disc.r,
      0,
      0,
      Math.PI * 2,
    )
    c.stroke()
  }
  c.setLineDash([])
  c.restore()
  drawBorders(c, planet.layout.borders, disc, 2.5)
  c.restore()

  drawNumber(c, face.amount, {
    x: 0.81 * W,
    y: 0.125 * H,
    size: 84,
    fill: gas ? '#7cb51c' : '#35a3dc',
    outline: { colour: '#fff', width: 10 },
    maxWidth: 96,
  })
  drawTitle(c, planet.name, {
    x: 0.493 * W,
    y: 0.888 * H,
    maxWidth: 0.56 * W,
    size: 34,
    lines: 1,
    fill: '#f4f4f4',
    outline: { colour: '#20252b', width: 9 },
  })
  if (face.depleted) await pictures.drawIcon(c, 'gone', 0.205 * W, 0.131 * H, 88)
}

const EDGE = '#0d0e0d'

/** The whole card, with the scans' black border up to the picture's corners. */
export async function drawCard(c: Context, pictures: Pictures, face: DrawnCardFace): Promise<void> {
  switch (face.kind) {
    case 'combat':
      await drawCombat(c, pictures, face)
      break
    case 'technology':
      await drawTechnology(c, pictures, face)
      break
    case 'leadership':
      await drawLeadership(c, pictures, face)
      break
    case 'event':
      await drawEvent(c, pictures, face)
      break
    case 'resource':
      await drawResource(c, pictures, face)
      break
  }
  c.fillStyle = EDGE
  c.beginPath()
  c.rect(0, 0, W, H)
  c.roundRect(18, 18, W - 36, H - 36, 24)
  c.fill('evenodd')
}
