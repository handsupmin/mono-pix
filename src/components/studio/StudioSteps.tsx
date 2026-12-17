import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Download, FileDown, Film, LayoutGrid } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { downloadDataUrl, imageDataToDataUrl } from '@/lib/canvas'
import { cn } from '@/lib/utils'
import {
  PRESET_PALETTES,
  analyze,
  buildPalette,
  cleanup,
  countTransparent,
  detectBackgroundCandidates,
  getPalette,
  hexToRgb,
  mapToPalette,
  outline,
  parseHexList,
  refineWithStats,
  refine,
  removeBackground,
  rgbToHex,
  scaleNearest,
  suggestTolerance,
  trimTransparent,
  type OutlineColorMode,
  type RGB,
} from '@/lib/pixel-ops'
import { encodeGif, toSpriteSheet, trimFrames } from '@/lib/animate'
import {
  selectCurrentFrames,
  selectLineGuide,
  useStudioStore,
  type FrameTransform,
  type StudioStep,
} from '@/stores/studio.store'
import { useUploadStore } from '@/stores/upload.store'
import { FieldLabel, RangeField, Segmented, Swatch, ToggleRow } from './StudioControls'

type StepBodyProps = { image: ImageData; active: boolean }

/** Mirror the step's live result into the preview while its card is open. */
function useLiveDraft(step: StudioStep, active: boolean, result: ImageData | null) {
  const setDraft = useStudioStore((s) => s.setDraft)
  useEffect(() => {
    if (active) setDraft(step, result)
  }, [active, result, step, setDraft])
}

