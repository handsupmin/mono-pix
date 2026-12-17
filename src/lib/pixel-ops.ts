/**
 * Deterministic post-processing for grid-level pixel art (one image pixel per cell).
 *
 * Every operation is pure: it never mutates its input and returns a new ImageData.
 * No AI, no network — just pixel math, so results are reproducible and instant.
 */

import {
  analyzePixelArt,
  cleanSprite,
  refineLines,
  type CleanSpriteOptions,
  type CleanSpriteStats,
  type PixelArtReport,
  type RefineLinesOptions,
} from 'fast-pixelizer'

export type RGB = [number, number, number]

// ─── Color helpers ───────────────────────────────────────────────────────────

const toKey = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b
const fromKey = (key: number): RGB => [(key >> 16) & 0xff, (key >> 8) & 0xff, key & 0xff]

export function rgbToHex([r, g, b]: RGB) {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export function hexToRgb(hex: string): RGB | null {
  const match = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim())
  if (!match) return null
  const value =
    match[1].length === 3
      ? match[1]
          .split('')
          .map((c) => c + c)
          .join('')
      : match[1]
  const n = Number.parseInt(value, 16)
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}

export function parseHexList(text: string): RGB[] {
  return (text.match(/#?[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? [])
    .map(hexToRgb)
    .filter((c): c is RGB => c !== null)
}

const srgbToLinear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

const linearToSrgb = (linear: number) => {
  const c = Math.max(0, linear)
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
  return Math.max(0, Math.min(255, Math.round(v * 255)))
}

/** sRGB → OKLab. Perceptual distances make tolerance and palette matching feel right. */
export function toOklab([r, g, b]: RGB): RGB {
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

export function fromOklab([L, a, b]: RGB): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

const labDistSq = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

function darken(color: RGB, amount = 0.45): RGB {
  const [L, a, b] = toOklab(color)
  return fromOklab([L * (1 - amount), a * 0.85, b * 0.85])
}

// ─── Image helpers ───────────────────────────────────────────────────────────

const OPAQUE = 128

function clone(image: ImageData) {
  return new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
}

const isOpaqueAt = (data: Uint8ClampedArray, i: number) => data[i * 4 + 3] >= OPAQUE
const rgbAt = (data: Uint8ClampedArray, i: number): RGB => [
  data[i * 4],
  data[i * 4 + 1],
  data[i * 4 + 2],
]

function setPixel(data: Uint8ClampedArray, i: number, [r, g, b]: RGB, a = 255) {
  data[i * 4] = r
  data[i * 4 + 1] = g
  data[i * 4 + 2] = b
  data[i * 4 + 3] = a
}

const clearPixel = (data: Uint8ClampedArray, i: number) => setPixel(data, i, [0, 0, 0], 0)

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const
const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

function forNeighbors(
  image: ImageData,
  index: number,
  offsets: readonly (readonly [number, number])[],
  visit: (neighbor: number) => void,
) {
  const x = index % image.width
  const y = (index - x) / image.width
  for (const [dx, dy] of offsets) {
    const nx = x + dx
    const ny = y + dy
    if (nx >= 0 && ny >= 0 && nx < image.width && ny < image.height) visit(ny * image.width + nx)
  }
}

/** Most common opaque neighbor color — used to paint filled pixels so they blend in. */
function majorityNeighborColor(image: ImageData, index: number): RGB | null {
  const counts = new Map<number, number>()
  forNeighbors(image, index, N8, (n) => {
    if (!isOpaqueAt(image.data, n)) return
    const key = toKey(...rgbAt(image.data, n))
    counts.set(key, (counts.get(key) ?? 0) + 1)
  })
  let best: number | null = null
  let bestCount = 0
  for (const [key, count] of counts) {
    if (count > bestCount) {
      best = key
      bestCount = count
    }
  }
  return best === null ? null : fromKey(best)
}

/** Connected components of pixels satisfying `match`. Returns arrays of pixel indices. */
function components(
  image: ImageData,
  match: (index: number) => boolean,
  offsets: readonly (readonly [number, number])[],
) {
  const total = image.width * image.height
  const seen = new Uint8Array(total)
  const result: number[][] = []
  for (let start = 0; start < total; start++) {
    if (seen[start] || !match(start)) continue
    const group: number[] = []
    const stack = [start]
    seen[start] = 1
    while (stack.length) {
      const current = stack.pop()!
      group.push(current)
      forNeighbors(image, current, offsets, (n) => {
        if (!seen[n] && match(n)) {
          seen[n] = 1
          stack.push(n)
        }
      })
    }
    result.push(group)
  }
  return result
}

function touchesBorder(image: ImageData, group: number[]) {
  return group.some((i) => {
    const x = i % image.width
    const y = (i - x) / image.width
    return x === 0 || y === 0 || x === image.width - 1 || y === image.height - 1
  })
}

// ─── Analysis ────────────────────────────────────────────────────────────────

export type PaletteEntry = { color: RGB; count: number }

/** Opaque colors sorted by frequency (most used first). */
export function getPalette(image: ImageData): PaletteEntry[] {
  const counts = new Map<number, number>()
  const { data } = image
  for (let i = 0; i < image.width * image.height; i++) {
    if (!isOpaqueAt(data, i)) continue
    const key = toKey(...rgbAt(data, i))
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts]
    .map(([key, count]) => ({ color: fromKey(key), count }))
    .sort((a, b) => b.count - a.count)
}

export function hasTransparency(image: ImageData) {
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i] < OPAQUE) return true
  return false
}

export function countTransparent(image: ImageData) {
  let count = 0
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i] < OPAQUE) count++
  return count
}

