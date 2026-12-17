import { useEffect, useRef, useState } from 'react'

/** Loops the animation at its real fps, scaled by the largest integer that fits (stays crisp). */
export function AnimationPlayer({
  animation,
  label,
}: {
  animation: { frames: ImageData[]; fps: number }
  label: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [frameIndex, setFrameIndex] = useState(0)
  const { frames, fps } = animation

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container || !frames.length) return

    const { width, height } = frames[0]
    const sources = frames.map((frame) => {
      const c = document.createElement('canvas')
      c.width = width
      c.height = height
      c.getContext('2d')!.putImageData(frame, 0, 0)
      return c
    })

    let raf = 0
    let start = 0
    const draw = (now: number) => {
      if (!start) start = now
      const index = Math.floor(((now - start) / 1000) * fps) % sources.length
      const rect = container.getBoundingClientRect()
      // Integer upscale keeps pixel art crisp; large sources (video frames) shrink to fit.
      const fit = Math.min(rect.width / width, rect.height / height)
      const scale = fit >= 1 ? Math.floor(fit) : fit
      const w = Math.max(1, Math.round(width * scale))
      const h = Math.max(1, Math.round(height * scale))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingEnabled = scale < 1
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(sources[index], 0, 0, canvas.width, canvas.height)
      setFrameIndex((prev) => (prev === index ? prev : index))
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [frames, fps])

  return (
    <div className="relative w-full h-full rounded-xl overflow-hidden bg-[repeating-conic-gradient(var(--checkerboard)_0%_25%,transparent_0%_50%)_0_0/16px_16px]">
      <div ref={containerRef} className="absolute inset-4 flex items-center justify-center">
        <canvas ref={canvasRef} aria-label={label} />
      </div>
      <span className="absolute top-3 left-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-black bg-amber-400 px-2 py-1 rounded pointer-events-none">
        <span className="w-1.5 h-1.5 rounded-full bg-black/70 animate-pulse" />
        {label}
      </span>
      <span className="absolute top-3 right-3 text-[10px] font-mono text-muted-foreground bg-background/80 px-2 py-1 rounded pointer-events-none tabular-nums">
        {frameIndex + 1}/{frames.length} · {fps}fps
      </span>
    </div>
  )
}
