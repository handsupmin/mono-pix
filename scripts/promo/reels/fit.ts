/**
 * Reel: "Off-grid AI pixel art, snapped to its own pixels."
 *
 * A sprite that was cropped a little no longer starts on its own pixel grid, so a plain
 * grid cuts every pixel in two. The lens dives down to single pixels, the grid lines slide
 * onto the art's pixel edges one by one, every cell settles on one color, and the sprite
 * ends up in a scene. The grids, both results and the percentages come from the real
 * pipeline.
 */
import { cleanSprite, fitResolutionToAspect, pixelate, snap } from 'fast-pixelizer'
import ghostUrl from '../assets/nb-ghost.webp?url'
import graveyardUrl from '../assets/nb-scene-graveyard.webp?url'
import {
  GREEN,
  INK,
  MUTED,
  PANEL,
  RED,
  TALL,
  W,
  badges,
  caption,
  chip,
  chipWidth,
  contentBounds,
  crisp,
  crop,
  ctx,
  dive,
  drawBackdrop,
  drawGrid,
  drawScene,
  drawSprite,
  ease,
  figure,
  fillCells,
  gridFit,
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
  trim,
  uniformCuts,
  wave,
  WIDE,
  withClip,
  type Camera,
  type Img,
  type Rect,
  type Reel,
} from '../kit'

const T = { dive: 1.0, grid: 2.1, snap: 3.7, fill: 5.6, out: 6.7, compare: 7.7, scene: 8.8 }
const PAD = 70
const LABEL = 'grid lines on pixel edges'
/** Where the lens looks: the ghost's face, as shares of the cropped image. */
const FOCUS = { x: 0.52, y: 0.37 }
/** Cells across the panel once the lens has swallowed it. */
const CELLS_ACROSS = 11
/** A cell is mixed when its quarters differ by more than this (summed RGB distance). */
const MIXED_SPREAD = 60

async function prepare() {
  await loadLogo()
  const original = await loadImage(ghostUrl)
  // Crop it the way a quick screenshot would: close to the art, a different amount on every
  // side, never on a pixel edge.
  const dot = original.width / snap(original, { output: 'resized' }).width
  const art = contentBounds(original, 0)
  const left = Math.max(0, Math.round(art.x - dot * 2.56))
  const top = Math.max(0, Math.round(art.y - dot * 2.31))
  const right = Math.min(original.width, Math.round(art.x + art.w + dot * 2.4))
  const bottom = Math.min(original.height, Math.round(art.y + art.h + dot * 2.7))
  const image = crop(original, left, top, right - left, bottom - top)

  const grid = snap(image, { colorVariety: 32, output: 'resized' })
  const clean = cleanSprite(grid, {
    source: { image, colCuts: grid.sourceColCuts, rowCuts: grid.sourceRowCuts },
  })
  const plain = pixelate(image, {
    resolution: fitResolutionToAspect(image, grid.width),
    mode: 'clean',
    output: 'resized',
  })
  const cornerCols = uniformCuts(image.width, plain.width)
  const cornerRows = uniformCuts(image.height, plain.height)

  const size = { w: image.width, h: image.height }
  const wide = project(size, PANEL, WIDE, PAD)
  const camera: Camera = {
    x: FOCUS.x,
    y: FOCUS.y,
    zoom: PANEL.w / CELLS_ACROSS / (wide.w / grid.width),
  }

  // The scene, pixelated so one of its pixels is as big as one of the sprite's.
  const hero = trim(clean)
  const heroCell = (W * 0.5) / hero.width
  const backdrop = await loadImage(graveyardUrl)
  const scene = makeScene(
    pixelate(backdrop, {
      resolution: fitResolutionToAspect(backdrop, Math.round(W / heroCell)),
      mode: 'clean',
      output: 'resized',
    }),
  )

  return {
    image,
    size,
    camera,
    source: toCanvas(image),
    plain: toCanvas(plain),
    plainCells: plain,
    clean,
    cleanCanvas: toCanvas(clean),
    cornerCols,
    cornerRows,
    fittedCols: grid.sourceColCuts,
    fittedRows: grid.sourceRowCuts,
    before: gridFit(image, cornerCols, cornerRows),
    after: gridFit(image, grid.sourceColCuts, grid.sourceRowCuts),
    cells: `${grid.width}×${grid.height}`,
    scene,
    hero: crisp(hero, scene.cell),
    heroSize: { w: hero.width, h: hero.height },
    // Where the trimmed sprite sits in the cropped image, as shares of it.
    heroHome: heroHome(clean, grid.sourceColCuts, grid.sourceRowCuts, size),
  }
}