/** Likely background colors: the most frequent opaque colors along the image border. */
export function detectBackgroundCandidates(image: ImageData, limit = 5): RGB[] {
  const { width, height } = image
  const counts = new Map<number, number>()
  const add = (x: number, y: number) => {
    const i = y * width + x
    if (!isOpaqueAt(image.data, i)) return
    const key = toKey(...rgbAt(image.data, i))
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (let x = 0; x < width; x++) {
    add(x, 0)
    if (height > 1) add(x, height - 1)
  }
  for (let y = 1; y < height - 1; y++) {
    add(0, y)
    if (width > 1) add(width - 1, y)
  }

  const picked: RGB[] = []
  for (const [key] of [...counts].sort((a, b) => b[1] - a[1])) {
    const color = fromKey(key)
    const lab = toOklab(color)
    // Skip near-duplicates so the swatches show genuinely different choices.
    if (picked.some((p) => labDistSq(toOklab(p), lab) < 0.0016)) continue
    picked.push(color)
    if (picked.length >= limit) break
  }
  return picked
}

/**
 * Share of border pixels that sit close to the main background candidate.
 * Sprites on a flat backdrop score high; full scenes that run off the edge score low.
 */
export function backgroundDominance(image: ImageData) {
  const [candidate] = detectBackgroundCandidates(image, 1)
  if (!candidate) return 0
  const target = toOklab(candidate)
  const { width, height } = image
  let matched = 0
  let total = 0
  const check = (x: number, y: number) => {
    total++
    const i = y * width + x
    if (isOpaqueAt(image.data, i) && labDistSq(toOklab(rgbAt(image.data, i)), target) < 0.0036) {
      matched++
    }
  }
  for (let x = 0; x < width; x++) {
    check(x, 0)
    check(x, height - 1)
  }
  for (let y = 1; y < height - 1; y++) {
    check(0, y)
    check(width - 1, y)
  }
  return total ? matched / total : 0
}

/**
 * Tolerance (0–100) that swallows the backdrop's own noise: the 95th-percentile distance of
 * border pixels that are plausibly background, with some headroom. AI backdrops are rarely flat.
 */
export function suggestTolerance(image: ImageData, color: RGB) {
  const target = toOklab(color)
  const { width, height } = image
  const distances: number[] = []
  const sample = (x: number, y: number) => {
    const i = y * width + x
    if (!isOpaqueAt(image.data, i)) return
    const d = Math.sqrt(labDistSq(toOklab(rgbAt(image.data, i)), target))
    if (d < 0.1) distances.push(d)
  }
  for (let x = 0; x < width; x++) {
    sample(x, 0)
    sample(x, height - 1)
  }
  for (let y = 1; y < height - 1; y++) {
    sample(0, y)
    sample(width - 1, y)
  }
  if (!distances.length) return 12
  distances.sort((a, b) => a - b)
  const p95 = distances[Math.floor(distances.length * 0.95)]
  return Math.round(Math.min(40, Math.max(6, ((p95 * 1.5) / 0.35) * 100)))
}

// ─── Operations ──────────────────────────────────────────────────────────────

export type BackgroundOptions = {
  color: RGB
  /** 0–100. Perceptual distance from `color` that still counts as background. */
  tolerance: number
  /** Only remove background connected to the image edges (keeps same-colored details inside). */
  contiguous: boolean
}

/** Remove the background with a hard alpha cutoff: every pixel ends fully opaque or fully clear. */
export function removeBackground(image: ImageData, options: BackgroundOptions) {
  const out = clone(image)
  const { data, width, height } = out
  const total = width * height
  const target = toOklab(options.color)
  const threshold = ((options.tolerance / 100) * 0.35) ** 2

  const isBackground = (i: number) =>
    !isOpaqueAt(data, i) || labDistSq(toOklab(rgbAt(data, i)), target) <= threshold

  const remove = new Uint8Array(total)
  if (options.contiguous) {
    const stack: number[] = []
    const seed = (i: number) => {
      if (!remove[i] && isBackground(i)) {
        remove[i] = 1
        stack.push(i)
      }
    }
    for (let x = 0; x < width; x++) {
      seed(x)
      seed((height - 1) * width + x)
    }
    for (let y = 0; y < height; y++) {
      seed(y * width)
      seed(y * width + width - 1)
    }
    while (stack.length) {
      forNeighbors(out, stack.pop()!, N4, seed)
    }
  } else {
    for (let i = 0; i < total; i++) if (isBackground(i)) remove[i] = 1
  }

  for (let i = 0; i < total; i++) {
    if (remove[i] || !isOpaqueAt(data, i)) clearPixel(data, i)
    else data[i * 4 + 3] = 255
  }
  return out
}

export type CleanupOptions = {
  /** Close 1px breaks in an outline left behind by background removal. */
  bridgeGaps: boolean
  /** Fill enclosed transparent holes up to this many pixels (0 = off). */
  maxHole: number
  /** Delete floating opaque specks up to this many pixels (0 = off). */
  maxIsland: number
}

export function cleanup(image: ImageData, options: CleanupOptions) {
  let out = clone(image)

  if (options.maxIsland > 0) {
    const islands = components(out, (i) => isOpaqueAt(out.data, i), N8)
    const largest = Math.max(0, ...islands.map((g) => g.length))
    for (const group of islands) {
      if (group.length <= options.maxIsland && group.length < largest) {
        for (const i of group) clearPixel(out.data, i)
      }
    }
  }

  if (options.bridgeGaps) out = bridgeOutlineGaps(out)

  if (options.maxHole > 0) {
    const holes = components(out, (i) => !isOpaqueAt(out.data, i), N4)
    for (const group of holes) {
      if (group.length > options.maxHole || touchesBorder(out, group)) continue
      fillRegion(out, group)
    }
  }

  return out
}

/**
 * A transparent pixel is a gap when two opposite neighbors are opaque, the sprite is
 * solid on one perpendicular side and fully open on the other. That shape is an outline
 * break; channels between limbs fail the "fully open" test and are left alone.
 */
function bridgeOutlineGaps(image: ImageData) {
  const out = clone(image)
  const { width, height, data } = image
  const opaque = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && isOpaqueAt(data, y * width + x)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (opaque(x, y)) continue
      for (const [ax, ay] of [
        [1, 0],
        [0, 1],
      ]) {
        if (!opaque(x - ax, y - ay) || !opaque(x + ax, y + ay)) continue
        // Perpendicular direction
        const [px, py] = [ay, ax]
        const row = (s: number) =>
          [-1, 0, 1].map((t) => opaque(x + px * s + ax * t, y + py * s + ay * t))
        const sideA = row(1)
        const sideB = row(-1)
        const solidOpen =
          (sideA[1] && sideB.every((v) => !v)) || (sideB[1] && sideA.every((v) => !v))
        if (!solidOpen) continue

        const a = rgbAt(data, (y - ay) * width + (x - ax))
        const b = rgbAt(data, (y + ay) * width + (x + ax))
        setPixel(out.data, y * width + x, toOklab(a)[0] <= toOklab(b)[0] ? a : b)
        break
      }
    }
  }
  return out
}