function ApplyBar({
  step,
  result,
  stat,
  transform,
}: {
  step: StudioStep
  result: ImageData | null
  stat?: React.ReactNode
  /** The same edit for the other frames of an animation. */
  transform?: FrameTransform
}) {
  const { t } = useTranslation()
  const { commit, setActiveStep } = useStudioStore()
  return (
    <div className="flex flex-col gap-2 pt-1">
      {stat && <p className="text-[10px] font-mono text-muted-foreground">{stat}</p>}
      <div className="flex gap-1.5">
        <Button
          size="sm"
          className="flex-1 h-7 text-xs"
          disabled={!result}
          onClick={() => result && commit(step, result, transform)}
        >
          <Check className="w-3 h-3 mr-1" />
          {t('studio.apply')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 text-xs"
          onClick={() => setActiveStep(null)}
        >
          {t('studio.cancel')}
        </Button>
      </div>
    </div>
  )
}

// ─── 1. Background ───────────────────────────────────────────────────────────

export function BackgroundStep({ image, active }: StepBodyProps) {
  const { t } = useTranslation()
  const candidates = useMemo(() => detectBackgroundCandidates(image), [image])
  const [picked, setPicked] = useState<RGB | null>(null)
  const [toleranceOverride, setTolerance] = useState<number | null>(null)
  const [contiguous, setContiguous] = useState(true)
  const color = picked ?? candidates[0] ?? [255, 255, 255]
  const autoTolerance = useMemo(
    () => suggestTolerance(image, color),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- color is compared by value
    [image, color[0], color[1], color[2]],
  )
  const tolerance = toleranceOverride ?? autoTolerance
  const deferredTolerance = useDeferredValue(tolerance)

  const result = useMemo(
    () =>
      active ? removeBackground(image, { color, tolerance: deferredTolerance, contiguous }) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- color is compared by value
    [active, image, color[0], color[1], color[2], deferredTolerance, contiguous],
  )
  useLiveDraft('background', active, result)
  const transform = useCallback(
    (frame: ImageData) =>
      removeBackground(frame, { color, tolerance: deferredTolerance, contiguous }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- color is compared by value
    [color[0], color[1], color[2], deferredTolerance, contiguous],
  )

  const removed = result ? countTransparent(result) - countTransparent(image) : 0

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.background.color')}</FieldLabel>
        <div className="flex flex-wrap items-center gap-1.5">
          {candidates.map((c) => (
            <Swatch
              key={rgbToHex(c)}
              color={c}
              selected={rgbToHex(c) === rgbToHex(color)}
              onClick={() => {
                setPicked(c)
                setTolerance(null)
              }}
            />
          ))}
          <label
            className="relative w-6 h-6 rounded-md border border-dashed border-muted-foreground/40 flex items-center justify-center text-[10px] text-muted-foreground cursor-pointer hover:border-primary"
            title={t('studio.customColor')}
          >
            +
            <input
              type="color"
              value={rgbToHex(color)}
              onChange={(e) => {
                setPicked(hexToRgb(e.target.value))
                setTolerance(null)
              }}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>
        </div>
        {candidates.length === 0 && (
          <p className="text-[10px] text-muted-foreground">{t('studio.background.noCandidates')}</p>
        )}
      </div>
      <RangeField
        label={
          <>
            {t('studio.background.tolerance')}
            {toleranceOverride === null && (
              <span className="ml-1 normal-case tracking-normal text-amber-600 dark:text-amber-400">
                {t('studio.auto')}
              </span>
            )}
          </>
        }
        value={tolerance}
        min={0}
        max={100}
        onChange={setTolerance}
      />
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.background.scope')}</FieldLabel>
        <Segmented
          value={contiguous ? 'edges' : 'all'}
          options={[
            ['edges', t('studio.background.fromEdges')],
            ['all', t('studio.background.everywhere')],
          ]}
          onChange={(v) => setContiguous(v === 'edges')}
        />
      </div>
      <ApplyBar
        step="background"
        result={result}
        transform={transform}
        stat={t('studio.background.stat', { count: removed })}
      />
    </>
  )
}

// ─── 2. Clean lines ─────────────────────────────────────────────────────────

type ThicknessChoice = 'auto' | '1' | '2' | '3'
type CornerChoice = 'auto' | 'square' | 'diagonal'

export function LinesStep({ image, active }: StepBodyProps) {
  const { t } = useTranslation()
  const guide = useStudioStore(selectLineGuide)
  const [thickness, setThickness] = useState<ThicknessChoice>('auto')
  const [corners, setCorners] = useState<CornerChoice>('auto')
  const [closeGaps, setCloseGaps] = useState(true)
  const [pruneSpurs, setPruneSpurs] = useState(true)
  const [despeckle, setDespeckle] = useState(true)

  const refined = useMemo(() => {
    if (!active) return null
    return refineWithStats(
      image,
      {
        thickness: thickness === 'auto' ? 'auto' : Number(thickness),
        corners,
        closeGaps,
        pruneSpurs,
        despeckle,
      },
      guide,
    )
  }, [active, image, guide, thickness, corners, closeGaps, pruneSpurs, despeckle])
  const result = refined?.image ?? null
  useLiveDraft('lines', active, result)
  const stats = refined?.stats

  // Other frames get the thickness and corner style frame 0 settled on.
  const transform = useCallback(
    (frame: ImageData, index: number) =>
      refine(
        frame,
        {
          thickness: stats?.thickness ?? (thickness === 'auto' ? 'auto' : Number(thickness)),
          corners: stats?.corners ?? corners,
          inkThreshold: stats?.inkThreshold ?? undefined,
          closeGaps,
          pruneSpurs,
          despeckle,
        },
        guide,
        index,
      ),
    [stats, guide, thickness, corners, closeGaps, pruneSpurs, despeckle],
  )

  const before = useMemo(() => (active ? analyze(image) : null), [active, image])
  const after = useMemo(() => (result ? analyze(result) : null), [result])

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.lines.thickness')}</FieldLabel>
        <Segmented
          value={thickness}
          options={[
            ['auto', t('studio.lines.auto')],
            ['1', '1px'],
            ['2', '2px'],
            ['3', '3px'],
          ]}
          onChange={setThickness}
        />
        <p className="text-[10px] text-muted-foreground leading-snug">
          {stats?.thickness
            ? t('studio.lines.thicknessFound', { count: stats.thickness })
            : t('studio.lines.thicknessHint')}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.lines.corners')}</FieldLabel>
        <Segmented
          value={corners}
          options={[
            ['auto', t('studio.lines.auto')],
            ['square', t('studio.lines.cornersSquare')],
            ['diagonal', t('studio.lines.cornersDiagonal')],
          ]}
          onChange={setCorners}
        />
        <p className="text-[10px] text-muted-foreground leading-snug">
          {t('studio.lines.cornersHint')}
        </p>
      </div>
      <ToggleRow
        label={t('studio.lines.closeGaps')}
        hint={t('studio.lines.closeGapsHint')}
        checked={closeGaps}
        onChange={setCloseGaps}
      />
      <ToggleRow
        label={t('studio.lines.pruneSpurs')}
        hint={t('studio.lines.pruneSpursHint')}
        checked={pruneSpurs}
        onChange={setPruneSpurs}
      />
      <ToggleRow
        label={t('studio.lines.despeckle')}
        hint={t('studio.lines.despeckleHint')}
        checked={despeckle}
        onChange={setDespeckle}
      />
      {stats && stats.thickness === null && (
        <p className="text-[10px] text-muted-foreground leading-snug">
          {t('studio.lines.noLineArt')}
        </p>
      )}
      <ApplyBar
        step="lines"
        result={result}
        transform={transform}
        stat={
          before && after && stats
            ? t('studio.lines.stat', {
                from: Math.round(before.score),
                to: Math.round(after.score),
                count:
                  stats.cellsCorrected +
                  stats.gapsClosed +
                  stats.halosTrimmed +
                  stats.pixelsThinned +
                  stats.spursRemoved +
                  stats.cornersAdded +
                  stats.cornersRemoved +
                  stats.holesFilled +
                  stats.specksRemoved,
              })
            : undefined
        }
      />
    </>
  )
}

