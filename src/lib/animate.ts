/**
 * Procedural sprite animation from a single clean frame.
 *
 * No AI and no extra drawing: each preset is a short loop of pixel-exact transforms
 * (offsets, nearest-neighbor squash/stretch, shear, mirroring, flashes) applied to the sprite.
 */

import { GIFEncoder } from 'gifenc'
import { buildPalette, getPalette, mapToPalette } from '@/lib/pixel-ops'

export const ANIMATION_KINDS = [
  'breathe',
  'bounce',
  'float',
  'sway',
  'jelly',
  'spin',
  'hit',
] as const
export type AnimationKind = (typeof ANIMATION_KINDS)[number]

export const DEFAULT_FPS: Record<AnimationKind, number> = {
  breathe: 4,
  bounce: 12,
  float: 8,
  sway: 8,
  jelly: 10,
  spin: 10,
  hit: 12,
}

export type AnimationOptions = {
  kind: AnimationKind
  /** 1–4. Scales how far the motion travels, in sprite pixels. */
  strength: number
}

export type Animation = { frames: ImageData[]; fps: number }

type FrameSpec = {
  dx?: number
  dy?: number
  sx?: number
  sy?: number
  /** Horizontal offset at the top of the sprite, fading to 0 at its base. */
  shear?: number
  /** Shift everything above the pivot row down by this many pixels (idle breathing). */
  slump?: number
  flash?: boolean
}

type Bounds = { minX: number; minY: number; maxX: number; maxY: number }

function contentBounds(image: ImageData): Bounds | null {
  const { width, height, data } = image
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 128) continue
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }
  return maxX < 0 ? null : { minX, minY, maxX, maxY }
}

function specsFor({ kind, strength }: AnimationOptions): FrameSpec[] {
  const s = strength
  const wave = (count: number, fn: (t: number) => FrameSpec) =>
    Array.from({ length: count }, (_, i) => fn((i / count) * Math.PI * 2))

  switch (kind) {
    case 'breathe':
      return [
        {},
        {},
        { slump: Math.max(1, Math.round(s / 2)) },
        { slump: Math.max(1, Math.round(s / 2)) },
      ]
    case 'bounce': {
      const peak = 2 + s * 2
      const squash = 0.06 + s * 0.03
      return [
        { sy: 1 - squash, sx: 1 + squash },
        {},
        { dy: -Math.round(peak * 0.55), sy: 1 + squash / 2, sx: 1 - squash / 2 },
        { dy: -Math.round(peak * 0.9) },
        { dy: -peak },
        { dy: -Math.round(peak * 0.9) },
        { dy: -Math.round(peak * 0.55), sy: 1 + squash / 2, sx: 1 - squash / 2 },
        {},
      ]
    }
    case 'float':
      return wave(8, (t) => ({ dy: -Math.round((Math.sin(t) + 1) * s * 0.75) }))
    case 'sway':
      return wave(8, (t) => ({ shear: Math.round(Math.sin(t) * s) }))
    case 'jelly': {
      const amount = 0.04 + s * 0.025
      return wave(8, (t) => ({ sx: 1 + Math.sin(t) * amount, sy: 1 - Math.sin(t) * amount }))
    }
    case 'spin':
      return wave(12, (t) => ({ sx: Math.cos(t) }))
    case 'hit': {
      const shake = Math.max(1, Math.round(s / 2))
      return [
        { flash: true, dx: -shake },
        { dx: shake },
        { flash: true, dx: -shake },
        { dx: shake },
        {},
        {},
        {},
        {},
      ]
    }
  }
}

/** Inverse-map every destination pixel back into the sprite (nearest neighbor, no blending). */
function renderFrame(
  src: ImageData,
  bounds: Bounds,
  canvas: { width: number; height: number; offsetX: number; offsetY: number },
  spec: FrameSpec,
) {
  const out = new ImageData(canvas.width, canvas.height)
  const srcPixels = new Uint32Array(src.data.buffer, src.data.byteOffset, src.width * src.height)
  const dst = new Uint32Array(out.data.buffer)
  const spriteHeight = bounds.maxY - bounds.minY + 1
  // Anchor at the feet, horizontally centered: squash and spin keep the sprite planted.
  const anchorX = (bounds.minX + bounds.maxX + 1) / 2
  const anchorY = bounds.maxY + 1
  const sx = Math.sign(spec.sx ?? 1) * Math.max(0.08, Math.abs(spec.sx ?? 1))
  const sy = spec.sy ?? 1
  const dx = spec.dx ?? 0
  const dy = spec.dy ?? 0
  const pivotY = bounds.minY + Math.round(spriteHeight * 0.55)
  const flashColor = 0xffffffff

  const sample = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= src.width || y >= src.height) return 0
    const value = srcPixels[y * src.width + x]
    return value >>> 24 >= 128 ? value : 0
  }

  for (let Y = 0; Y < canvas.height; Y++) {
    for (let X = 0; X < canvas.width; X++) {
      // Destination → sprite space
      const px = X - canvas.offsetX + 0.5
      const py = Y - canvas.offsetY + 0.5
      let fy = anchorY + (py - anchorY - dy) / sy
      const heightRatio = Math.min(1, Math.max(0, (anchorY - fy) / spriteHeight))
      const shift = spec.shear ? Math.round(spec.shear * heightRatio) : 0
      let fx = anchorX + (px - anchorX - dx - shift) / sx
      let value = 0

      if (spec.slump) {
        // Upper body drops onto the (unchanged) lower body.
        const upper = sample(Math.floor(fx), Math.floor(fy - spec.slump))
        if (upper && Math.floor(fy - spec.slump) < pivotY) value = upper
        else if (Math.floor(fy) >= pivotY) value = sample(Math.floor(fx), Math.floor(fy))
      } else {
        fx = Math.floor(fx)
        fy = Math.floor(fy)
        value = sample(fx, fy)
      }

      if (value) dst[Y * canvas.width + X] = spec.flash ? flashColor : value
    }
  }
  return out
}