/** Grow colors inward from the rim of a region until it is filled. */
function fillRegion(image: ImageData, region: number[]) {
  let pending = region
  while (pending.length) {
    const next: number[] = []
    const fills: [number, RGB][] = []
    for (const i of pending) {
      const color = majorityNeighborColor(image, i)
      if (color) fills.push([i, color])
      else next.push(i)
    }
    if (!fills.length) break
    for (const [i, color] of fills) setPixel(image.data, i, color)
    pending = next
  }
}

export type OutlineColorMode = 'darkest' | 'black' | 'selective' | 'custom'

export type OutlineOptions = {
  placement: 'outer' | 'inner'
  /** Include diagonal neighbors (square corners) instead of the classic rounded 4-way outline. */
  corners: boolean
  colorMode: OutlineColorMode
  customColor: RGB
  /** How many pixels thick the finished outline is. @default 1 */
  thickness?: number
  /**
   * Keep the line even: edges that already have a line that thick get nothing more, and
   * layers beyond it are removed. Off draws a full ring on top of whatever is there.
   */
  clean?: boolean
}

export function outline(image: ImageData, options: OutlineOptions) {
  const offsets = options.corners ? N8 : N4
  const clean = options.clean ?? true
  const thickness = Math.max(1, Math.min(4, Math.round(options.thickness ?? 1)))
  const inkThreshold = clean ? analyzePixelArt(image).inkThreshold : null

  let solid: RGB = [0, 0, 0]
  if (options.colorMode === 'custom') solid = options.customColor
  if (options.colorMode === 'darkest') {
    const palette = getPalette(image)
    solid = palette.reduce<RGB>(
      (darkest, { color }) => (toOklab(color)[0] < toOklab(darkest)[0] ? color : darkest),
      palette[0]?.color ?? [0, 0, 0],
    )
  }

  // One ring per pass; each pass reads the result of the one before.
  let current = image
  for (let layer = 0; layer < thickness; layer++) {
    const out = clone(current)
    const { data, width, height } = current
    const isInk = (i: number) =>
      inkThreshold !== null && isOpaqueAt(data, i) && toOklab(rgbAt(data, i))[0] <= inkThreshold
    /** Ink pixels in a straight line starting at `from` and walking by (dx, dy). */
    const inkRun = (from: number, dx: number, dy: number) => {
      let x = from % width
      let y = (from - x) / width
      let run = 0
      while (
        run < thickness &&
        x >= 0 &&
        y >= 0 &&
        x < width &&
        y < height &&
        isInk(y * width + x)
      ) {
        run++
        x += dx
        y += dy
      }
      return run
    }

    let drawn = 0
    for (let i = 0; i < width * height; i++) {
      const opaque = isOpaqueAt(data, i)
      if (options.placement === 'outer' ? opaque : !opaque) continue
      const x = i % width
      const y = (i - x) / width

      let edge = false
      forNeighbors(current, i, offsets, (n) => {
        if (isOpaqueAt(data, n) !== (options.placement === 'outer')) return
        // An edge whose line is already thick enough needs nothing more.
        if (options.placement === 'outer' && clean) {
          const nx = n % width
          const ny = (n - nx) / width
          if (inkRun(n, Math.sign(nx - x), Math.sign(ny - y)) >= thickness) return
        }
        edge = true
      })
      if (options.placement === 'inner' && isOnImageBorder(current, i)) edge = true
      if (!edge) continue

      if (options.colorMode !== 'selective') {
        setPixel(out.data, i, solid)
      } else if (options.placement === 'inner') {
        setPixel(out.data, i, darken(rgbAt(data, i)))
      } else {
        const neighbor = majorityNeighborColor(current, i)
        if (neighbor) setPixel(out.data, i, darken(neighbor))
      }
      drawn++
    }
    current = out
    if (!drawn) break
  }
  if (!clean) return current
  return toImageData(
    refineLines(current, {
      despeckle: false,
      closeGaps: false,
      pruneSpurs: false,
      thickness,
      corners: false,
    }),
  )
}

