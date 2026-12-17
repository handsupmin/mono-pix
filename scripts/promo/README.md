# MonoPix promo reels

Four 9:16 (1080×1920) shorts, about 12 s each, one idea per reel. Every pixel and number on
screen comes out of the real `fast-pixelizer` pipeline, run in the page when it loads.

| Reel      | `?reel=`  | What it shows                                                                                                                                            |
| --------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grid fit  | `fit`     | A sprite cropped off its own grid. Up close a plain grid cuts its pixels in two; the grid lines slide onto the art's pixel edges and every cell settles. |
| GIF       | `gif`     | An AI GIF converted frame by frame (several grids, colors that drift) against one grid and one palette. Out as a GIF or a sprite sheet, then walking.    |
| Restore   | `restore` | A whole scene blurred the way a chat app does it (shrink, JPEG, enlarge), then every pixel put back: the color count drops to a real palette.            |
| Just code | `code`    | Six sprites converted one after another, each stamped with the time it really took, then all six in one scene: in the browser, nothing uploaded, no GPU. |

Every reel is built the same way:

1. One title, on screen from the first frame to the last. The address sits above it.
2. The art fills the panel. The monocle from the logo opens over it and grows until it has
   swallowed the panel, so single pixels fill the screen.
3. The work happens on those pixels: grid lines move, cells settle on one color, colors merge.
4. The lens pulls back out, and the result ends up in a scene, with the closing badges (free,
   open source, MIT license, commercial use OK) over the sky.

Look: light paper background, the app's sans and mono type, amber as the one accent. Text
stays above the bottom sixth of the frame, which apps cover with their own captions. There is
no sound; add music where you post it.

## Files

- `kit.ts` — the stage: canvas, colors, type, the camera (`project`, `dive`, `iris`), cells
  settling (`fillCells`), scenes, chips, and the measurements shown on screen.
- `reels/*.ts` — one storyboard per reel: `prepare()` runs the pipeline once, `render(t)`
  draws the frame at `t` seconds.
- `reel.ts` — picks the reel from `?reel=` and wires up Play / Record.
- `assets/nb-*` — sprites and `nb-scene-*` backdrops, generated with Nano Banana. A backdrop
  is pixelated in the page so one of its pixels is as big as one of the sprite's. Swap any of
  them for your own.

## Render

```bash
npm run dev
# open http://localhost:5173/scripts/promo/reel.html?reel=fit
```

- **Play** previews it; **Record WebM** saves a real-time recording.
- Frame-exact: call `await window.reel.ready`, then `window.reel.renderAt(frame / 30)` for
  each frame (`window.reel.duration` seconds in all) and save `canvas#reel` (`toDataURL`).
  Encode with:

```bash
ffmpeg -framerate 30 -i frames/%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 17 -movflags +faststart reel.mp4
```