export function buildAnimation(image: ImageData, options: AnimationOptions): Animation | null {
  const bounds = contentBounds(image)
  if (!bounds) return null
  const spriteWidth = bounds.maxX - bounds.minX + 1
  const spriteHeight = bounds.maxY - bounds.minY + 1
  const specs = specsFor(options)

  // Render on a roomy canvas, then crop every frame to the union of motion + original frame,
  // so frames share one size and the sprite never clips.
  const pad = Math.ceil(Math.max(spriteWidth, spriteHeight) * 0.25) + options.strength * 3 + 2
  const roomy = {
    width: image.width + pad * 2,
    height: image.height + pad * 2,
    offsetX: pad,
    offsetY: pad,
  }
  const frames = specs.map((spec) => renderFrame(image, bounds, roomy, spec))

  const originalFrame = {
    minX: pad,
    minY: pad,
    maxX: pad + image.width - 1,
    maxY: pad + image.height - 1,
  }
  return {
    frames: cropFrames(frames, unionBounds(frames, originalFrame)!),
    fps: DEFAULT_FPS[options.kind],
  }
}

function unionBounds(frames: ImageData[], start: Bounds | null = null) {
  let union = start
  for (const frame of frames) {
    const b = contentBounds(frame)
    if (!b) continue
    union = union
      ? {
          minX: Math.min(union.minX, b.minX),
          minY: Math.min(union.minY, b.minY),
          maxX: Math.max(union.maxX, b.maxX),
          maxY: Math.max(union.maxY, b.maxY),
        }
      : b
  }
  return union
}

function cropFrames(frames: ImageData[], { minX, minY, maxX, maxY }: Bounds) {
  const w = maxX - minX + 1
  const h = maxY - minY + 1
  return frames.map((frame) => {
    const out = new ImageData(w, h)
    for (let y = 0; y < h; y++) {
      const from = ((minY + y) * frame.width + minX) * 4
      out.data.set(frame.data.subarray(from, from + w * 4), y * w * 4)
    }
    return out
  })
}

/** Crop all frames to the tightest box that still contains every frame's content. */
export function trimFrames(frames: ImageData[]) {
  const union = unionBounds(frames)
  return union ? cropFrames(frames, union) : frames
}

/** Horizontal strip, one frame per cell — the format most engines import directly. */
export function toSpriteSheet(frames: ImageData[]) {
  const { width, height } = frames[0]
  const sheet = new ImageData(width * frames.length, height)
  frames.forEach((frame, i) => {
    for (let y = 0; y < height; y++) {
      sheet.data.set(
        frame.data.subarray(y * width * 4, (y + 1) * width * 4),
        (y * sheet.width + i * width) * 4,
      )
    }
  })
  return sheet
}

/** Lossless GIF when the sprite fits in 255 colors (index 0 is reserved for transparency). */
export function encodeGif(frames: ImageData[], fps: number): Uint8Array {
  const sheet = toSpriteSheet(frames)
  let source = frames
  if (getPalette(sheet).length > 255) {
    const reduced = buildPalette(sheet, 255)
    source = frames.map((frame) => mapToPalette(frame, reduced))
  }

  const lookup = new Map<number, number>()
  const palette: number[][] = [[0, 0, 0]]
  const indexed = source.map((frame) => {
    const index = new Uint8Array(frame.width * frame.height)
    for (let i = 0; i < index.length; i++) {
      const o = i * 4
      if (frame.data[o + 3] < 128) continue
      const key = (frame.data[o] << 16) | (frame.data[o + 1] << 8) | frame.data[o + 2]
      let slot = lookup.get(key)
      if (slot === undefined) {
        slot = palette.length
        palette.push([frame.data[o], frame.data[o + 1], frame.data[o + 2]])
        lookup.set(key, slot)
      }
      index[i] = slot
    }
    return index
  })

  // GIF palettes must be a power of two in length.
  let size = 2
  while (size < palette.length) size *= 2
  while (palette.length < size) palette.push([0, 0, 0])

  const gif = GIFEncoder()
  const delay = Math.round(1000 / fps)
  indexed.forEach((index, i) => {
    gif.writeFrame(index, source[i].width, source[i].height, {
      palette: i === 0 ? palette : undefined,
      delay,
      transparent: true,
      transparentIndex: 0,
      dispose: 2,
    })
  })
  gif.finish()
  return gif.bytes()
}
