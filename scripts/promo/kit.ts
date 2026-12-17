/**
 * Shared stage for the MonoPix promo reels (1080×1920, 9:16): the canvas, the look (light
 * paper, the app's type, amber as the one accent, the monocle from the logo as a lens), the
 * camera that dives down to single pixels, and the drawing helpers every reel uses.
 *
 * A reel keeps one title on screen and lets the art do the talking: the sprite fills the
 * panel, the lens swallows the view until single pixels fill it, the work happens on those
 * pixels, and the result ends up in a scene.
 */
import logoUrl from '../../src/assets/logo.webp?url'

export type Img = { data: Uint8ClampedArray; width: number; height: number }
export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type Size = { w: number; h: number }

/** One reel: `prepare` runs the real pipeline once, `render` draws the frame at `t` seconds. */
export interface Reel<A = unknown> {
  id: string
  title: string
  duration: number
  prepare: () => Promise<A>
  render: (t: number, assets: A) => void
}

export const W = 1080
export const H = 1920
export const FPS = 30

export const PAPER = '#f4f1ea'
export const INK = '#141414'
export const MUTED = '#8b867b'
export const AMBER = '#f5a900'
export const RED = '#e5484d'
export const GREEN = '#17924f'
export const SANS =
  '"Pretendard Variable", Pretendard, -apple-system, "SF Pro Display", system-ui, sans-serif'
export const MONO = '"SF Mono", ui-monospace, Menlo, Consolas, monospace'

/** The square the art is worked on, edge to edge under the title. */
export const PANEL: Rect = { x: 0, y: 380, w: W, h: 1080 }
/** The same panel grown to the bottom of the frame, for the closing scene. */
export const TALL: Rect = { x: 0, y: 380, w: W, h: H - 380 }
/** Text stays above this line: apps cover what is below with their own captions. */
export const SAFE_BOTTOM = 1600
const LENS_RADIUS = 190

export const canvas = document.getElementById('reel') as HTMLCanvasElement
export const ctx = canvas.getContext('2d')!

// ─── Loading ─────────────────────────────────────────────────────────────────

export async function loadBitmap(url: string) {
  return createImageBitmap(await (await fetch(url)).blob())
}

export async function loadImage(url: string): Promise<ImageData> {
  const bitmap = await loadBitmap(url)
  const c = new OffscreenCanvas(bitmap.width, bitmap.height)
  const g = c.getContext('2d')!
  g.drawImage(bitmap, 0, 0)
  return g.getImageData(0, 0, bitmap.width, bitmap.height)
}

let logo: ImageBitmap | null = null
/** Loaded once; every reel shows it in the header and on the end card. */
export async function loadLogo() {
  logo ??= await loadBitmap(logoUrl)
  return logo
}

export function toCanvas(img: Img) {
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  c.getContext('2d')!.putImageData(
    new ImageData(new Uint8ClampedArray(img.data), img.width, img.height),
    0,
    0,
  )
  return c
}

/** A rectangle cut out of an image, as a new image. */
export function crop(image: Img, x: number, y: number, width: number, height: number): ImageData {
  const out = new ImageData(width, height)
  for (let row = 0; row < height; row++) {
    const start = ((y + row) * image.width + x) * 4
    out.data.set(image.data.subarray(start, start + width * 4), row * width * 4)
  }
  return out
}

/**
 * The part of an image that is not backdrop (the color of its top-left pixel), grown by
 * `margin` px on every side and kept inside the image.
 */
export function contentBounds(image: Img, margin: number): Rect {
  const { data, width, height } = image
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      const off =
        Math.abs(data[o] - data[0]) +
        Math.abs(data[o + 1] - data[1]) +
        Math.abs(data[o + 2] - data[2])
      if (off <= 60) continue
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w: width, h: height }
  const x = Math.max(0, Math.round(x0 - margin))
  const y = Math.max(0, Math.round(y0 - margin))
  return {
    x,
    y,
    w: Math.min(width, Math.round(x1 + 1 + margin)) - x,
    h: Math.min(height, Math.round(y1 + 1 + margin)) - y,
  }
}