// ─── Line work (fast-pixelizer) ──────────────────────────────────────────────

const toImageData = (result: { data: Uint8ClampedArray; width: number; height: number }) =>
  new ImageData(new Uint8ClampedArray(result.data), result.width, result.height)

export type { CleanSpriteStats, PixelArtReport, RefineLinesOptions }

/**
 * The cropped source the grid was sampled from, one entry per animation frame. With it the
 * line work follows what the source really draws instead of guessing from the grid.
 */
export type LineGuide = { frames: ImageData[]; colCuts: number[]; rowCuts: number[] }

function sourceOf(image: ImageData, guide: LineGuide | null | undefined, frame: number) {
  const source = guide?.frames[frame]
  if (!guide || !source) return undefined
  // A guide for another grid size (a stale conversion) would point at the wrong pixels.
  if (guide.colCuts.length !== image.width + 1 || guide.rowCuts.length !== image.height + 1) {
    return undefined
  }
  return { image: source, colCuts: guide.colCuts, rowCuts: guide.rowCuts }
}

/**
 * Even outline (as thick as the art draws it), closed, no stubs, no doubled lines, no
 * single-pixel noise. Leaves the backdrop alone.
 */
export function refineWithStats(
  image: ImageData,
  options: RefineLinesOptions = {},
  guide?: LineGuide | null,
  frame = 0,
) {
  const result = cleanSprite(image, {
    ...options,
    background: false,
    source: sourceOf(image, guide, frame),
  })
  return { image: toImageData(result), stats: result.stats }
}

