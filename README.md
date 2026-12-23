# MonoPix

<p align="center">
  <img src="./docs/logo.png" alt="MonoPix logo" width="250" />
</p>

**Turn Fake Pixel Art Real**

Fast, free, and runs in your browser. No server, no account.

![License](https://img.shields.io/badge/license-MIT-blue) ![React](https://img.shields.io/badge/React-19-61dafb) ![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6)

[한국어](./README.ko.md) · [日本語](./README.ja.md) · [简体中文](./README.zh.md) · [繁體中文](./README.zh-TW.md) · [Español](./README.es.md)

---

## Try It Now

**[www.mono-pix.com](https://www.mono-pix.com)**

<p align="center">
  <img src="./docs/convert-example.gif" alt="Animated example of Clean and Detail conversion" width="350" height="350" />
</p>

---

## Snap — Turn Fake Pixel Art into Real Pixel Art

Most AI-generated pixel art is **fake** — blurry edges, anti-aliased borders, misaligned grids. It _looks_ like pixel art but every cell has slightly different sizes and mixed colors.

**Snap fixes all of that.** It auto-detects the original pixel grid, rebuilds every cell with a single clean color, and outputs a perfectly uniform grid. Transparency is fully preserved.

No resolution to set. No manual alignment. Just drop the image and hit convert.

| Before (blurry, misaligned)                                          | After (clean, uniform)                                             | After + Grid overlay                                                         |
| -------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| <img src="./docs/4.snap-before.png" alt="Snap Before" width="200" /> | <img src="./docs/5.snap-after.png" alt="Snap After" width="200" /> | <img src="./docs/6.snap-after-grid.png" alt="Snap After Grid" width="200" /> |

Powered by [`fast-pixelizer`](https://github.com/handsupmin/fast-pixelizer) — our open-source pixel art engine.

**Input quality note**

ChatGPT-generated "pixel art" is often a poor Snap input. It may look pixelated, but the source image itself frequently contains uneven cell widths, uneven cell heights, soft edges, and off-axis boundaries before repair even starts. Snap can regularize that output, but it cannot guarantee perfect recovery when the original lattice was already inconsistent.

If you are generating new images specifically for Snap, we recommend Nano Banana or any workflow that preserves a true square low-resolution grid from the start.

---

## Clean & Detail — Generate Pixel Art from Any Image

| Original                                                             | Clean                                                            | Detail                                                             |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| <img src="./docs/1.convert-before.png" alt="Original" width="200" /> | <img src="./docs/2.convert-clean.png" alt="Clean" width="200" /> | <img src="./docs/3.convert-detail.png" alt="Detail" width="200" /> |

**Clean** — most frequent color per cell. Sharp, graphic edges.

**Detail** — average color per cell. Smoother gradients, more texture.

**Illustration** — unbroken one-pixel lines first, then flat color between them. For turning drawings into pixel art.

---

## Features

- **Snap** — auto-detect pixel grid in AI art, rebuild with perfect alignment. Transparency preserved
- **Clean Lines** — the outline your art drew, measured from the original: 1px stays 1px, thick stays thick, no outline means none is added. Closed, even, no doubled lines, no stubs, no backdrop specks. One-click **Auto clean** also cuts a flat backdrop
- **GIF & video** — drop a GIF, MP4 or WEBM: every frame snaps to one shared grid and palette (no jitter), then download a pixel GIF or sprite sheet
- **Finds the grid wherever the sprite sits** — crop it, pad it, draw it off-center: Snap reads the pixel size from the art and lines the grid up with its pixel edges before sampling
- **Quality score** — 0–100 score with outline coverage, even-line share, stray line pixels, mixed corners and orphan pixels
- **Clean / Detail** — convert any image to pixel art, 8×8 to 256×256
- **Crop** — 1:1 editor with drag & zoom
- **Compare** — before / after / split views + Monocle magnifier for snap results
- **Download** — PNG export, original size or resized
- **History** — last 10 results saved locally
- **Dark mode** — full dark mode support
- **i18n** — English, Korean, Japanese, Chinese (Simplified and Traditional), Spanish; follows the browser language on the first visit

All processing runs in a Web Worker. Nothing leaves your device.

---

## Getting Started

**Requirements:** Node.js 18+

```bash
git clone https://github.com/handsupmin/mono-pix.git
cd mono-pix
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

---

## Scripts

| Command            | Description              |
| ------------------ | ------------------------ |
| `npm run dev`      | Start development server |
| `npm run build`    | Production build         |
| `npm run preview`  | Preview production build |
| `npm run lint`     | Run ESLint               |
| `npm run lint:fix` | Auto-fix lint errors     |
| `npm run format`   | Format with Prettier     |

---

## Stack

[React 19](https://react.dev) · [TypeScript 5.9](https://www.typescriptlang.org) · [Vite](https://vite.dev) · [Tailwind CSS v4](https://tailwindcss.com) · [shadcn/ui](https://ui.shadcn.com) · [Zustand](https://zustand-demo.pmnd.rs) · [fast-pixelizer](https://github.com/handsupmin/fast-pixelizer) · [Dexie.js](https://dexie.org) · [react-easy-crop](https://github.com/ValentinH/react-easy-crop) · [react-i18next](https://react.i18next.com)

---

## Contributing

Contributions are welcome! Fork the repo, create a branch, and open a PR.

```bash
npm run lint:fix   # fix lint errors
npm run format     # format code
npm run build      # verify build passes
```

---

## Support

If you like MonoPix, consider buying me a coffee!

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/handsupmin)

---

## License

MIT
