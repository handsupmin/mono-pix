import { decompressFrames, parseGIF } from 'gifuct-js'
import { imageDataToDataUrl } from '@/lib/canvas'
import type { UploadedImage } from '@/stores/upload.store'

export const SUPPORTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
export const SUPPORTED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime']
export const SUPPORTED_TYPES = [...SUPPORTED_IMAGE_TYPES, ...SUPPORTED_VIDEO_TYPES]

const MAX_IMAGE_SIZE = 20 * 1024 * 1024
const MAX_VIDEO_SIZE = 80 * 1024 * 1024
/** Frames beyond this are dropped evenly; pixel animations rarely need more. */
const MAX_FRAMES = 96
/** Total decoded pixels across frames, to keep memory and conversion time sane. */
const MAX_TOTAL_PIXELS = 48_000_000
const VIDEO_FPS = 12
const VIDEO_MAX_SECONDS = 10
const VIDEO_MAX_SIDE = 1024

export type Animation = { frames: ImageData[]; fps: number }

type LoadResult = { image: UploadedImage } | { error: string }

export function validateMediaFile(file: File): string | null {
  if (!SUPPORTED_TYPES.includes(file.type)) return 'errors.unsupportedFormat'
  const limit = file.type.startsWith('video/') ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE
  if (file.size > limit) return 'errors.fileTooLarge'
  return null
}

/** Reads any supported upload. GIFs and videos come back with their frames decoded. */
export async function loadMediaFile(file: File): Promise<LoadResult> {
  const invalid = validateMediaFile(file)
  if (invalid) return { error: invalid }
  try {
    if (file.type === 'image/gif') {
      const animation = await decodeGif(file)
      if (animation && animation.frames.length > 1) return { image: fromAnimation(file, animation) }
    }
    if (file.type.startsWith('video/')) {
      return { image: fromAnimation(file, await decodeVideo(file)) }
    }
    return { image: await loadStill(file) }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('errors.')) return { error: err.message }
    return { error: 'errors.fileReadFailed' }
  }
}

function fromAnimation(file: File, animation: Animation): UploadedImage {
  const first = animation.frames[0]
  if (first.width < 8 || first.height < 8) throw new Error('errors.imageTooSmall')
  return {
    file,
    dataUrl: imageDataToDataUrl(first),
    naturalWidth: first.width,
    naturalHeight: first.height,
    animation,
  }
}

function loadStill(file: File): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string
      const img = new Image()
      img.onload = () => {
        if (img.naturalWidth < 8 || img.naturalHeight < 8) {
          reject(new Error('errors.imageTooSmall'))
          return
        }
        resolve({ file, dataUrl, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight })
      }
      img.onerror = () => reject(new Error('errors.fileReadFailed'))
      img.src = dataUrl
    }
    reader.onerror = () => reject(new Error('errors.fileReadFailed'))
    reader.readAsDataURL(file)
  })
}

/** Keeps at most `max` frames, spread evenly, and stretches the frame time to match. */
function limitFrames(animation: Animation): Animation {
  const { frames, fps } = animation
  const { width, height } = frames[0]
  const max = Math.max(
    1,
    Math.min(MAX_FRAMES, Math.floor(MAX_TOTAL_PIXELS / Math.max(1, width * height))),
  )
  if (frames.length <= max) return animation
  const step = frames.length / max
  const kept = Array.from({ length: max }, (_, i) => frames[Math.floor(i * step)])
  return { frames: kept, fps: Math.max(1, Math.round(fps / step)) }
}

/** Composites every GIF frame onto the logical screen, honoring disposal methods. */
export async function decodeGif(file: File): Promise<Animation | null> {
  const gif = parseGIF(await file.arrayBuffer())
  const parts = decompressFrames(gif, true)
  if (!parts.length) return null
  const width = gif.lsd.width
  const height = gif.lsd.height

  const screen = document.createElement('canvas')
  screen.width = width
  screen.height = height
  const ctx = screen.getContext('2d', { willReadFrequently: true })!
  const patch = document.createElement('canvas')
  const patchCtx = patch.getContext('2d')!

  const frames: ImageData[] = []
  let totalDelay = 0
  for (const part of parts) {
    const { left, top, width: w, height: h } = part.dims
    const restore = part.disposalType === 3 ? ctx.getImageData(0, 0, width, height) : null

    patch.width = w
    patch.height = h
    patchCtx.putImageData(new ImageData(new Uint8ClampedArray(part.patch), w, h), 0, 0)
    ctx.drawImage(patch, left, top)
    frames.push(ctx.getImageData(0, 0, width, height))
    totalDelay += part.delay || 100

    if (part.disposalType === 2) ctx.clearRect(left, top, w, h)
    else if (restore) ctx.putImageData(restore, 0, 0)
  }

  const fps = Math.min(50, Math.max(1, Math.round(1000 / (totalDelay / parts.length))))
  return limitFrames({ frames, fps })
}

function once(target: EventTarget, event: string) {
  return new Promise<void>((resolve, reject) => {
    const ok = () => {
      target.removeEventListener('error', fail)
      resolve()
    }
    const fail = () => {
      target.removeEventListener(event, ok)
      reject(new Error('errors.fileReadFailed'))
    }
    target.addEventListener(event, ok, { once: true })
    target.addEventListener('error', fail, { once: true })
  })
}

/** Samples the first seconds of a video at a pixel-animation frame rate. */
export async function decodeVideo(file: File): Promise<Animation> {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  try {
    await once(video, 'loadeddata')
    const duration = Math.min(VIDEO_MAX_SECONDS, video.duration || 0)
    if (!duration || !video.videoWidth) throw new Error('errors.fileReadFailed')
    const scale = Math.min(1, VIDEO_MAX_SIDE / Math.max(video.videoWidth, video.videoHeight))
    const width = Math.max(1, Math.round(video.videoWidth * scale))
    const height = Math.max(1, Math.round(video.videoHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!

    const count = Math.max(1, Math.floor(duration * VIDEO_FPS))
    const frames: ImageData[] = []
    for (let i = 0; i < count; i++) {
      video.currentTime = Math.min(duration - 0.001, i / VIDEO_FPS)
      await once(video, 'seeked')
      ctx.drawImage(video, 0, 0, width, height)
      frames.push(ctx.getImageData(0, 0, width, height))
    }
    return limitFrames({ frames, fps: VIDEO_FPS })
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Crops every frame with the same rectangle (integer pixel bounds, no smoothing). */
export function cropFrames(
  frames: ImageData[],
  area: { x: number; y: number; width: number; height: number },
): ImageData[] {
  const x = Math.round(area.x)
  const y = Math.round(area.y)
  const w = Math.max(1, Math.round(area.width))
  const h = Math.max(1, Math.round(area.height))
  return frames.map((frame) => {
    const out = new ImageData(w, h)
    for (let row = 0; row < h; row++) {
      const sy = y + row
      if (sy < 0 || sy >= frame.height) continue
      const x0 = Math.max(0, x)
      const x1 = Math.min(frame.width, x + w)
      if (x1 <= x0) continue
      out.data.set(
        frame.data.subarray((sy * frame.width + x0) * 4, (sy * frame.width + x1) * 4),
        (row * w + (x0 - x)) * 4,
      )
    }
    return out
  })
}