export function refine(
  image: ImageData,
  options: RefineLinesOptions = {},
  guide?: LineGuide | null,
  frame = 0,
) {
  return refineWithStats(image, options, guide, frame).image
}

export function analyze(image: ImageData): PixelArtReport {
  return analyzePixelArt(image)
}

/**
 * One-click cleanup: cut a flat backdrop (including holes walled in by the outline) when
 * there is one, then put the line work in order.
 */
export function autoClean(image: ImageData, guide?: LineGuide | null) {
  // Near-identical shades (AI color noise) become one color first, so lines and fills are solid.
  const merged = mergeSimilarColors(image)
  const first = cleanSprite(mapToPalette(image, merged), { source: sourceOf(image, guide, 0) })
  // Every other frame gets the settings frame 0 arrived at, so the animation does not flicker.
  const shared: CleanSpriteOptions = {
    background: first.background ?? false,
    tolerance: first.tolerance,
    inkThreshold: first.stats.inkThreshold ?? undefined,
    thickness: first.stats.thickness ?? 'auto',
    corners: first.stats.corners ?? 'auto',
  }
  const transform = (frame: ImageData, index: number) =>
    toImageData(
      cleanSprite(mapToPalette(frame, merged), {
        ...shared,
        source: sourceOf(frame, guide, index),
      }),
    )
  return {
    image: toImageData(first),
    background: first.background,
    stats: first.stats,
    transform,
  }
}

function isOnImageBorder(image: ImageData, i: number) {
  const x = i % image.width
  const y = (i - x) / image.width
  return x === 0 || y === 0 || x === image.width - 1 || y === image.height - 1
}