type Assets = Awaited<ReturnType<typeof prepare>>

function heroHome(clean: Img, cols: number[], rows: number[], size: { w: number; h: number }) {
  let x0 = clean.width
  let y0 = clean.height
  let x1 = 0
  let y1 = 0
  for (let y = 0; y < clean.height; y++) {
    for (let x = 0; x < clean.width; x++) {
      if (clean.data[(y * clean.width + x) * 4 + 3] < 128) continue
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  }
  return {
    x: cols[x0] / size.w,
    y: rows[y0] / size.h,
    w: (cols[x1 + 1] - cols[x0]) / size.w,
    h: (rows[y1 + 1] - rows[y0]) / size.h,
  }
}

/**
 * Whether a pixel edge runs through the middle of a block of the image: its four quarters
 * (leaving out the rim, where the art's own soft edges sit) do not share one color.
 */
function isMixed(image: Img, x0: number, x1: number, y0: number, y1: number) {
  const insetX = (x1 - x0) * 0.22
  const insetY = (y1 - y0) * 0.22
  const left = Math.max(0, Math.round(x0 + insetX))
  const right = Math.min(image.width, Math.round(x1 - insetX))
  const top = Math.max(0, Math.round(y0 + insetY))
  const bottom = Math.min(image.height, Math.round(y1 - insetY))
  if (right - left < 2 || bottom - top < 2) return false
  const midX = (left + right) / 2
  const midY = (top + bottom) / 2
  const sums = new Float64Array(16)
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const quarter = ((y >= midY ? 2 : 0) + (x >= midX ? 1 : 0)) * 4
      const o = (y * image.width + x) * 4
      sums[quarter] += image.data[o]
      sums[quarter + 1] += image.data[o + 1]
      sums[quarter + 2] += image.data[o + 2]
      sums[quarter + 3]++
    }
  }
  let spread = 0
  for (let p = 0; p < 4; p++) {
    for (let q = p + 1; q < 4; q++) {
      if (!sums[p * 4 + 3] || !sums[q * 4 + 3]) continue
      let distance = 0
      for (let c = 0; c < 3; c++) {
        distance += Math.abs(sums[p * 4 + c] / sums[p * 4 + 3] - sums[q * 4 + c] / sums[q * 4 + 3])
      }
      spread = Math.max(spread, distance)
    }
  }
  return spread > MIXED_SPREAD
}

type CloseUp = {
  /** Opacity of the grid lines. */
  grid: number
  /** How far the plain grid has filled its cells with what a plain downscale gives. */
  mush: number
  mushAlpha: number
  /** Opacity of the frames around cells that hold two colors. */
  marks: number
  /** How far the grid lines are from the image corner to the art's pixel edges. */
  slide: number
  /** How far the cells have settled on their one color. */
  fill: number
}
const STILL: CloseUp = { grid: 1, mush: 0, mushAlpha: 0, marks: 0, slide: 0, fill: 0 }