/** An image cut down to its art plus `margin` px of backdrop. */
export function cropToContent(image: Img, margin: number): ImageData {
  const b = contentBounds(image, margin)
  return crop(image, b.x, b.y, b.w, b.h)
}

export const uniformCuts = (size: number, cells: number) =>
  Array.from({ length: cells + 1 }, (_, i) => Math.round((i * size) / cells))

// ─── Measuring ───────────────────────────────────────────────────────────────

/**
 * Share of the art's pixel edges (places where the color changes along one axis) that lie
 * within 1 px of a grid line.
 */
export function onEdges(image: Img, axis: 'x' | 'y', cuts: number[]) {
  const length = axis === 'x' ? image.width : image.height
  const other = axis === 'x' ? image.height : image.width
  const profile = new Float64Array(length + 1)
  for (let j = 0; j < other; j++) {
    for (let i = 1; i < length; i++) {
      const a = axis === 'x' ? (j * image.width + i) * 4 : (i * image.width + j) * 4
      const b = axis === 'x' ? a - 4 : a - image.width * 4
      const change =
        Math.abs(image.data[a] - image.data[b]) +
        Math.abs(image.data[a + 1] - image.data[b + 1]) +
        Math.abs(image.data[a + 2] - image.data[b + 2])
      if (change > 48) profile[i]++
    }
  }
  const near = new Uint8Array(length + 1)
  for (const cut of cuts) {
    for (let d = -1; d <= 1; d++) if (cut + d >= 0 && cut + d <= length) near[cut + d] = 1
  }
  let total = 0
  let on = 0
  for (let i = 0; i <= length; i++) {
    total += profile[i]
    if (near[i]) on += profile[i]
  }
  return total ? on / total : 0
}

/** Share of pixel edges on grid lines, averaged over both axes. */
export function gridFit(image: Img, colCuts: number[], rowCuts: number[]) {
  return (onEdges(image, 'x', colCuts) + onEdges(image, 'y', rowCuts)) / 2
}

// ─── Motion ──────────────────────────────────────────────────────────────────

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
export const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2)
export const easeOut = (v: number) => 1 - (1 - v) ** 3
export const progress = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p
export const mix = (a: Point, b: Point, p: number): Point => ({
  x: lerp(a.x, b.x, p),
  y: lerp(a.y, b.y, p),
})

export const mixRect = (a: Rect, b: Rect, p: number): Rect => ({
  x: lerp(a.x, b.x, p),
  y: lerp(a.y, b.y, p),
  w: lerp(a.w, b.w, p),
  h: lerp(a.h, b.h, p),
})
/** A short overshoot, for things that land. */
export const bounce = (v: number) => {
  const p = clamp01(v)
  return 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2
}

// ─── Images ──────────────────────────────────────────────────────────────────

/** The opaque part of an image, as a new image. */
export function trim(image: Img): ImageData {
  let x0 = image.width
  let y0 = image.height
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] < 128) continue
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  }
  if (x1 < 0) return crop(image, 0, 0, image.width, image.height)
  return crop(image, x0, y0, x1 - x0 + 1, y1 - y0 + 1)
}

/**
 * Pixel art enlarged by a whole factor, so that drawing it smoothed at any size keeps every
 * pixel the same width (nearest-neighbor at a fractional size makes some pixels wider).
 */
export function crisp(image: Img, onScreenCell: number): HTMLCanvasElement {
  const factor = Math.max(1, Math.ceil(onScreenCell))
  const out = document.createElement('canvas')
  out.width = image.width * factor
  out.height = image.height * factor
  const g = out.getContext('2d')!
  g.imageSmoothingEnabled = false
  g.drawImage(toCanvas(image), 0, 0, out.width, out.height)
  return out
}

export function countColors(image: Img) {
  const colors = new Set<number>()
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] < 128) continue
    colors.add((image.data[i] << 16) | (image.data[i + 1] << 8) | image.data[i + 2])
  }
  return colors.size
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

