/**
 * Reel: "AI GIF in. Pixel-perfect GIF out."
 *
 * An AI-made animation, converted two ways. Frame by frame, every frame gets its own grid
 * and its own colors: seen through the lens, the pixels shift and shimmer. MonoPix finds
 * one grid and one palette for the whole animation: the grid locks, the colors snap
 * together, and the sprite walks off into a scene. Both versions and the counts are real.
 */
import {
  cleanSprite,
  fitResolutionToAspect,
  pixelate,
  snap,
  snapFrames,
  type CleanSpriteOptions,
} from 'fast-pixelizer'
import { decompressFrames, parseGIF } from 'gifuct-js'
import chickUrl from '../assets/nb-chick.gif?url'
import meadowUrl from '../assets/nb-scene-meadow.webp?url'
import {
  AMBER,
  GREEN,
  INK,
  PANEL,
  RED,
  TALL,
  W,
  badges,
  caption,
  chip,
  crisp,
  crop,
  ctx,
  dive,
  drawBackdrop,
  drawGrid,
  drawScene,
  drawSprite,
  ease,
  easeOut,
  figure,
  headline,
  iris,
  lerp,
  loadImage,
  loadLogo,
  makeScene,
  mixRect,
  panel,
  progress,
  project,
  shadow,
  toCanvas,
  uniformCuts,
  WIDE,
  type Camera,
  type Img,
  type Rect,
  type Reel,
} from '../kit'

const T = { dive: 1.2, jitter: 2.3, lock: 4.6, out: 6.5, sheet: 7.5, scene: 8.7 }
const PAD = 60
/** The strip at the foot of the panel that holds the palette, then the sprite sheet. */
const TRAY: Rect = { x: 40, y: PANEL.y + PANEL.h - 190, w: W - 80, h: 160 }
/** The part of the panel the art uses, above the tray. */
const ART: Rect = { x: PANEL.x, y: PANEL.y, w: PANEL.w, h: PANEL.h - 220 }
/** Where the lens looks: the chick's head, as shares of the window around the sprite. */
const FOCUS = { x: 0.66, y: 0.27 }
const CELLS_ACROSS = 13

type Color = [number, number, number]

async function loadGif(url: string): Promise<{ frames: ImageData[]; fps: number }> {
  const gif = parseGIF(await (await fetch(url)).arrayBuffer())
  const parts = decompressFrames(gif, true)
  const screen = new OffscreenCanvas(gif.lsd.width, gif.lsd.height)
  const g = screen.getContext('2d')!
  const frames: ImageData[] = []
  let delay = 0
  for (const part of parts) {
    const { left, top, width, height } = part.dims
    const patch = new OffscreenCanvas(width, height)
    patch
      .getContext('2d')!
      .putImageData(new ImageData(new Uint8ClampedArray(part.patch), width, height), 0, 0)
    g.drawImage(patch, left, top)
    frames.push(g.getImageData(0, 0, screen.width, screen.height))
    delay += part.delay || 100
  }
  return { frames, fps: Math.max(1, Math.round(1000 / (delay / parts.length))) }
}

function colorsOf(image: Img, into: Set<number>) {
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] < 128) continue
    into.add((image.data[i] << 16) | (image.data[i + 1] << 8) | image.data[i + 2])
  }
}

/** A set of packed colors as a strip: dark to light. */
function strip(colors: Set<number>): Color[] {
  const light = ([r, g, b]: Color) => r * 0.3 + g * 0.59 + b * 0.11
  return [...colors]
    .map((c): Color => [c >> 16, (c >> 8) & 255, c & 255])
    .sort((a, b) => light(a) - light(b))
}