/** The view through the lens while the grid is worked on. */
function closeUp(a: Assets, r: Rect, state: CloseUp) {
  const { marks, slide, fill } = state
  drawSprite(a.source, r, false)
  const sx = r.w / a.size.w
  const sy = r.h / a.size.h
  const across = (x: number) => (r.x + x * sx - PANEL.x) / PANEL.w
  const down = (y: number) => (r.y + y * sy - PANEL.y) / PANEL.h

  // What a plain downscale makes of each cell of the plain grid: the average of two colors.
  if (state.mushAlpha > 0) {
    ctx.save()
    ctx.globalAlpha = state.mushAlpha
    fillCells(r, a.size, PANEL, a.cornerCols, a.cornerRows, a.plainCells, state.mush)
    ctx.restore()
  }
  const count = Math.min(a.cornerCols.length, a.fittedCols.length)
  const rowCount = Math.min(a.cornerRows.length, a.fittedRows.length)
  const landedCols: number[] = []
  const movingCols: number[] = []
  const cols = Array.from({ length: count }, (_, i) => {
    const p = wave(slide, across(a.cornerCols[i]))
    const at = lerp(a.cornerCols[i], a.fittedCols[i], p)
    ;(p >= 1 ? landedCols : movingCols).push(at)
    return at
  })
  const landedRows: number[] = []
  const movingRows: number[] = []
  const rows = Array.from({ length: rowCount }, (_, i) => {
    const p = wave(slide, down(a.cornerRows[i]))
    const at = lerp(a.cornerRows[i], a.fittedRows[i], p)
    ;(p >= 1 ? landedRows : movingRows).push(at)
    return at
  })

  // Cells that hold two colors under the grid as it is right now.
  if (marks > 0) {
    ctx.save()
    ctx.globalAlpha = marks
    for (let j = 0; j + 1 < rows.length; j++) {
      if (down(rows[j + 1]) < 0 || down(rows[j]) > 1) continue
      for (let i = 0; i + 1 < cols.length; i++) {
        if (across(cols[i + 1]) < 0 || across(cols[i]) > 1) continue
        const mixed = isMixed(
          a.image,
          Math.round(cols[i]),
          Math.round(cols[i + 1]),
          Math.round(rows[j]),
          Math.round(rows[j + 1]),
        )
        if (!mixed) continue
        const box = {
          x: r.x + cols[i] * sx,
          y: r.y + rows[j] * sy,
          w: (cols[i + 1] - cols[i]) * sx,
          h: (rows[j + 1] - rows[j]) * sy,
        }
        ctx.strokeStyle = RED
        ctx.lineWidth = 5
        ctx.strokeRect(box.x + 6, box.y + 6, box.w - 12, box.h - 12)
      }
    }
    ctx.restore()
  }

  // Cells that have settled: one color each, popping in along a diagonal.
  fillCells(r, a.size, PANEL, a.fittedCols, a.fittedRows, a.clean, fill)

  drawGrid(r, a.size, movingCols, movingRows, RED, 0.7 * state.grid, 4)
  drawGrid(r, a.size, landedCols, landedRows, GREEN, 0.75 * state.grid, 4)
}

/** The finished sprite, placed over the part of the image the grid covers. */
function drawClean(a: Assets, r: Rect, image: CanvasImageSource = a.cleanCanvas) {
  const sx = r.w / a.size.w
  const sy = r.h / a.size.h
  const cols = a.fittedCols
  const rows = a.fittedRows
  drawSprite(
    image,
    {
      x: r.x + cols[0] * sx,
      y: r.y + rows[0] * sy,
      w: (cols[cols.length - 1] - cols[0]) * sx,
      h: (rows[rows.length - 1] - rows[0]) * sy,
    },
    false,
  )
}