// ─── 3. Cleanup ──────────────────────────────────────────────────────────────

export function CleanupStep({ image, active }: StepBodyProps) {
  const { t } = useTranslation()
  const [bridgeGaps, setBridgeGaps] = useState(true)
  const [fillHoles, setFillHoles] = useState(true)
  const [maxHole, setMaxHole] = useState(4)
  const [removeIslands, setRemoveIslands] = useState(true)
  const [maxIsland, setMaxIsland] = useState(2)

  const result = useMemo(
    () =>
      active
        ? cleanup(image, {
            bridgeGaps,
            maxHole: fillHoles ? maxHole : 0,
            maxIsland: removeIslands ? maxIsland : 0,
          })
        : null,
    [active, image, bridgeGaps, fillHoles, maxHole, removeIslands, maxIsland],
  )
  useLiveDraft('cleanup', active, result)
  const transform = useCallback(
    (frame: ImageData) =>
      cleanup(frame, {
        bridgeGaps,
        maxHole: fillHoles ? maxHole : 0,
        maxIsland: removeIslands ? maxIsland : 0,
      }),
    [bridgeGaps, fillHoles, maxHole, removeIslands, maxIsland],
  )

  const changed = useMemo(() => {
    if (!result) return 0
    let count = 0
    for (let i = 0; i < result.data.length; i += 4) {
      if (
        result.data[i] !== image.data[i] ||
        result.data[i + 1] !== image.data[i + 1] ||
        result.data[i + 2] !== image.data[i + 2] ||
        result.data[i + 3] !== image.data[i + 3]
      ) {
        count++
      }
    }
    return count
  }, [result, image])

  return (
    <>
      <ToggleRow
        label={t('studio.cleanup.bridge')}
        hint={t('studio.cleanup.bridgeHint')}
        checked={bridgeGaps}
        onChange={setBridgeGaps}
      />
      <ToggleRow
        label={t('studio.cleanup.holes')}
        hint={t('studio.cleanup.holesHint')}
        checked={fillHoles}
        onChange={setFillHoles}
      >
        <RangeField
          label={t('studio.cleanup.maxSize')}
          value={maxHole}
          min={1}
          max={32}
          suffix="px"
          onChange={setMaxHole}
        />
      </ToggleRow>
      <ToggleRow
        label={t('studio.cleanup.islands')}
        hint={t('studio.cleanup.islandsHint')}
        checked={removeIslands}
        onChange={setRemoveIslands}
      >
        <RangeField
          label={t('studio.cleanup.maxSize')}
          value={maxIsland}
          min={1}
          max={16}
          suffix="px"
          onChange={setMaxIsland}
        />
      </ToggleRow>
      <ApplyBar
        step="cleanup"
        result={result}
        transform={transform}
        stat={t('studio.cleanup.stat', { count: changed })}
      />
    </>
  )
}

// ─── 3. Outline ──────────────────────────────────────────────────────────────

