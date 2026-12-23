# MonoPix

<p align="center">
  <img src="./docs/logo.png" alt="MonoPix 標誌" width="300" />
</p>

**讓假像素畫變成真的**

快速、免費、在瀏覽器中直接執行。無需伺服器，無需帳號。

![License](https://img.shields.io/badge/license-MIT-blue) ![React](https://img.shields.io/badge/React-19-61dafb) ![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6)

[English](./README.md) · [한국어](./README.ko.md) · [日本語](./README.ja.md) · [简体中文](./README.zh.md) · [Español](./README.es.md)

---

## 立即體驗

**[www.mono-pix.com](https://www.mono-pix.com)**

<p align="center">
  <img src="./docs/convert-example.gif" alt="清晰與細膩轉換的動態示例" width="350" height="350" />
</p>

---

## Snap — 將假像素畫變成真正的像素藝術

AI 生成的圖片*看起來*像像素畫，但其實不是。邊緣模糊、有抗鋸齒、網格沒對齊。**Snap 模式會自動偵測原始像素網格，用乾淨的單一顏色重建每個格子。** 透明度也會被保留。不需要設定解析度，全部自動搞定。

| 轉換前（模糊、網格錯位）                                             | 轉換後（乾淨、均勻）                                                | 轉換後 + 網格疊加                                                      |
| -------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| <img src="./docs/4.snap-before.png" alt="Snap 轉換前" width="200" /> | <img src="./docs/5.snap-after.png" alt="Snap 轉換後" width="200" /> | <img src="./docs/6.snap-after-grid.png" alt="Snap 網格" width="200" /> |

基於 [`fast-pixelizer`](https://github.com/handsupmin/fast-pixelizer) 驅動。

**輸入品質說明**

ChatGPT 生成的「像素畫風」圖片，通常不是很理想的 Snap 輸入。它看起來像像素畫，但原圖本身往往已經帶有格子寬高不均、邊界發虛、軸線輕微歪斜等問題。Snap 可以把結果重新規整，但如果原始格子一開始就不一致，就很難保證完美修復。

如果你是專門為了 Snap 去生成新素材，更推薦使用 Nano Banana，或者任何從一開始就能更穩定保持正方形低解析度網格的生成流程。

---

## 主要功能

- **Snap** — 把 AI 生成的「假像素畫」變成真正的像素藝術。網格自動偵測，透明度保留
- **裁切** — 支援拖曳和縮放的 1:1 比例編輯器
- **清晰 (Clean)** — 取每個格子中出現次數最多的顏色，邊緣銳利，畫風感強。8×8 到 256×256
- **細膩 (Detail)** — 取每個格子的平均顏色，漸變更柔和，細節更豐富
- **插畫 (Illustration)** — 先畫出不中斷的 1 像素線條，再用平整的顏色填滿。適合把插畫轉成像素畫
- **比較** — 轉換前 / 轉換後 / 分割畫面比較
- **下載** — 匯出為 PNG，可保持原始裁切尺寸或按所選解析度調整大小
- **歷史紀錄** — 最近 10 條結果本地儲存在瀏覽器中
- **多語言** — 英語、韓語、日語、中文（簡體、繁體）、西班牙語

所有處理均在 Web Worker 中執行，資料不會離開你的裝置。

---

## 示例

| 原圖                                                             | 清晰 (Clean)                                                    | 細膩 (Detail)                                                    |
| ---------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------- |
| <img src="./docs/1.convert-before.png" alt="原圖" width="200" /> | <img src="./docs/2.convert-clean.png" alt="清晰" width="200" /> | <img src="./docs/3.convert-detail.png" alt="細膩" width="200" /> |

**清晰 (Clean)** 取每個格子出現最多的顏色 — 邊緣銳利，圖形感強。

**細膩 (Detail)** 取每個格子的平均顏色 — 漸變更平滑，紋理更豐富。

---

## 開始使用

**執行環境:** Node.js 18 及以上

```bash
git clone https://github.com/handsupmin/mono-pix.git
cd mono-pix
npm install
npm run dev
```

在瀏覽器中開啟 [http://localhost:5173](http://localhost:5173)。

---

## 指令

| 命令               | 說明            |
| ------------------ | --------------- |
| `npm run dev`      | 啟動開發伺服器  |
| `npm run build`    | 正式環境建置    |
| `npm run preview`  | 預覽建置結果    |
| `npm run lint`     | 執行 ESLint     |
| `npm run lint:fix` | ESLint 自動修復 |
| `npm run format`   | Prettier 格式化 |

---

## 技術堆疊

[React 19](https://react.dev) · [TypeScript 5.9](https://www.typescriptlang.org) · [Vite](https://vite.dev) · [Tailwind CSS v4](https://tailwindcss.com) · [shadcn/ui](https://ui.shadcn.com) · [Zustand](https://zustand-demo.pmnd.rs) · [fast-pixelizer](https://github.com/handsupmin/fast-pixelizer) · [Dexie.js](https://dexie.org) · [react-easy-crop](https://github.com/ValentinH/react-easy-crop) · [react-i18next](https://react.i18next.com)

---

## 貢獻

歡迎任何形式的貢獻！Fork 這個儲存庫，建立一個分支，然後提交 PR 就可以了。

```bash
npm run lint:fix   # 自动修复 lint 错误
npm run format     # 格式化代码
npm run build      # 验证构建通过
```

---

## 支援

如果你喜歡 MonoPix，請我喝杯咖啡吧！

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/handsupmin)

---

## 授權條款

MIT
