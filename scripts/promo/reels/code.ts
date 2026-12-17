/**
 * Reel: "No AI. Just code."
 *
 * Six AI images turn into sprites one after another, each stamped with the time the
 * conversion really took in this page. Then all six stand in one scene, with what "just
 * code" means for whoever uses it: in the browser, nothing uploaded, free to ship.
 */
import { cleanSprite, fitResolutionToAspect, pixelate, snap } from 'fast-pixelizer'
import clearingUrl from '../assets/nb-scene-clearing.webp?url'
import dragonUrl from '../assets/nb-dragon.webp?url'
import foxUrl from '../assets/nb-fox.webp?url'
import ghostUrl from '../assets/nb-ghost.webp?url'
import knightUrl from '../assets/nb-knight.webp?url'
import mushroomUrl from '../assets/nb-mushroom.webp?url'
import potionUrl from '../assets/nb-potion.webp?url'
import {
  AMBER,
  GREEN,
  INK,
  MONO,
  PANEL,
  TALL,
  W,
  badges,
  bounce,
  caption,
  chipRows,
  crisp,
  cropToContent,
  ctx,
  drawBackdrop,
  drawScene,
  drawSprite,
  ease,
  easeOut,
  figure,
  fitRect,
  headline,
  iris,
  loadImage,
  loadLogo,
  makeScene,
  panel,
  progress,
  shadow,
  text,
  toCanvas,
  trim,
  withClip,
  type Rect,
  type Reel,
} from '../kit'

/** Seconds each sprite has the panel. */
const BEAT = 0.85
/** One pixel of a sprite in the closing scene, on screen. */
const SCENE_CELL = 5.2
/** Who stands where: the back row, then the front row, by index into the sprites. */
const ROWS = [
  { ground: 0.69, order: [0, 5, 1] },
  { ground: 0.81, order: [4, 3, 2] },
]

function convert(image: ImageData) {
  const grid = snap(image, { colorVariety: 32, output: 'resized' })
  const clean = cleanSprite(grid, {
    source: { image, colCuts: grid.sourceColCuts, rowCuts: grid.sourceRowCuts },
  })
  return { grid, clean }
}

async function prepare() {
  await loadLogo()
  const urls = [foxUrl, dragonUrl, potionUrl, mushroomUrl, ghostUrl, knightUrl]
  const sprites = []
  for (const url of urls) {
    const image = cropToContent(await loadImage(url), 40)
    // Once to let the engine warm up, then the fastest of three timed runs, so a busy
    // moment on the machine does not end up in the video.
    let { grid, clean } = convert(image)
    let seconds = Infinity
    for (let run = 0; run < 3; run++) {
      const started = performance.now()
      ;({ grid, clean } = convert(image))
      seconds = Math.min(seconds, (performance.now() - started) / 1000)
    }
    const actor = trim(clean)
    sprites.push({
      source: toCanvas(image),
      clean: toCanvas(clean),
      size: { w: image.width, h: image.height },
      cells: `${grid.width}×${grid.height}`,
      seconds,
      actor: crisp(actor, SCENE_CELL),
      actorSize: { w: actor.width * SCENE_CELL, h: actor.height * SCENE_CELL },
    })
  }
  const backdrop = await loadImage(clearingUrl)
  const scene = makeScene(
    pixelate(backdrop, {
      resolution: fitResolutionToAspect(backdrop, Math.round(W / SCENE_CELL)),
      mode: 'clean',
      output: 'resized',
    }),
  )
  return { sprites, total: sprites.reduce((sum, s) => sum + s.seconds, 0), scene }
}

type Assets = Awaited<ReturnType<typeof prepare>>