/** Largest font size up to `size` at which `value` fits in `width`. */
function fitSize(value: string, size: number, width: number, weight: number, family: string) {
  ctx.save()
  ctx.font = `${weight} ${size}px ${family}`
  const measured = ctx.measureText(value).width
  ctx.restore()
  return measured > width ? (size * width) / measured : size
}

export function text(
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  options: { weight?: number; family?: string; align?: CanvasTextAlign; alpha?: number } = {},
) {
  if ((options.alpha ?? 1) <= 0) return
  ctx.save()
  ctx.globalAlpha = options.alpha ?? 1
  ctx.font = `${options.weight ?? 800} ${size}px ${options.family ?? SANS}`
  ctx.textAlign = options.align ?? 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = color
  ctx.fillText(value, x, y)
  ctx.restore()
}

export function withClip(box: Rect, draw: () => void) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.w, box.h)
  ctx.clip()
  draw()
  ctx.restore()
}

/** Width a chip of this label takes. */
export function chipWidth(label: string, size = 40) {
  ctx.save()
  ctx.font = `600 ${size}px ${MONO}`
  const width = ctx.measureText(label).width + size * 1.3
  ctx.restore()
  return width
}

/** A pill with monospace text, anchored by its left-center. */
export function chip(
  label: string,
  x: number,
  y: number,
  alpha: number,
  fill = INK,
  color = '#fff',
  size = 40,
) {
  if (alpha <= 0) return
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.font = `600 ${size}px ${MONO}`
  const pad = size * 0.65
  const width = ctx.measureText(label).width + pad * 2
  ctx.beginPath()
  ctx.roundRect(x, y - size * 0.9, width, size * 1.8, size * 0.9)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.fillStyle = color
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + pad, y + 2)
  ctx.restore()
}

/** Chips in rows that wrap at the frame margin; each pops in `stagger` seconds after the last. */
export function chipRows(
  labels: string[],
  top: number,
  t: number,
  start: number,
  options: { fill?: string; color?: string; size?: number; stagger?: number } = {},
) {
  const size = options.size ?? 40
  const stagger = options.stagger ?? 0.12
  let x = 72
  let y = top
  labels.forEach((label, index) => {
    const width = chipWidth(label, size)
    if (x + width > W - 72) {
      x = 72
      y += size * 2.2
    }
    const p = easeOut(progress(t, start + index * stagger, start + index * stagger + 0.3))
    chip(label, x, y + (1 - p) * 26, p, options.fill ?? INK, options.color ?? '#fff', size)
    x += width + 16
  })
}

/** What every reel closes on, over the sky of its scene. */
export function badges(t: number, start: number, top = TALL.y + 92) {
  chipRows(['free', 'open source', 'MIT license', 'commercial use OK'], top, t, start, {
    size: 42,
  })
}

export function drawSprite(image: CanvasImageSource, r: Rect, smooth: boolean, alpha = 1) {
  if (alpha <= 0) return
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.imageSmoothingEnabled = smooth
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, r.x, r.y, r.w, r.h)
  ctx.restore()
}

/** The largest rectangle with the proportions of `size`, centered in `box`. */
export function fitRect(size: Size, box: Rect): Rect {
  const scale = Math.min(box.w / size.w, box.h / size.h)
  return {
    x: box.x + (box.w - size.w * scale) / 2,
    y: box.y + (box.h - size.h * scale) / 2,
    w: size.w * scale,
    h: size.h * scale,
  }
}

/**
 * The smallest rectangle with the proportions of `size` that covers `box`. `anchorY` says
 * which part survives the trim: 0 keeps the top, 1 the bottom.
 */
export function coverRect(size: Size, box: Rect, anchorY = 0.5): Rect {
  const scale = Math.max(box.w / size.w, box.h / size.h)
  return {
    x: box.x + (box.w - size.w * scale) / 2,
    y: box.y + (box.h - size.h * scale) * anchorY,
    w: size.w * scale,
    h: size.h * scale,
  }
}

