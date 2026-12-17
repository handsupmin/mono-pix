/**
 * MonoPix promo reels (1080×1920, 9:16). Pick one with `?reel=<id>`.
 *
 * Every pixel and number on screen comes out of the real fast-pixelizer pipeline, run in
 * this page when it loads; nothing is mocked up.
 *
 * `window.reel.renderAt(t)` draws the frame at `t` seconds (deterministic), so frames can
 * be captured one by one for a frame-exact MP4.
 */
import { FPS, canvas, type Reel } from './kit'
import { code } from './reels/code'
import { fit } from './reels/fit'
import { gif } from './reels/gif'
import { restore } from './reels/restore'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each reel has its own assets
const REELS: Reel<any>[] = [fit, gif, restore, code]

declare global {
  interface Window {
    reel: {
      id: string
      fps: number
      duration: number
      ready: Promise<void>
      renderAt: (t: number) => void
    }
  }
}

const requested = new URLSearchParams(location.search).get('reel')
const reel = REELS.find((r) => r.id === requested) ?? REELS[0]

const status = document.getElementById('status')!
const playButton = document.getElementById('play') as HTMLButtonElement
const recordButton = document.getElementById('record') as HTMLButtonElement
const list = document.getElementById('reels')!
for (const r of REELS) {
  const link = document.createElement('a')
  link.href = `?reel=${r.id}`
  link.textContent = `${r.id} — ${r.title}`
  if (r === reel) link.style.fontWeight = '700'
  list.append(link)
}

let assets: unknown = null
window.reel = {
  id: reel.id,
  fps: FPS,
  duration: reel.duration,
  ready: reel.prepare().then((a) => {
    assets = a
    reel.render(0, a)
    status.textContent = `Ready · ${reel.id} · ${reel.duration}s`
    playButton.disabled = false
    recordButton.disabled = false
  }),
  renderAt: (t) => assets && reel.render(t, assets),
}

function play(onEnd?: () => void) {
  const start = performance.now()
  const tick = (now: number) => {
    const t = (now - start) / 1000
    if (t >= reel.duration) {
      window.reel.renderAt(reel.duration - 1 / FPS)
      onEnd?.()
      return
    }
    window.reel.renderAt(t)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

playButton.onclick = () => play()
recordButton.onclick = () => {
  const recorder = new MediaRecorder(canvas.captureStream(FPS), {
    mimeType: 'video/webm;codecs=vp9',
    videoBitsPerSecond: 12_000_000,
  })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => chunks.push(e.data)
  recorder.onstop = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))
    a.download = `mono-pix-${reel.id}.webm`
    a.click()
  }
  recorder.start()
  play(() => recorder.stop())
}