async function prepare() {
  await loadLogo()
  const { frames, fps } = await loadGif(chickUrl)

  // Frame by frame: what converting each frame as its own image gives.
  const separateColors = new Set<number>()
  const grids = new Set<string>()
  const separate = frames.map((image) => {
    const grid = snap(image, { colorVariety: 24, output: 'resized' })
    const clean = cleanSprite(grid, {
      source: { image, colCuts: grid.sourceColCuts, rowCuts: grid.sourceRowCuts },
    })
    grids.add(`${grid.width}×${grid.height}`)
    colorsOf(clean, separateColors)
    return toCanvas(clean)
  })

  // Together: one grid and one palette, and frame 0's cleanup settings for every frame.
  const shared = snapFrames(frames, { colorVariety: 24 })
  const togetherColors = new Set<number>()
  let settings: CleanSpriteOptions = {}
  const together = shared.frames.map((data, index) => {
    const clean = cleanSprite(
      { data, width: shared.width, height: shared.height },
      {
        ...settings,
        source: { image: frames[index], colCuts: shared.colCuts, rowCuts: shared.rowCuts },
      },
    )
    if (index === 0) {
      settings = {
        background: clean.background ?? false,
        tolerance: clean.tolerance,
        inkThreshold: clean.stats.inkThreshold ?? undefined,
        thickness: clean.stats.thickness ?? 'auto',
        corners: clean.stats.corners ?? 'auto',
      }
    }
    colorsOf(clean, togetherColors)
    return clean
  })

  // The cells the sprite uses in any frame, so every version is seen through one window.
  let x0 = shared.width
  let y0 = shared.height
  let x1 = 0
  let y1 = 0
  for (const frame of together) {
    for (let y = 0; y < frame.height; y++) {
      for (let x = 0; x < frame.width; x++) {
        if (frame.data[(y * frame.width + x) * 4 + 3] < 128) continue
        x0 = Math.min(x0, x)
        y0 = Math.min(y0, y)
        x1 = Math.max(x1, x)
        y1 = Math.max(y1, y)
      }
    }
  }
  const margin = 3
  const view = {
    x: Math.max(0, x0 - margin) / shared.width,
    y: Math.max(0, y0 - margin) / shared.height,
    w: Math.min(shared.width, x1 - x0 + 1 + margin * 2) / shared.width,
    h: Math.min(shared.height, y1 - y0 + 1 + margin * 2) / shared.height,
  }
  const size = { w: view.w * frames[0].width, h: view.h * frames[0].height }
  const wide = project(size, ART, WIDE, PAD)
  const camera: Camera = {
    ...FOCUS,
    zoom: PANEL.w / CELLS_ACROSS / (wide.w / (view.w * shared.width)),
  }

  // The palettes as strips, and where each frame-by-frame color ends up in the shared one.
  const before = strip(separateColors)
  const after = strip(togetherColors)
  const target = before.map((c) => {
    let best = 0
    let distance = Infinity
    after.forEach((d, index) => {
      const gap = (c[0] - d[0]) ** 2 + (c[1] - d[1]) ** 2 + (c[2] - d[2]) ** 2
      if (gap < distance) {
        distance = gap
        best = index
      }
    })
    return best
  })

  // The walker: every frame cut to the same box, and a scene with pixels of its size.
  const box = { w: x1 - x0 + 1, h: y1 - y0 + 1 }
  const cell = (W * 0.4) / box.w
  const backdrop = await loadImage(meadowUrl)
  const scene = makeScene(
    pixelate(backdrop, {
      resolution: fitResolutionToAspect(backdrop, Math.round(W / cell)),
      mode: 'clean',
      output: 'resized',
    }),
  )

  return {
    fps,
    source: frames.map(toCanvas),
    separate,
    together: together.map(toCanvas),
    view,
    size,
    camera,
    cols: shared.width,
    rows: shared.height,
    grids: grids.size,
    grid: `${shared.width}×${shared.height}`,
    before,
    after,
    target,
    scene,
    walker: together.map((frame) => crisp(crop(frame, x0, y0, box.w, box.h), scene.cell)),
    walkerSize: box,
    // The walker's box inside the window, as shares of it.
    home: {
      x: (x0 / shared.width - view.x) / view.w,
      y: (y0 / shared.height - view.y) / view.h,
      w: box.w / shared.width / view.w,
      h: box.h / shared.height / view.h,
    },
  }
}

type Assets = Awaited<ReturnType<typeof prepare>>

