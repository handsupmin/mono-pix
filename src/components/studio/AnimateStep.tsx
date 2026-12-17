import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Clapperboard, Film } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ANIMATION_KINDS,
  DEFAULT_FPS,
  buildAnimation,
  encodeGif,
  toSpriteSheet,
  trimFrames,
  type AnimationKind,
} from '@/lib/animate'
import { downloadDataUrl, imageDataToDataUrl } from '@/lib/canvas'
import { scaleNearest } from '@/lib/pixel-ops'
import { cn } from '@/lib/utils'
import { useStudioStore } from '@/stores/studio.store'
import { useUploadStore } from '@/stores/upload.store'
import { FieldLabel, RangeField, Segmented, ToggleRow } from './StudioControls'

const SCALES = [1, 2, 4, 8] as const

export function AnimateStep({ image, active }: { image: ImageData; active: boolean }) {
  const { t } = useTranslation()
  const { setAnimation, markAnimationExported } = useStudioStore()
  const fileName = useUploadStore((s) => s.image?.file.name ?? 'sprite')
  const [kind, setKind] = useState<AnimationKind>('breathe')
  const [strength, setStrength] = useState(2)
  const [fpsOverride, setFps] = useState<number | null>(null)
  const [scale, setScale] = useState<(typeof SCALES)[number]>(4)
  const [trim, setTrim] = useState(true)
  const fps = fpsOverride ?? DEFAULT_FPS[kind]
  const deferredStrength = useDeferredValue(strength)

  const animation = useMemo(() => {
    if (!active) return null
    const built = buildAnimation(image, { kind, strength: deferredStrength })
    return built && { ...built, fps }
  }, [active, image, kind, deferredStrength, fps])

  useEffect(() => {
    if (active) setAnimation(animation)
  }, [active, animation, setAnimation])

  const frameUrls = useMemo(
    () => (animation ? animation.frames.map(imageDataToDataUrl) : []),
    [animation],
  )

  const exportFrames = () => {
    if (!animation) return null
    const frames = trim ? trimFrames(animation.frames) : animation.frames
    return frames.map((frame) => scaleNearest(frame, scale))
  }

  const base = fileName.replace(/\.[^.]+$/, '')

  const handleGif = () => {
    const frames = exportFrames()
    if (!frames || !animation) return
    const bytes = encodeGif(frames, animation.fps)
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/gif' }))
    downloadDataUrl(url, `${base}_${kind}_${frames.length}f.gif`)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    markAnimationExported()
  }

  const handleSheet = () => {
    const frames = exportFrames()
    if (!frames) return
    const { width, height } = frames[0]
    downloadDataUrl(
      imageDataToDataUrl(toSpriteSheet(frames)),
      `${base}_${kind}_sheet_${frames.length}x${width}x${height}.png`,
    )
    markAnimationExported()
  }

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.animate.motion')}</FieldLabel>
        <div className="grid grid-cols-2 gap-1">
          {ANIMATION_KINDS.map((k) => (
            <button
              key={k}
              onClick={() => {
                setKind(k)
                setFps(null)
              }}
              className={cn(
                'flex flex-col items-start px-2 py-1.5 rounded-md text-left transition-colors',
                kind === k
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted hover:bg-muted/70 text-foreground',
              )}
            >
              <span className="text-[11px] font-semibold">{t(`studio.animate.kind_${k}`)}</span>
              <span
                className={cn(
                  'text-[9px] leading-tight',
                  kind === k ? 'text-primary-foreground/70' : 'text-muted-foreground',
                )}
              >
                {t(`studio.animate.kindHint_${k}`)}
              </span>
            </button>
          ))}
        </div>
      </div>

      <RangeField
        label={t('studio.animate.strength')}
        value={strength}
        min={1}
        max={4}
        onChange={setStrength}
      />
      <RangeField
        label={
          <>
            {t('studio.animate.speed')}
            {fpsOverride === null && (
              <span className="ml-1 normal-case tracking-normal text-amber-600 dark:text-amber-400">
                {t('studio.auto')}
              </span>
            )}
          </>
        }
        value={fps}
        min={1}
        max={24}
        suffix="fps"
        onChange={setFps}
      />

      {frameUrls.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <FieldLabel>{t('studio.animate.frames', { count: frameUrls.length })}</FieldLabel>
          <div className="flex gap-1 overflow-x-auto pb-1">
            {frameUrls.map((url, i) => (
              <img
                key={i}
                src={url}
                alt={`frame ${i + 1}`}
                className="w-8 h-8 shrink-0 object-contain rounded-sm border border-border bg-[repeating-conic-gradient(var(--checkerboard)_0%_25%,transparent_0%_50%)_0_0/6px_6px]"
                style={{ imageRendering: 'pixelated' }}
              />
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.export.scale')}</FieldLabel>
        <Segmented
          value={String(scale)}
          options={SCALES.map((s) => [String(s), `${s}×`] as [string, string])}
          onChange={(v) => setScale(Number(v) as (typeof SCALES)[number])}
        />
      </div>
      <ToggleRow
        label={t('studio.export.trim')}
        hint={t('studio.animate.trimHint')}
        checked={trim}
        onChange={setTrim}
      />
      <div className="flex flex-col gap-1.5">
        <Button size="sm" className="h-7 text-xs" disabled={!animation} onClick={handleGif}>
          <Film className="w-3 h-3 mr-1.5" />
          {t('studio.animate.gif')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          disabled={!animation}
          onClick={handleSheet}
        >
          <Clapperboard className="w-3 h-3 mr-1.5" />
          {t('studio.animate.sheet')}
        </Button>
      </div>
    </>
  )
}