/** Paper, the logo and the address (on screen from the first frame to the last). */
export function drawBackdrop() {
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, W, H)
  if (logo) {
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(logo, 72, 58, 60, 60)
    ctx.restore()
  }
  text('mono-pix.com', 148, 102, 40, INK, { family: MONO, weight: 700 })
}

/** The one title a reel keeps for its whole length. */
export function headline(lines: [string, string]) {
  const size = Math.min(...lines.map((line) => fitSize(line, 86, W - 144, 800, SANS)))
  text(lines[0], 72, 232, size, INK)
  text(lines[1], 72, 232 + size * 1.14, size, AMBER)
}

/** The white sheet the art sits on. */
export function panel(box: Rect = PANEL, fill = '#ffffff') {
  ctx.save()
  ctx.fillStyle = fill
  ctx.fillRect(box.x, box.y, box.w, box.h)
  ctx.fillStyle = 'rgba(20,20,20,0.08)'
  ctx.fillRect(box.x, box.y, box.w, 3)
  ctx.fillRect(box.x, box.y + box.h - 3, box.w, 3)
  ctx.restore()
}

/** What is happening, in one or two short lines under the panel. */
export function caption(lines: string | [string, string], color = MUTED, alpha = 1) {
  const top = PANEL.y + PANEL.h
  const [first, second] = typeof lines === 'string' ? [lines] : lines
  text(first, 72, top + 74, 42, color, { family: MONO, weight: 600, alpha })
  if (second) text(second, 72, top + 128, 42, color, { family: MONO, weight: 600, alpha })
}

/** The one number under the panel, right-aligned, with what it counts beneath it. */
export function figure(value: string, color: string, label?: string, alpha = 1) {
  const size = fitSize(value, 104, 400, 700, MONO)
  text(value, W - 72, PANEL.y + PANEL.h + 104, size, color, {
    family: MONO,
    weight: 700,
    align: 'right',
    alpha,
  })
  if (label) {
    text(label, W - 72, PANEL.y + PANEL.h + 150, 30, MUTED, {
      family: MONO,
      weight: 500,
      align: 'right',
      alpha,
    })
  }
}

/** Grid lines over `r`, which shows an image `size` px wide; cuts are in image pixels. */
export function drawGrid(
  r: Rect,
  size: Size,
  colCuts: number[],
  rowCuts: number[],
  color: string,
  alpha = 0.5,
  lineWidth = 2,
) {
  if (alpha <= 0) return
  const sx = r.w / size.w
  const sy = r.h / size.h
  ctx.save()
  ctx.strokeStyle = color
  ctx.globalAlpha = alpha
  ctx.lineWidth = lineWidth
  ctx.beginPath()
  for (const cut of colCuts) {
    ctx.moveTo(r.x + cut * sx, r.y)
    ctx.lineTo(r.x + cut * sx, r.y + r.h)
  }
  for (const cut of rowCuts) {
    ctx.moveTo(r.x, r.y + cut * sy)
    ctx.lineTo(r.x + r.w, r.y + cut * sy)
  }
  ctx.stroke()
  ctx.restore()
}

/** How far along something at share `u` of the way across is, when a wave is `p` done. */
export const wave = (p: number, u: number) => ease(clamp01(p * 1.7 - 0.7 * clamp01(u)))

/**
 * Cells settling on their one color: each cell of `cells` (1 px = 1 cell) pops in over the
 * block of the image it stands for, along a diagonal wave that is `p` done. `r` is where the
 * image is drawn, `box` the panel the wave crosses; cuts are in image pixels.
 */