function render(t: number, a: Assets) {
  drawBackdrop()
  headline(['Off-grid AI pixel art,', 'snapped to its own pixels.'])
  panel()
  const percent = (v: number) => `${Math.round(v * 100)}%`
  const wide = project(a.size, PANEL, WIDE, PAD)

  if (t < T.grid) {
    // The cropped sprite; the lens opens on it and swallows the panel.
    const p = progress(t, T.dive, T.grid)
    dive(p, PANEL, a.size, a.camera, PAD, (r, close) => {
      if (close) closeUp(a, r, { ...STILL, grid: ease(p) })
      else drawSprite(a.source, r, true)
    })
    caption(['AI sprite,', 'cropped a little'])
  } else if (t < T.out) {
    const slide = progress(t, T.snap + 0.25, T.fill - 0.3)
    const fill = progress(t, T.fill, T.out - 0.3)
    withClip(PANEL, () =>
      closeUp(a, project(a.size, PANEL, a.camera, PAD), {
        grid: lerp(1, 0.3, fill),
        mush: progress(t, T.grid + 0.5, T.snap - 0.35),
        mushAlpha: 1 - progress(t, T.snap, T.snap + 0.25),
        marks:
          ease(progress(t, T.grid + 0.1, T.grid + 0.4)) * (1 - progress(t, T.fill, T.fill + 0.2)),
        slide,
        fill,
      }),
    )
    const value = lerp(a.before, a.after, ease(slide))
    if (t < T.snap) caption(['a plain grid cuts', 'pixels in two'], RED)
    else if (t < T.fill) caption(['the grid slides', 'onto the pixels'], INK)
    else caption(['every cell,', 'one clean color'], GREEN)
    figure(percent(value), ease(slide) > 0.98 ? GREEN : RED, LABEL)
  } else if (t < T.scene) {
    // Back out: the same crop, now a clean sprite. One look at what a plain downscale gives.
    const p = 1 - progress(t, T.out, T.compare - 0.2)
    dive(p, PANEL, a.size, a.camera, PAD, (r) => drawClean(a, r))
    const shown = ease(progress(t, T.compare, T.compare + 0.35))
    const gone = ease(progress(t, T.scene - 0.4, T.scene - 0.05))
    const split = PANEL.x + PANEL.w * 0.5 * (shown - gone)
    if (split > PANEL.x + 1) {
      withClip({ x: PANEL.x, y: PANEL.y, w: split - PANEL.x, h: PANEL.h }, () => {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(PANEL.x, PANEL.y + 3, PANEL.w, PANEL.h - 6)
        drawSprite(a.plain, wide, false)
      })
      ctx.fillStyle = INK
      ctx.fillRect(split - 3, PANEL.y, 6, PANEL.h)
      chip('plain downscale', 40, PANEL.y + 70, shown - gone, MUTED)
      chip('MonoPix', W - 40 - chipWidth('MonoPix'), PANEL.y + 70, shown - gone, INK)
    }
    caption([`${a.cells} sprite,`, 'no settings'], GREEN)
    figure(percent(a.after), GREEN, LABEL)
  }

  if (t >= T.scene) {
    // The panel as it was, then the scene opening from the sprite.
    drawClean(a, wide)
    caption([`${a.cells} sprite,`, 'no settings'], GREEN)
    figure(percent(a.after), GREEN, LABEL)
    const p = progress(t, T.scene, T.scene + 1.0)
    const cell = a.scene.cell
    const home: Rect = {
      x: wide.x + a.heroHome.x * wide.w,
      y: wide.y + a.heroHome.y * wide.h,
      w: a.heroHome.w * wide.w,
      h: a.heroHome.h * wide.h,
    }
    const ground = TALL.y + TALL.h * 0.76
    // The ghost floats: it bobs by whole pixels, like a sprite in a game would.
    const bob = Math.round(Math.sin((t - T.scene) * 3.4) * 1.6) * cell
    const size = { w: a.heroSize.w * cell, h: a.heroSize.h * cell }
    const spot: Rect = {
      x: Math.round((W - size.w) / 2 / cell) * cell,
      y: ground - size.h - cell * 5 + bob,
      ...size,
    }
    const at = mixRect(home, spot, ease(progress(t, T.scene, T.scene + 0.8)))
    iris(p, TALL, { x: home.x + home.w / 2, y: home.y + home.h / 2 }, () => {
      drawScene(a.scene)
      shadow(W / 2, ground, size.w * (0.62 - bob / cell / 40), cell)
      drawSprite(a.hero, at, true)
    })
    badges(t, T.scene + 1.3)
  }
}

export const fit: Reel<Assets> = {
  id: 'fit',
  title: 'Off-grid AI pixel art, snapped to its own pixels.',
  duration: 12.5,
  prepare,
  render,
}