/** Snap every opaque pixel to the nearest palette color (perceptual OKLab distance). */
export function mapToPalette(image: ImageData, palette: RGB[]) {
  if (!palette.length) return clone(image)
  const out = clone(image)
  const labs = palette.map(toOklab)
  const cache = new Map<number, RGB>()
  for (let i = 0; i < image.width * image.height; i++) {
    if (!isOpaqueAt(out.data, i)) continue
    const color = rgbAt(out.data, i)
    const key = toKey(...color)
    let mapped = cache.get(key)
    if (!mapped) {
      const lab = toOklab(color)
      let best = 0
      let bestDist = Infinity
      for (let p = 0; p < labs.length; p++) {
        const dist = labDistSq(lab, labs[p])
        if (dist < bestDist) {
          best = p
          bestDist = dist
        }
      }
      mapped = palette[best]
      cache.set(key, mapped)
    }
    setPixel(out.data, i, mapped, 255)
  }
  return out
}

/**
 * Build an optimal `k`-color palette: weighted median cut in OKLab for a stable start,
 * then a few k-means passes to pull each color to the center of what it represents.
 */
export function buildPalette(image: ImageData, k: number): RGB[] {
  const entries = getPalette(image)
  if (entries.length <= k) return entries.map((e) => e.color)

  const points = entries.map((e) => ({ lab: toOklab(e.color), weight: e.count }))
  let boxes = [points]
  while (boxes.length < k) {
    let splitIndex = -1
    let bestScore = 0
    let axis = 0
    boxes.forEach((box, index) => {
      if (box.length < 2) return
      for (let ax = 0; ax < 3; ax++) {
        let min = Infinity
        let max = -Infinity
        let weight = 0
        for (const p of box) {
          min = Math.min(min, p.lab[ax])
          max = Math.max(max, p.lab[ax])
          weight += p.weight
        }
        const score = (max - min) * Math.sqrt(weight)
        if (score > bestScore) {
          bestScore = score
          splitIndex = index
          axis = ax
        }
      }
    })
    if (splitIndex < 0) break
    const box = [...boxes[splitIndex]].sort((a, b) => a.lab[axis] - b.lab[axis])
    const half = box.reduce((sum, p) => sum + p.weight, 0) / 2
    let acc = 0
    let cut = 1
    for (; cut < box.length - 1; cut++) {
      acc += box[cut - 1].weight
      if (acc >= half) break
    }
    boxes = [
      ...boxes.slice(0, splitIndex),
      box.slice(0, cut),
      box.slice(cut),
      ...boxes.slice(splitIndex + 1),
    ]
  }

  let centers = boxes.map(mean)
  for (let iter = 0; iter < 8; iter++) {
    const groups: (typeof points)[] = centers.map(() => [])
    for (const p of points) {
      let best = 0
      let bestDist = Infinity
      centers.forEach((c, ci) => {
        const d = labDistSq(p.lab, c)
        if (d < bestDist) {
          best = ci
          bestDist = d
        }
      })
      groups[best].push(p)
    }
    centers = groups.map((g, gi) => (g.length ? mean(g) : centers[gi]))
  }

  const unique = new Map<number, RGB>()
  for (const c of centers) {
    const rgb = fromOklab(c)
    unique.set(toKey(...rgb), rgb)
  }
  return [...unique.values()]
}

function mean(points: { lab: RGB; weight: number }[]): RGB {
  let w = 0
  const sum: RGB = [0, 0, 0]
  for (const p of points) {
    w += p.weight
    for (let ax = 0; ax < 3; ax++) sum[ax] += p.lab[ax] * p.weight
  }
  return [sum[0] / w, sum[1] / w, sum[2] / w]
}

/**
 * Collapses shades that are barely distinguishable into the more frequent one. Hue counts
 * double: dark colors sit close together in OKLab, and a dark blue lake must not turn into
 * the gray rock beside it. Returns the surviving colors, most used first.
 */