export function fillCells(
  r: Rect,
  size: Size,
  box: Rect,
  colCuts: number[],
  rowCuts: number[],
  cells: Img,
  p: number,
  blank = '#ffffff',
) {
  if (p <= 0) return
  const sx = r.w / size.w
  const sy = r.h / size.h
  const across = (x: number) => (r.x + x * sx - box.x) / box.w
  const down = (y: number) => (r.y + y * sy - box.y) / box.h
  const columns = Math.min(cells.width, colCuts.length - 1)
  const lines = Math.min(cells.height, rowCuts.length - 1)
  for (let j = 0; j < lines; j++) {
    if (down(rowCuts[j + 1]) < 0 || down(rowCuts[j]) > 1) continue
    for (let i = 0; i < columns; i++) {
      if (across(colCuts[i + 1]) < 0 || across(colCuts[i]) > 1) continue
      const done = wave(p, (across(colCuts[i]) + down(rowCuts[j])) / 2)
      if (done <= 0) continue
      const o = (j * cells.width + i) * 4
      ctx.fillStyle =
        cells.data[o + 3] >= 128
          ? `rgb(${cells.data[o]},${cells.data[o + 1]},${cells.data[o + 2]})`
          : blank
      const w = (colCuts[i + 1] - colCuts[i]) * sx
      const h = (rowCuts[j + 1] - rowCuts[j]) * sy
      const scale = done >= 1 ? 1 : 0.35 + 0.65 * bounce(done)
      ctx.fillRect(
        r.x + colCuts[i] * sx + (w * (1 - scale)) / 2 - 0.5,
        r.y + rowCuts[j] * sy + (h * (1 - scale)) / 2 - 0.5,
        w * scale + 1,
        h * scale + 1,
      )
    }
  }
}

/** A number on a dark card, for reels whose art fills the frame. */
export function statCard(
  value: string,
  color: string,
  label: string,
  x: number,
  y: number,
  alpha = 1,
) {
  if (alpha <= 0) return
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.font = `700 92px ${MONO}`
  const valueWidth = ctx.measureText(value).width
  ctx.font = `500 32px ${MONO}`
  const width = Math.max(valueWidth, ctx.measureText(label).width) + 72
  ctx.beginPath()
  ctx.roundRect(x, y, width, 190, 36)
  ctx.fillStyle = 'rgba(20,20,20,0.92)'
  ctx.fill()
  ctx.restore()
  text(value, x + 36, y + 108, 92, color, { family: MONO, weight: 700, alpha })
  text(label, x + 36, y + 158, 32, 'rgba(255,255,255,0.7)', { family: MONO, weight: 500, alpha })
}

// ─── Camera ──────────────────────────────────────────────────────────────────

/** What the panel looks at: a point of the image (as shares of its size) and a zoom. */
export type Camera = { x: number; y: number; zoom: number }
export const WIDE: Camera = { x: 0.5, y: 0.5, zoom: 1 }

/**
 * Where an image of `size` lands on screen when `box` shows it through `cam`. At zoom 1 it
 * fits the box with `pad` px to spare; the camera's point sits under `center` (the middle of
 * the box unless given).
 */
export function project(size: Size, box: Rect, cam: Camera, pad = 0, center?: Point): Rect {
  const base = fitRect(size, {
    x: box.x + pad,
    y: box.y + pad,
    w: box.w - pad * 2,
    h: box.h - pad * 2,
  })
  const w = base.w * cam.zoom
  const h = base.h * cam.zoom
  const c = center ?? { x: box.x + box.w / 2, y: box.y + box.h / 2 }
  return { x: c.x - cam.x * w, y: c.y - cam.y * h, w, h }
}

/** The monocle's rim, glint and chain, as in the logo. */
function rim(center: Point, radius: number, alpha: number) {
  if (alpha <= 0 || radius < 4) return
  const scale = Math.min(1.6, radius / LENS_RADIUS)
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.lineWidth = 18 * scale
  ctx.strokeStyle = INK
  ctx.beginPath()
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.lineWidth = 5 * scale
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'
  ctx.beginPath()
  ctx.arc(center.x, center.y, radius - 22 * scale, Math.PI * 1.08, Math.PI * 1.42)
  ctx.stroke()
  ctx.fillStyle = INK
  const knob = { x: center.x - radius * 0.76, y: center.y - radius * 0.76 }
  ctx.beginPath()
  ctx.arc(knob.x, knob.y, 26 * scale, 0, Math.PI * 2)
  ctx.fill()
  for (let link = 0; link < 7; link++) {
    ctx.beginPath()
    ctx.arc(
      knob.x - 22 * scale - link * 3 * scale,
      knob.y + (36 + link * 30) * scale,
      9 * scale,
      0,
      Math.PI * 2,
    )
    ctx.fill()
  }
  ctx.restore()
}

