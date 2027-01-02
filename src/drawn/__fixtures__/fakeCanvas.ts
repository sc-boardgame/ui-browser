/** A browser's canvas, images and fonts for tests: nothing is painted, every call is written down. */
import { vi } from 'vitest'

export interface DrawnCall {
  name: string
  args: unknown[]
  /** The context's font at that moment. */
  font: string
}

/** Letters are half as wide as they are high. */
const widthOf = (text: string, font: string) =>
  (text.length * Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10)) / 2

class FakeContext {
  font = '10px x'
  readonly canvas: FakeCanvas
  constructor(canvas: FakeCanvas) {
    this.canvas = canvas
  }
  measureText(text: string) {
    return { width: widthOf(text, this.font) }
  }
  createRadialGradient() {
    return { addColorStop() {} }
  }
  createLinearGradient() {
    return { addColorStop() {} }
  }
  getImageData(_x: number, _y: number, width: number, height: number) {
    return { data: new Uint8ClampedArray(Math.ceil(width) * Math.ceil(height) * 4) }
  }
}

class FakeCanvas {
  width = 0
  height = 0
  readonly calls: DrawnCall[] = []
  getContext() {
    const { calls } = this
    return new Proxy(new FakeContext(this), {
      get(target, name: string) {
        if (name in target) {
          const value = target[name as keyof FakeContext] as unknown
          return typeof value === 'function' ? value.bind(target) : value
        }
        return (...args: unknown[]) => calls.push({ name, args, font: target.font })
      },
    })
  }
  toBlob(done: (blob: Blob | null) => void, type: string) {
    done(new Blob(['picture'], { type }))
  }
}

/** Returns the addresses of all pictures that were asked for. */
export function fakeBrowser(options: { failing?: (url: string) => boolean } = {}): string[] {
  const loaded: string[] = []
  vi.stubGlobal('document', { createElement: () => new FakeCanvas(), fonts: { add() {} } })
  // Shapes only have to exist: any method of theirs may be called.
  const shape = class {
    constructor() {
      return new Proxy(this, { get: () => () => new shape() })
    }
  }
  vi.stubGlobal('Path2D', shape)
  vi.stubGlobal('DOMMatrix', shape)
  vi.stubGlobal(
    'FontFace',
    class {
      load() {
        return Promise.resolve(this)
      }
    },
  )
  vi.stubGlobal(
    'Image',
    class {
      width = 100
      height = 100
      onload = () => {}
      onerror = () => {}
      set src(url: string) {
        loaded.push(url)
        queueMicrotask(() => (options.failing?.(url) ? this.onerror() : this.onload()))
      }
    },
  )
  return loaded
}

export const callsOf = (canvas: unknown): DrawnCall[] => (canvas as FakeCanvas).calls

/** Everything written on the canvas, in order and without the breaks between words. */
export const textOn = (canvas: unknown): string =>
  callsOf(canvas)
    .filter(({ name }) => name === 'fillText')
    .map(({ args }) => args[0])
    .join('')
    .replace(/\s+/g, '')