export function OutlineStep({ image, active }: StepBodyProps) {
  const { t } = useTranslation()
  const [placement, setPlacement] = useState<'outer' | 'inner'>('outer')
  const [corners, setCorners] = useState(false)
  const [colorMode, setColorMode] = useState<OutlineColorMode>('darkest')
  const [customHex, setCustomHex] = useState('#1a1c2c')
  const [clean, setClean] = useState(true)
  // Start from the thickness the art already has, so the default changes nothing drawn well.
  const drawn = useMemo(() => analyze(image).lineThickness, [image])
  const [chosen, setChosen] = useState<'1' | '2' | '3' | null>(null)
  const thickness = chosen ?? (String(Math.min(3, drawn ?? 1)) as '1' | '2' | '3')

  const transform = useCallback(
    (frame: ImageData) =>
      outline(frame, {
        placement,
        corners,
        colorMode,
        customColor: hexToRgb(customHex) ?? [0, 0, 0],
        thickness: Number(thickness),
        clean,
      }),
    [placement, corners, colorMode, customHex, thickness, clean],
  )
  const result = useMemo(() => (active ? transform(image) : null), [active, image, transform])
  useLiveDraft('outline', active, result)

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.outline.placement')}</FieldLabel>
        <Segmented
          value={placement}
          options={[
            ['outer', t('studio.outline.outer')],
            ['inner', t('studio.outline.inner')],
          ]}
          onChange={setPlacement}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.outline.thickness')}</FieldLabel>
        <Segmented
          value={thickness}
          options={[
            ['1', '1px'],
            ['2', '2px'],
            ['3', '3px'],
          ]}
          onChange={setChosen}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.outline.shape')}</FieldLabel>
        <Segmented
          value={corners ? 'square' : 'rounded'}
          options={[
            ['rounded', t('studio.outline.rounded')],
            ['square', t('studio.outline.square')],
          ]}
          onChange={(v) => setCorners(v === 'square')}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('studio.outline.color')}</FieldLabel>
        <div className="grid grid-cols-2 gap-1">
          {(['darkest', 'black', 'selective', 'custom'] as OutlineColorMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setColorMode(mode)}
              className={cn(
                'text-[11px] px-2 py-1 rounded-md font-medium transition-colors flex items-center gap-1.5 justify-center',
                colorMode === mode
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted hover:bg-muted/70 text-foreground',
              )}
            >
              {mode === 'custom' && (
                <span
                  className="w-2.5 h-2.5 rounded-sm border border-black/20"
                  style={{ backgroundColor: customHex }}
                />
              )}
              {t(`studio.outline.color_${mode}`)}
            </button>
          ))}
        </div>
        {colorMode === 'custom' && (
          <input
            type="color"
            value={customHex}
            onChange={(e) => setCustomHex(e.target.value)}
            className="w-full h-7 rounded-md cursor-pointer bg-transparent"
          />
        )}
        {colorMode === 'selective' && (
          <p className="text-[10px] text-muted-foreground leading-snug">
            {t('studio.outline.selectiveHint')}
          </p>
        )}
      </div>
      <ToggleRow
        label={t('studio.outline.clean')}
        hint={t('studio.outline.cleanHint')}
        checked={clean}
        onChange={setClean}
      />
      <ApplyBar step="outline" result={result} transform={transform} />
    </>
  )
}

// ─── 4. Palette ──────────────────────────────────────────────────────────────

type PaletteMode = 'auto' | 'preset' | 'custom'

export function PaletteStep({ image, active }: StepBodyProps) {
  const { t } = useTranslation()
  const colorCount = useMemo(() => getPalette(image).length, [image])
  const maxColors = Math.max(2, Math.min(64, colorCount))
  const [mode, setMode] = useState<PaletteMode>('auto')
  const [colors, setColors] = useState(16)
  const [presetId, setPresetId] = useState(PRESET_PALETTES[0].id)
  const [customText, setCustomText] = useState('')
  const k = Math.min(colors, maxColors)
  const deferredK = useDeferredValue(k)

  const customPalette = useMemo(() => parseHexList(customText), [customText])
  const frames = useStudioStore(selectCurrentFrames)

  // One palette for the whole animation, so colors never swap between frames.
  const palette = useMemo(() => {
    if (!active) return null
    if (mode === 'auto') return buildPalette(frames ? toSpriteSheet(frames) : image, deferredK)
    if (mode === 'preset') {
      return PRESET_PALETTES.find((p) => p.id === presetId)!.colors.map((c) => hexToRgb(c)!)
    }
    return customPalette.length ? customPalette : null
  }, [active, image, frames, mode, deferredK, presetId, customPalette])
  const transform = useCallback(
    (frame: ImageData) => (palette ? mapToPalette(frame, palette) : frame),
    [palette],
  )
  const result = useMemo(() => (palette ? transform(image) : null), [palette, image, transform])
  useLiveDraft('palette', active, result)

  const resultCount = useMemo(() => (result ? getPalette(result).length : null), [result])

  return (
    <>
      <Segmented
        value={mode}
        options={[
          ['auto', t('studio.palette.auto')],
          ['preset', t('studio.palette.preset')],
          ['custom', t('studio.palette.custom')],
        ]}
        onChange={setMode}
      />
      {mode === 'auto' && (
        <RangeField
          label={t('studio.palette.colors')}
          value={k}
          min={2}
          max={maxColors}
          onChange={setColors}
        />
      )}
      {mode === 'preset' && (
        <div className="flex flex-col gap-1">
          {PRESET_PALETTES.map((preset) => (
            <button
              key={preset.id}
              onClick={() => setPresetId(preset.id)}
              className={cn(
                'flex flex-col gap-1 px-2 py-1.5 rounded-md text-left transition-colors border',
                presetId === preset.id
                  ? 'border-primary bg-primary/5'
                  : 'border-transparent bg-muted hover:bg-muted/70',
              )}
            >
              <span className="flex justify-between text-[11px] font-medium">
                {preset.name}
                <span className="font-mono text-muted-foreground">{preset.colors.length}</span>
              </span>
              <span className="flex flex-wrap gap-px">
                {preset.colors.map((c) => (
                  <Swatch key={c} color={hexToRgb(c)!} size="sm" />
                ))}
              </span>
            </button>
          ))}
        </div>
      )}
      {mode === 'custom' && (
        <div className="flex flex-col gap-1">
          <textarea
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
            placeholder="#1a1c2c #5d275d #b13e53 …"
            rows={3}
            className="w-full rounded-md border border-border bg-background px-2 py-1.5 font-mono text-[11px] outline-none focus:border-primary resize-none"
          />
          <p className="text-[10px] text-muted-foreground">
            {t('studio.palette.customHint', { count: customPalette.length })}
          </p>
        </div>
      )}
      <ApplyBar
        step="palette"
        result={result}
        transform={transform}
        stat={
          resultCount !== null
            ? t('studio.palette.stat', { from: colorCount, to: resultCount })
            : undefined
        }
      />
    </>
  )
}