/**
 * The dive: at `p` = 0 the panel shows the whole image, at 1 it shows `target`. In between
 * the monocle opens over the spot and grows until it has swallowed the panel, so the zoom
 * reads as looking through the lens. Run `p` backwards to pull out again.
 *
 * `layers` draws the art into the rectangle it is given; `close` tells it whether that is
 * the view through the lens.
 */
export function dive(
  p: number,
  box: Rect,
  size: Size,
  target: Camera,
  pad: number,
  layers: (r: Rect, close: boolean) => void,
  fill = '#ffffff',
) {
  if (p >= 1) {
    withClip(box, () => layers(project(size, box, target, pad), true))
    return
  }
  const wide = project(size, box, WIDE, pad)
  withClip(box, () => layers(wide, false))
  if (p <= 0) return

  const opened = easeOut(progress(p, 0, 0.25))
  const grown = ease(progress(p, 0.3, 1))
  const center = mix(
    { x: wide.x + target.x * wide.w, y: wide.y + target.y * wide.h },
    { x: box.x + box.w / 2, y: box.y + box.h / 2 },
    grown,
  )
  const radius = lerp(LENS_RADIUS * opened, Math.hypot(box.w, box.h) / 2 + 40, grown)
  const near = Math.min(target.zoom, 2.4)
  const cam = { ...target, zoom: near * (target.zoom / near) ** grown }
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.w, box.h)
  ctx.clip()
  ctx.save()
  ctx.beginPath()
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2)
  ctx.clip()
  ctx.fillStyle = fill
  ctx.fillRect(box.x, box.y, box.w, box.h)
  layers(project(size, box, cam, pad, center), true)
  ctx.restore()
  rim(center, radius, 1 - progress(grown, 0.7, 1))
  ctx.restore()
}

/**
 * The closing reveal: a round opening that grows from `center` until it covers `box`, with
 * the monocle's rim on its edge while it is small.
 */
export function iris(p: number, box: Rect, center: Point, draw: () => void) {
  if (p <= 0) return
  if (p >= 1) {
    withClip(box, draw)
    return
  }
  const reach = Math.max(
    Math.hypot(center.x - box.x, center.y - box.y),
    Math.hypot(box.x + box.w - center.x, center.y - box.y),
    Math.hypot(center.x - box.x, box.y + box.h - center.y),
    Math.hypot(box.x + box.w - center.x, box.y + box.h - center.y),
  )
  const radius = lerp(40, reach + 30, ease(p))
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.w, box.h)
  ctx.clip()
  ctx.save()
  ctx.beginPath()
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2)
  ctx.clip()
  draw()
  ctx.restore()
  rim(center, radius, 1 - progress(p, 0.55, 0.9))
  ctx.restore()
}

// ─── Scenes ──────────────────────────────────────────────────────────────────

/** A pixel-art backdrop, ready to cover the tall panel. `cell` is one of its pixels on screen. */
export type Scene = { image: HTMLCanvasElement; rect: Rect; cell: number }

/** `art` is the backdrop at grid level (1 px = 1 cell). */
export function makeScene(art: Img, anchorY = 1): Scene {
  const rect = coverRect({ w: art.width, h: art.height }, TALL, anchorY)
  const cell = rect.w / art.width
  return { image: crisp(art, cell), rect, cell }
}

export function drawScene(scene: Scene) {
  drawSprite(scene.image, scene.rect, true)
}

/** A flat pixel-art shadow under something standing at (`x`, `y`), `width` px wide. */
export function shadow(x: number, y: number, width: number, cell: number, alpha = 0.28) {
  ctx.save()
  ctx.fillStyle = `rgba(10,10,20,${alpha})`
  const rows = [0.72, 1, 0.72]
  rows.forEach((share, row) => {
    const w = Math.round((width * share) / cell) * cell
    ctx.fillRect(x - w / 2, y + (row - 1) * cell, w, cell)
  })
  ctx.restore()
}