/** One frame, seen through the shared window, drawn into `r`. */
function drawFrame(a: Assets, frame: HTMLCanvasElement, r: Rect, smooth: boolean) {
  ctx.save()
  ctx.imageSmoothingEnabled = smooth
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(
    frame,
    a.view.x * frame.width,
    a.view.y * frame.height,
    a.view.w * frame.width,
    a.view.h * frame.height,
    r.x,
    r.y,
    r.w,
    r.h,
  )
  ctx.restore()
}

/** The pixel grid of a converted frame, over the window drawn in `r`. */
function frameGrid(
  a: Assets,
  frame: { width: number; height: number },
  r: Rect,
  color: string,
  alpha: number,
) {
  const whole: Rect = {
    x: r.x - (a.view.x / a.view.w) * r.w,
    y: r.y - (a.view.y / a.view.h) * r.h,
    w: r.w / a.view.w,
    h: r.h / a.view.h,
  }
  drawGrid(
    whole,
    { w: frame.width, h: frame.height },
    uniformCuts(frame.width, frame.width),
    uniformCuts(frame.height, frame.height),
    color,
    alpha,
    3,
  )
}

function tray(alpha: number) {
  if (alpha <= 0) return
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.roundRect(TRAY.x, TRAY.y, TRAY.w, TRAY.h, 32)
  ctx.fillStyle = '#f4f1ea'
  ctx.fill()
  ctx.restore()
}