// ─── 5. Export ───────────────────────────────────────────────────────────────

const SCALES = [1, 2, 4, 8, 16] as const

export function ExportStep({ image }: StepBodyProps) {
  const { t } = useTranslation()
  const fileName = useUploadStore((s) => s.image?.file.name ?? 'sprite')
  const [scale, setScale] = useState<(typeof SCALES)[number]>(4)
  const [trim, setTrim] = useState(true)

  const base = fileName.replace(/\.[^.]+$/, '')
  const trimmed = useMemo(() => (trim ? trimTransparent(image) : image), [image, trim])
  const frames = useStudioStore(selectCurrentFrames)
  const fps = useStudioStore((s) => s.baseAnimation?.fps ?? 12)
  const exportFrames = useMemo(
    () => (frames ? (trim ? trimFrames(frames) : frames) : null),
    [frames, trim],
  )

  const handleDownloadGif = () => {
    if (!exportFrames) return
    const bytes = encodeGif(
      exportFrames.map((f) => scaleNearest(f, scale)),
      fps,
    )
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/gif' }))
    downloadDataUrl(url, `${base}_pixel_${exportFrames[0].width}x${exportFrames[0].height}.gif`)
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const handleDownloadSheet = () => {
    if (!exportFrames) return
    const sheet = scaleNearest(toSpriteSheet(exportFrames), scale)
    downloadDataUrl(
      imageDataToDataUrl(sheet),
      `${base}_sheet_${exportFrames.length}f_${exportFrames[0].width}x${exportFrames[0].height}.png`,
    )
  }

  const handleDownloadPng = () => {
    const out = scaleNearest(trimmed, scale)
    downloadDataUrl(
      imageDataToDataUrl(out),
      `${base}_sprite_${trimmed.width}x${trimmed.height}${scale > 1 ? `@${scale}x` : ''}.png`,
    )
  }

  const handleDownloadPalette = () => {
    const hex = getPalette(image)
      .map((entry) => rgbToHex(entry.color).slice(1))
      .join('\n')
    downloadDataUrl(`data:text/plain;charset=utf-8,${encodeURIComponent(hex)}`, `${base}.hex`)
  }

  return (
    <>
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
        hint={t('studio.export.trimHint')}
        checked={trim}
        onChange={setTrim}
      />
      <p className="text-[10px] font-mono text-muted-foreground">
        {t('studio.export.size', {
          w: trimmed.width * scale,
          h: trimmed.height * scale,
        })}
      </p>
      <div className="flex flex-col gap-1.5">
        {exportFrames && (
          <>
            <Button size="sm" className="h-7 text-xs" onClick={handleDownloadGif}>
              <Film className="w-3 h-3 mr-1.5" />
              {t('studio.export.gif', { count: exportFrames.length })}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={handleDownloadSheet}
            >
              <LayoutGrid className="w-3 h-3 mr-1.5" />
              {t('studio.export.sheet')}
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant={exportFrames ? 'outline' : 'default'}
          className="h-7 text-xs"
          onClick={handleDownloadPng}
        >
          <Download className="w-3 h-3 mr-1.5" />
          {t('studio.export.png')}
        </Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={handleDownloadPalette}>
          <FileDown className="w-3 h-3 mr-1.5" />
          {t('studio.export.palette')}
        </Button>
      </div>
    </>
  )
}
