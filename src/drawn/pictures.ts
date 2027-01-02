import { contextOf, newCanvas, recolour, shiftHues, type Canvas, type Context } from './colour'
import type { DrawnFaction, DrawnUnit, FrameId } from './faces'
import { FONT_FILES } from './lettering'

type Picture = HTMLImageElement | Canvas

/** Order of the pictures on portraits.webp, seven in a row. */
export const PORTRAITS: readonly string[] = [
  'protoss_arbiter',
  'protoss_archon',
  'protoss_carrier',
  'protoss_corsair',
  'protoss_dark_archon',
  'protoss_dark_templar',
  'protoss_dragoon',
  'protoss_high_templar',
  'protoss_reaver',
  'protoss_scout',
  'protoss_zealot',
  'terran_battlecruiser',
  'terran_firebat',
  'terran_ghost',
  'terran_goliath',
  'terran_marine',
  'terran_medic',
  'terran_science_vessel',
  'terran_siege_tank',
  'terran_valkyrie',
  'terran_vulture',
  'terran_wraith',
  'zerg_defiler',
  'zerg_devourer',
  'zerg_guardian',
  'zerg_hydralisk',
  'zerg_infested_terran',
  'zerg_lurker',
  'zerg_mutalisk',
  'zerg_queen',
  'zerg_scourge',
  'zerg_ultralisk',
  'zerg_zergling',
  'RAYNOR',
  'MENGSK',
  'KERRIGAN',
  'OVERMIND',
  'TASSADAR',
  'ALDARIS',
]
const PORTRAIT_COLUMNS = 7
const PORTRAIT_WIDTH = 280
const PORTRAIT_HEIGHT = 254

/** Left, top, width and height on icons.webp. */
const ICONS = {
  cp: [0, 0, 200, 200],
  gone: [202, 0, 172, 199],
  name: [376, 0, 540, 194],
  min: [0, 202, 232, 184],
  gas: [234, 202, 232, 184],
  strat: [468, 202, 208, 182],
  seal1: [678, 202, 160, 160],
  seal2: [840, 202, 160, 160],
  seal3: [0, 388, 160, 160],
  badge: [162, 388, 79, 79],
  tabT: [243, 388, 318, 75],
  tabZ: [563, 388, 318, 75],
  tabP: [0, 550, 318, 75],
  any: [320, 550, 56, 56],
  fly: [378, 550, 56, 56],
  ground: [436, 550, 56, 56],
} as const satisfies Record<string, readonly [number, number, number, number]>
export type IconId = keyof typeof ICONS

/** Planets with a picture of their own in surfaces/, by engine id. */
export const SURFACES: readonly string[] = [
  'abaddon',
  'antiga_prime',
  'avernus_station',
  'bhekar_ro',
  'braken',
  'chau_sara',
  'dylar_iv',
  'gehenna_station',
  'halcyon',
  'helios',
  'hydrax',
  'moria',
  'paladino_belt',
  'pridewater',
  'tarsonis',
  'torus',
  'vyctor_v',
]

/** The printed hue of a frame's coloured parts, and the hues that belong to it. */
const FRAME_HUES: Record<FrameId, { hue: number; range: readonly [number, number] }> = {
  RAYNOR: { hue: 210, range: [190, 235] },
  MENGSK: { hue: 0, range: [345, 375] },
  KERRIGAN: { hue: 275, range: [255, 320] },
  OVERMIND: { hue: 100, range: [75, 150] },
  TASSADAR: { hue: 52, range: [38, 66] },
  ALDARIS: { hue: 25, range: [12, 66] },
}

export type Sheet = 'combat' | 'tech' | 'lead' | 'strips'

/** The blank frames, portraits and icons below one address, loaded once each. */
export class Pictures {
  readonly #base: string
  readonly #loaded = new Map<string, Promise<Picture>>()
  #fonts: Promise<void> | undefined

  constructor(base: string) {
    this.#base = base
  }

  #once(key: string, make: () => Promise<Picture>): Promise<Picture> {
    let picture = this.#loaded.get(key)
    if (!picture) {
      picture = make()
      picture.catch(() => this.#loaded.delete(key))
      this.#loaded.set(key, picture)
    }
    return picture
  }

