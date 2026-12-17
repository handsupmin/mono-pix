/**
 * Reel: "Blurry pixel art, every pixel put back."
 *
 * Pixel art that went through a chat app or a resize comes back soft: hundreds of thousands
 * of in-between colors, no hard edges. The reel blurs a whole scene that way for real
 * (shrink, JPEG, enlarge), dives down to single pixels, and shows MonoPix finding the
 * original grid and settling every cell on one color again.
 */
import { analyzePixelArt, snap } from 'fast-pixelizer'
import harborUrl from '../assets/nb-scene-harbor.webp?url'
import {
  GREEN,
  INK,
  MUTED,
  RED,
  TALL,
  W,
  badges,
  chip,
  chipWidth,
  countColors,
  ctx,
  dive,
  drawBackdrop,
  drawGrid,
  drawSprite,
  ease,
  easeOut,
  fillCells,
  headline,
  lerp,
  loadImage,
  loadLogo,
  progress,
  project,
  statCard,
  toCanvas,
  WIDE,
  withClip,
  type Camera,
  type Rect,
  type Reel,
} from '../kit'

const T = { dive: 1.2, mush: 2.4, fix: 3.5, out: 6.0, compare: 7.2, hold: 8.8 }
/** Slightly past the panel's edges, so the art covers it. */
const PAD = -6
/** Where the lens looks: the lamp of the lighthouse, as shares of the image. */
const FOCUS = { x: 0.36, y: 0.19 }
const CELLS_ACROSS = 15

/** What a chat app does to an image: shrink it, compress it, and show it enlarged again. */
async function degrade(image: ImageData): Promise<ImageData> {
  const small = new OffscreenCanvas(Math.round(image.width * 0.55), Math.round(image.height * 0.55))
  const g = small.getContext('2d')!
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(toCanvas(image), 0, 0, small.width, small.height)
  const jpeg = await createImageBitmap(
    await small.convertToBlob({ type: 'image/jpeg', quality: 0.55 }),
  )
  const back = new OffscreenCanvas(image.width, image.height)
  const b = back.getContext('2d')!
  b.imageSmoothingEnabled = true
  b.imageSmoothingQuality = 'high'
  b.drawImage(jpeg, 0, 0, image.width, image.height)
  return b.getImageData(0, 0, image.width, image.height)
}

async function prepare() {
  await loadLogo()
  const blurry = await degrade(await loadImage(harborUrl))
  const clean = snap(blurry, { colorVariety: 64, output: 'resized' })
  const size = { w: blurry.width, h: blurry.height }
  const wide = project(size, TALL, WIDE, PAD)
  const camera: Camera = { ...FOCUS, zoom: TALL.w / CELLS_ACROSS / (wide.w / clean.width) }
  return {
    size,
    camera,
    blurry: toCanvas(blurry),
    clean,
    cleanCanvas: toCanvas(clean),
    cols: clean.sourceColCuts,
    rows: clean.sourceRowCuts,
    grid: `${clean.width}×${clean.height}`,
    colorsBefore: countColors(blurry),
    colorsAfter: analyzePixelArt(clean).colors,
  }
}

type Assets = Awaited<ReturnType<typeof prepare>>

/** The restored scene, placed over the part of the image the grid covers. */
function drawClean(a: Assets, r: Rect) {
  const sx = r.w / a.size.w
  const sy = r.h / a.size.h
  drawSprite(
    a.cleanCanvas,
    {
      x: r.x + a.cols[0] * sx,
      y: r.y + a.rows[0] * sy,
      w: (a.cols[a.cols.length - 1] - a.cols[0]) * sx,
      h: (a.rows[a.rows.length - 1] - a.rows[0]) * sy,
    },
    false,
  )
}

function render(t: number, a: Assets) {
  drawBackdrop()
  headline(['Blurry pixel art,', 'every pixel put back.'])
  const count = (n: number) => Math.round(n).toLocaleString('en-US')
  const wide = project(a.size, TALL, WIDE, PAD)
  const top = TALL.y + 78
  let label = ''
  let labelColor = INK
  let colors = a.colorsBefore

  if (t < T.mush) {
    // The scene as it came back; the lens opens on it and swallows the panel.
    const p = progress(t, T.dive, T.mush)
    dive(p, TALL, a.size, a.camera, PAD, (r, close) => drawSprite(a.blurry, r, !close))
    label = 'saved, sent, resized'
    labelColor = MUTED
  } else if (t < T.out) {
    // Single pixels: none of them is one color. Then the grid is found and every cell settles.
    const fix = progress(t, T.fix + 0.3, T.out - 0.4)
    const r = project(a.size, TALL, a.camera, PAD)
    withClip(TALL, () => {
      drawSprite(a.blurry, r, false)
      fillCells(r, a.size, TALL, a.cols, a.rows, a.clean, fix)
      const lines = ease(progress(t, T.fix, T.fix + 0.4)) * lerp(1, 0.35, fix)
      drawGrid(r, a.size, a.cols, a.rows, '#ffffff', 0.55 * lines, 3)
    })
    if (t < T.fix) {
      label = 'no pixel is one color'
      labelColor = RED
    } else {
      label = fix < 1 ? 'the grid, found by itself' : 'every cell, one color'
      labelColor = fix < 1 ? INK : GREEN
      colors = lerp(a.colorsBefore, a.colorsAfter, ease(fix))
    }
  } else if (t < T.compare) {
    const p = 1 - progress(t, T.out, T.compare - 0.15)
    dive(p, TALL, a.size, a.camera, PAD, (r) => drawClean(a, r))
    label = `${a.grid} pixel art again`
    labelColor = GREEN
    colors = a.colorsAfter
  } else {
    // Whole again. One look back at what came in, then a slow push in.
    colors = a.colorsAfter
    const push = lerp(1, 1.1, easeOut(progress(t, T.hold, T.hold + 4.5)))
    const r = project(a.size, TALL, { x: 0.42, y: 0.4, zoom: push }, PAD, {
      x: TALL.x + TALL.w * 0.42,
      y: TALL.y + TALL.h * 0.4,
    })
    withClip(TALL, () => drawClean(a, r))
    const shown = ease(progress(t, T.compare, T.compare + 0.4))
    const gone = ease(progress(t, T.hold - 0.45, T.hold - 0.05))
    const split = TALL.x + TALL.w * 0.5 * (shown - gone)
    if (split > TALL.x + 1) {
      withClip({ x: TALL.x, y: TALL.y, w: split - TALL.x, h: TALL.h }, () =>
        drawSprite(a.blurry, wide, true),
      )
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(split - 3, TALL.y, 6, TALL.h)
      chip('what came in', 40, top + 96, shown - gone, RED)
      chip('MonoPix', W - 40 - chipWidth('MonoPix'), top + 96, shown - gone, GREEN)
    }
    if (t < T.hold) {
      label = `${a.grid} pixel art again`
      labelColor = GREEN
    }
  }

  if (label) chip(label, 40, top, 1, labelColor)
  statCard(
    count(colors),
    colors > a.colorsAfter ? '#ff6b6f' : '#4ade80',
    colors > a.colorsAfter ? 'colors in the image' : `colors · ${a.grid} grid`,
    40,
    1370,
  )
  badges(t, T.hold + 0.3)
}

export const restore: Reel<Assets> = {
  id: 'restore',
  title: 'Blurry pixel art, every pixel put back.',
  duration: 12.5,
  prepare,
  render,
}