function render(t: number, a: Assets) {
  drawBackdrop()
  headline(['No AI. Just code.', `${a.sprites.length} sprites in ${a.total.toFixed(1)} seconds.`])
  const montage = a.sprites.length * BEAT
  const seconds = (v: number) => `${v.toFixed(2)}s`

  // One sprite per beat: the AI image, a line sweeping down it, the sprite, its time.
  const current = Math.min(a.sprites.length - 1, Math.floor(t / BEAT))
  const local = t - current * BEAT
  const sprite = a.sprites[current]
  const done = t >= montage ? 1 : progress(local, 0.2, 0.5)
  panel()
  const enter = t >= montage ? 1 : easeOut(progress(local, 0, 0.16))
  const box: Rect = { x: PANEL.x + 130, y: PANEL.y + 110, w: PANEL.w - 260, h: PANEL.h - 300 }
  const r = fitRect(sprite.size, box)
  r.x += (1 - enter) * 90
  withClip(PANEL, () => {
    const line = r.y + r.h * done
    withClip({ x: PANEL.x, y: line, w: PANEL.w, h: PANEL.y + PANEL.h - line }, () =>
      drawSprite(sprite.source, r, true, enter),
    )
    withClip({ x: PANEL.x, y: PANEL.y, w: PANEL.w, h: line - PANEL.y }, () =>
      drawSprite(sprite.clean, r, false, enter),
    )
    if (done > 0 && done < 1) {
      ctx.fillStyle = AMBER
      ctx.fillRect(r.x - 30, line - 5, r.w + 60, 10)
    }
    // The stamp: how long that took.
    const stamp = t >= montage ? 1 : progress(local, 0.5, 0.68)
    if (stamp > 0) {
      const size = 150 * (0.6 + 0.4 * bounce(stamp))
      text(seconds(sprite.seconds), W / 2, PANEL.y + PANEL.h - 70, size, GREEN, {
        family: MONO,
        weight: 700,
        align: 'center',
        alpha: Math.min(1, stamp * 3),
      })
    }
  })
  const finished = a.sprites
    .slice(0, current + (done >= 1 ? 1 : 0))
    .reduce((sum, s) => sum + s.seconds, 0)
  caption([`sprite ${current + 1} of ${a.sprites.length}`, `${sprite.cells} cells`], INK)
  figure(seconds(finished), GREEN, 'total, on this laptop')

  if (t < montage) return

  // All six in one scene, dropping in one after another.
  const since = t - montage
  iris(progress(since, 0, 0.9), TALL, { x: W / 2, y: PANEL.y + PANEL.h / 2 }, () => {
    drawScene(a.scene)
    let landed = 0
    for (const row of ROWS) {
      const ground = TALL.y + TALL.h * row.ground
      const width = row.order.reduce((sum, index) => sum + a.sprites[index].actorSize.w, 0)
      const gap = (W - width) / (row.order.length + 1)
      let x = gap
      for (const index of row.order) {
        const actor = a.sprites[index]
        const fall = progress(since, 0.5 + landed * 0.16, 0.95 + landed * 0.16)
        landed++
        // Once down, each one hops in turn, a whole pixel at a time.
        const beat = (since - 2.2 - landed * 0.25) % 2.6
        const hop =
          beat > 0 && beat < 0.4 ? Math.round(Math.sin((beat / 0.4) * Math.PI) * 4) * SCENE_CELL : 0
        const at: Rect = {
          x: Math.round(x / SCENE_CELL) * SCENE_CELL,
          y: ground - actor.actorSize.h - (1 - bounce(fall)) * 520 - hop,
          ...actor.actorSize,
        }
        x += actor.actorSize.w + gap
        if (fall <= 0) continue
        shadow(at.x + at.w / 2, ground, at.w * (hop ? 0.58 : 0.7) * ease(fall), SCENE_CELL, 0.25)
        drawSprite(actor.actor, at, true, Math.min(1, fall * 4))
      }
    }
  })
  chipRows(
    ['in your browser', 'no upload', 'no GPU', 'no credits'],
    TALL.y + 92,
    t,
    montage + 2.0,
    {
      fill: '#ffffff',
      color: INK,
      size: 42,
    },
  )
  badges(t, montage + 3.4, TALL.y + 92 + 42 * 2.2 * 2)
}

export const code: Reel<Assets> = {
  id: 'code',
  title: 'No AI. Just code.',
  duration: 12,
  prepare,
  render,
}