/** The palette: every frame-by-frame color, sliding into its place in the shared palette. */
function palette(a: Assets, shown: number, merge: number) {
  const inner: Rect = { x: TRAY.x + 24, y: TRAY.y + 24, w: TRAY.w - 48, h: TRAY.h - 48 }
  const from = inner.w / a.before.length
  const to = inner.w / a.after.length
  const m = ease(merge)
  // The shared palette underneath, so no slot is left empty once the colors have merged.
  if (m > 0) {
    ctx.save()
    ctx.globalAlpha = m
    a.after.forEach((color, index) => {
      ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`
      ctx.fillRect(inner.x + index * to - 0.5, inner.y, to + 1, inner.h)
    })
    ctx.restore()
  }
  a.before.forEach((color, index) => {
    const p = easeOut(
      progress(shown, index / a.before.length / 1.5, index / a.before.length / 1.5 + 0.33),
    )
    if (p <= 0) return
    const end = a.after[a.target[index]]
    const x = lerp(inner.x + index * from, inner.x + a.target[index] * to, m)
    const w = lerp(from, to, m)
    const mixed = color.map((c, channel) => Math.round(lerp(c, end[channel], m)))
    ctx.fillStyle = `rgb(${mixed[0]},${mixed[1]},${mixed[2]})`
    const h = inner.h * p
    ctx.fillRect(x - 0.5, inner.y + (inner.h - h) / 2, w + 1, h)
  })
}

/** The sprite sheet: every frame side by side, the one on screen framed in amber. */
function sheet(a: Assets, shown: number, index: number) {
  const height = TRAY.h - 32
  const width = (height * a.walkerSize.w) / a.walkerSize.h
  const gap = 22
  a.walker.forEach((frame, i) => {
    const p = easeOut(progress(shown, i * 0.15, i * 0.15 + 0.4))
    if (p <= 0) return
    const r: Rect = {
      x: TRAY.x + 30 + i * (width + gap),
      y: TRAY.y + 16 + (1 - p) * 20,
      w: width,
      h: height,
    }
    ctx.save()
    ctx.globalAlpha = p
    ctx.beginPath()
    ctx.roundRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12, 16)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    if (i === index) {
      ctx.lineWidth = 6
      ctx.strokeStyle = AMBER
      ctx.stroke()
    }
    ctx.restore()
    drawSprite(frame, r, true, p)
  })
  const x = TRAY.x + 30 + a.walker.length * (width + gap) + 20
  chip('GIF', x, TRAY.y + 46, easeOut(progress(shown, 0.5, 0.8)), INK, '#fff', 36)
  chip('sprite sheet', x, TRAY.y + 116, easeOut(progress(shown, 0.6, 0.9)), INK, '#fff', 36)
}

function render(t: number, a: Assets) {
  drawBackdrop()
  headline(['AI GIF in.', 'Pixel-perfect GIF out.'])
  panel()
  const index = Math.floor(t * a.fps) % a.source.length
  const wide = project(a.size, ART, WIDE, PAD)
  const close = project(a.size, ART, a.camera, PAD)
  const count = (n: number) => String(Math.round(n))

  if (t < T.jitter) {
    // The GIF as it came; the lens opens on it and shows what frame by frame makes of it.
    const p = progress(t, T.dive, T.jitter)
    dive(p, ART, a.size, a.camera, PAD, (r, near) => {
      if (!near) return drawFrame(a, a.source[index], r, true)
      drawFrame(a, a.separate[index], r, false)
      frameGrid(a, a.separate[index], r, RED, 0.55 * ease(p))
    })
    caption(['AI GIF,', `${a.source.length} frames`])
  } else if (t < T.out) {
    const locked = t >= T.lock
    ctx.save()
    ctx.beginPath()
    ctx.rect(ART.x, ART.y, ART.w, ART.h)
    ctx.clip()
    if (locked) {
      drawFrame(a, a.together[index], close, false)
      frameGrid(a, { width: a.cols, height: a.rows }, close, GREEN, 0.6)
    } else {
      drawFrame(a, a.separate[index], close, false)
      frameGrid(a, a.separate[index], close, RED, 0.55)
    }
    ctx.restore()
    tray(easeOut(progress(t, T.jitter + 0.1, T.jitter + 0.4)))
    const merge = progress(t, T.lock + 0.15, T.lock + 1.1)
    palette(a, progress(t, T.jitter + 0.2, T.jitter + 1.3), merge)
    if (locked) caption(['MonoPix: one grid,', 'one palette'], GREEN)
    else caption(['frame by frame:', `${a.grids} grids, it jitters`], RED)
    figure(
      count(lerp(a.before.length, a.after.length, ease(merge))),
      merge >= 1 ? GREEN : RED,
      `colors across ${a.source.length} frames`,
    )
  } else if (t < T.scene) {
    // Back out: the same walk, steady now, and out as a GIF or a sprite sheet.
    const p = 1 - progress(t, T.out, T.sheet - 0.1)
    dive(p, ART, a.size, a.camera, PAD, (r) => drawFrame(a, a.together[index], r, false))
    tray(1)
    const swap = progress(t, T.sheet - 0.35, T.sheet - 0.1)
    if (swap < 1) {
      ctx.save()
      ctx.globalAlpha = 1 - swap
      palette(a, 1, 1)
      ctx.restore()
    }
    sheet(a, progress(t, T.sheet - 0.1, T.sheet + 0.9), index)
    caption(['out as a GIF', 'or a sprite sheet'], GREEN)
    figure(a.grid, GREEN, 'one grid for every frame')
  }

  if (t >= T.scene) {
    drawFrame(a, a.together[index], wide, false)
    tray(1)
    sheet(a, 1, index)
    caption(['out as a GIF', 'or a sprite sheet'], GREEN)
    figure(a.grid, GREEN, 'one grid for every frame')

    const cell = a.scene.cell
    const local = t - T.scene
    const home: Rect = {
      x: wide.x + a.home.x * wide.w,
      y: wide.y + a.home.y * wide.h,
      w: a.home.w * wide.w,
      h: a.home.h * wide.h,
    }
    const size = { w: a.walkerSize.w * cell, h: a.walkerSize.h * cell }
    const ground = TALL.y + TALL.h * 0.8
    // It walks to the right, a whole pixel at a time.
    const x = Math.round((W * 0.1 + local * 125) / cell) * cell
    const spot: Rect = { x, y: ground - size.h, ...size }
    const at = mixRect(home, spot, ease(progress(local, 0, 0.8)))
    iris(progress(local, 0, 1.0), TALL, { x: home.x + home.w / 2, y: home.y + home.h / 2 }, () => {
      drawScene(a.scene)
      shadow(at.x + at.w / 2, ground - cell, size.w * 0.5, cell, 0.22)
      drawSprite(a.walker[index], at, true)
    })
    badges(t, T.scene + 1.3)
  }
}

export const gif: Reel<Assets> = {
  id: 'gif',
  title: 'AI GIF in. Pixel-perfect GIF out.',
  duration: 12.5,
  prepare,
  render,
}