export function mergeSimilarColors(image: ImageData, threshold = 0.045): RGB[] {
  const kept: { color: RGB; lab: RGB }[] = []
  const limit = threshold * threshold
  const distSq = (p: RGB, q: RGB) =>
    (p[0] - q[0]) ** 2 + HUE_WEIGHT_SQ * ((p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2)
  for (const { color } of getPalette(image)) {
    const lab = toOklab(color)
    if (kept.some((k) => distSq(k.lab, lab) < limit)) continue
    kept.push({ color, lab })
  }
  return kept.map((k) => k.color)
}

const HUE_WEIGHT_SQ = 4

export function reducePalette(image: ImageData, k: number) {
  return mapToPalette(image, buildPalette(image, k))
}

// ─── Export ──────────────────────────────────────────────────────────────────

/** Crop away fully transparent rows/columns. Returns the input unchanged when it has no content. */
export function trimTransparent(image: ImageData) {
  const { width, height, data } = image
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isOpaqueAt(data, y * width + x)) continue
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }
  if (maxX < 0) return image
  const w = maxX - minX + 1
  const h = maxY - minY + 1
  const out = new ImageData(w, h)
  for (let y = 0; y < h; y++) {
    const from = ((minY + y) * width + minX) * 4
    out.data.set(data.subarray(from, from + w * 4), y * w * 4)
  }
  return out
}

/** Nearest-neighbor integer upscale. */
export function scaleNearest(image: ImageData, factor: number) {
  if (factor === 1) return image
  const w = image.width * factor
  const h = image.height * factor
  const out = new ImageData(w, h)
  const src = new Uint32Array(image.data.buffer, image.data.byteOffset, image.width * image.height)
  const dst = new Uint32Array(out.data.buffer)
  for (let y = 0; y < h; y++) {
    const row = ((y / factor) | 0) * image.width
    for (let x = 0; x < w; x++) dst[y * w + x] = src[row + ((x / factor) | 0)]
  }
  return out
}

/** Paint a grid-level image back to full size along the detected cell boundaries. */
export function expandWithCuts(grid: ImageData, colCuts: number[], rowCuts: number[]) {
  const width = colCuts[colCuts.length - 1]
  const height = rowCuts[rowCuts.length - 1]
  const out = new ImageData(width, height)
  const src = new Uint32Array(grid.data.buffer, grid.data.byteOffset, grid.width * grid.height)
  const dst = new Uint32Array(out.data.buffer)
  for (let row = 0; row < grid.height; row++) {
    for (let y = rowCuts[row]; y < rowCuts[row + 1]; y++) {
      for (let col = 0; col < grid.width; col++) {
        const value = src[row * grid.width + col]
        dst.fill(value, y * width + colCuts[col], y * width + colCuts[col + 1])
      }
    }
  }
  return out
}

export function uniformCuts(size: number, cells: number) {
  return Array.from({ length: cells + 1 }, (_, i) => Math.round((i * size) / cells))
}

// ─── Palettes ────────────────────────────────────────────────────────────────

// prettier-ignore
export const PRESET_PALETTES: { id: string; name: string; colors: string[] }[] = [
  {
    id: 'pico8',
    name: 'PICO-8',
    colors: [
      '#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8',
      '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa',
    ],
  },
  {
    id: 'sweetie16',
    name: 'Sweetie 16',
    colors: [
      '#1a1c2c', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#38b764', '#257179',
      '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4', '#94b0c2', '#566c86', '#333c57',
    ],
  },
  {
    id: 'endesga32',
    name: 'Endesga 32',
    colors: [
      '#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633',
      '#e43b44', '#f77622', '#feae34', '#fee761', '#63c74d', '#3e8948', '#265c42', '#193c3e',
      '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466',
      '#262b44', '#181425', '#ff0044', '#68386c', '#b55088', '#f6757a', '#e8b796', '#c28569',
    ],
  },
  {
    id: 'gameboy',
    name: 'Game Boy',
    colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  },
  {
    id: '1bit',
    name: '1-bit',
    colors: ['#000000', '#ffffff'],
  },
]