  load(file: string): Promise<Picture> {
    return this.#once(
      file,
      () =>
        new Promise((resolve, reject) => {
          const image = new Image()
          image.crossOrigin = 'anonymous' // the pixels get read again
          image.onload = () => resolve(image)
          image.onerror = () => reject(new Error(`Could not load ${file}`))
          image.src = this.#base + file
        }),
    )
  }

  /** Text still gets drawn, in a system font, when a font doesn't load. */
  fonts(): Promise<void> {
    this.#fonts ??= Promise.allSettled(
      FONT_FILES.map(async ([family, file, weight, style]) => {
        const face = new FontFace(family, `url("${this.#base}fonts/${file}.woff2")`, {
          weight,
          style,
        })
        document.fonts.add(await face.load())
      }),
    ).then(() => undefined)
    return this.#fonts
  }

  #changed(
    key: string,
    source: Picture,
    [x, y, width, height]: readonly [number, number, number, number],
    change: (pixels: Uint8ClampedArray, width: number, height: number) => void,
  ): Promise<Picture> {
    return this.#once(key, async () => {
      const canvas = newCanvas(width, height)
      const c = contextOf(canvas, true)
      c.drawImage(source, x, y, width, height, 0, 0, width, height)
      const data = c.getImageData(0, 0, width, height)
      change(data.data, width, height)
      c.putImageData(data, 0, 0)
      return canvas
    })
  }

  async frame({ frame, colour }: DrawnFaction, sheet: Sheet): Promise<Picture> {
    const file = `${frame}-${sheet}.webp`
    const source = await this.load(file)
    const printed = FRAME_HUES[frame]
    if (colour == null || colour === printed.hue) return source
    return this.#changed(
      `${file}@${colour}`,
      source,
      [0, 0, source.width, source.height],
      (pixels, width, height) => {
        // The mineral and gas pictures in the lower corners keep their colours.
        const isPrice = (i: number) => {
          const x = (i % width) / width
          return sheet === 'tech' && i / width / height > 0.8 && (x < 0.2 || x > 0.8)
        }
        shiftHues(pixels, printed.range, colour - printed.hue, isPrice)
      },
    )
  }

  async surface(planet: string, colour: number | null | undefined): Promise<Picture> {
    const file = `surfaces/${SURFACES.includes(planet) ? planet : 'avernus_station'}.webp`
    const source = await this.load(file)
    if (colour == null) return source
    return this.#changed(
      `${file}@${colour}`,
      source,
      [0, 0, source.width, source.height],
      (pixels) => recolour(pixels, colour),
    )
  }

  async drawPortrait(
    c: Context,
    unit: Pick<DrawnUnit, 'portrait' | 'colour'>,
    x: number,
    y: number,
    width: number,
    height: number,
  ): Promise<void> {
    const index = unit.portrait === null ? -1 : PORTRAITS.indexOf(unit.portrait)
    if (index < 0) return
    const sheet = await this.load('portraits.webp')
    const cell = [
      (index % PORTRAIT_COLUMNS) * PORTRAIT_WIDTH,
      Math.floor(index / PORTRAIT_COLUMNS) * PORTRAIT_HEIGHT,
      PORTRAIT_WIDTH,
      PORTRAIT_HEIGHT,
    ] as const
    const { colour } = unit
    const own =
      colour == null
        ? null
        : await this.#changed(`${unit.portrait}@${colour}`, sheet, cell, (pixels) =>
            recolour(pixels, colour),
          )
    c.save()
    // The portraits are light on black, like the window they stand in.
    c.globalCompositeOperation = 'lighter'
    if (own) c.drawImage(own, x, y, width, height)
    else c.drawImage(sheet, ...cell, x, y, width, height)
    c.restore()
  }

  async drawIcon(c: Context, icon: IconId, x: number, y: number, width: number): Promise<void> {
    const [left, top, w, h] = ICONS[icon]
    const height = (width * h) / w
    c.drawImage(
      await this.load('icons.webp'),
      left,
      top,
      w,
      h,
      x - width / 2,
      y - height / 2,
      width,
      height,
    )
  }

  /** Part of an icon, given in shares of it, stretched over a box. */
  async drawIconPart(
    c: Context,
    icon: IconId,
    part: readonly [number, number, number, number],
    x: number,
    y: number,
    width: number,
    height: number,
  ): Promise<void> {
    const [left, top, w, h] = ICONS[icon]
    c.drawImage(
      await this.load('icons.webp'),
      left + part[0] * w,
      top + part[1] * h,
      part[2] * w,
      part[3] * h,
      x,
      y,
      width,
      height,
    )
  }
}
