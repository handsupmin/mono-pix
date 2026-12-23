import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Grid3x3, RotateCcw, ChevronDown, Check, Github, Sun, Moon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
  useSettingsStore,
  RESOLUTIONS,
  COLOR_VARIETIES,
  DEFAULT_RESOLUTION,
  type Resolution,
  type ColorVariety,
  type OutputMode,
  type PixelateMode,
  type ViewMode,
  type Language,
} from '@/stores/settings.store'
import { useConversionStore } from '@/stores/conversion.store'
import { useUploadStore } from '@/stores/upload.store'
import { useCropStore } from '@/stores/crop.store'
import { useValidResolutions } from '@/hooks/useValidResolutions'
import { ConvertButton } from '@/components/shared/ConvertButton'
import { cn } from '@/lib/utils'
import { fitResolutionToAspect } from 'fast-pixelizer'
import i18n from '@/lib/i18n'
import { encodeGif } from '@/lib/animate'
import { scaleNearest } from '@/lib/pixel-ops'

function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  a.click()
}

function buildFilename(originalName: string, resolution: number, outputMode: OutputMode) {
  const base = originalName.replace(/\.[^.]+$/, '')
  const mode = outputMode === 'original-size' ? 'original-size' : 'resized'
  return `${base}_${resolution}_${mode}.png`
}

const LANGUAGE_OPTIONS: { value: Language; label: string; native: string }[] = [
  { value: 'en', label: 'English', native: 'English' },
  { value: 'ko', label: 'Korean', native: '한국어' },
  { value: 'ja', label: 'Japanese', native: '日本語' },
  { value: 'zh', label: 'Chinese (Simplified)', native: '简体中文' },
  { value: 'zh-TW', label: 'Chinese (Traditional)', native: '繁體中文' },
  { value: 'es', label: 'Spanish', native: 'Español' },
]

function parseAspectValue(value: string) {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function LanguageSelector() {
  const { t } = useTranslation()
  const { language, setLanguage } = useSettingsStore()
  const [open, setOpen] = useState(false)

  const current = LANGUAGE_OPTIONS.find((o) => o.value === language)

  const handleSelect = (lang: Language) => {
    setLanguage(lang)
    void i18n.changeLanguage(lang)
    setOpen(false)
  }

  return (
    <div className="px-4 py-2.5 flex items-center justify-between">
      <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
        {t('controls.language')}
      </span>
      <div className="relative">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded bg-muted hover:bg-muted/70 transition-colors min-w-[72px] justify-between"
        >
          <span>{current?.native}</span>
          <ChevronDown className={cn('w-3 h-3 transition-transform', open && 'rotate-180')} />
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
            <div className="absolute right-0 top-full mt-1 z-20 bg-popover border border-border rounded-md shadow-md py-1 min-w-[96px]">
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => handleSelect(opt.value)}
                  className="w-full flex items-center justify-between px-3 py-1.5 text-xs hover:bg-muted transition-colors"
                >
                  <span>{opt.native}</span>
                  {language === opt.value && <Check className="w-3 h-3 text-primary" />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function AspectRatioControl() {
  const { t } = useTranslation()
  const { aspectRatio, setAspectRatio } = useCropStore()
  const resetConversion = useConversionStore((s) => s.reset)

  const handleChange = (side: 'width' | 'height', value: string) => {
    const nextValue = parseAspectValue(value.replace(/\D/g, ''))
    if (!nextValue) return
    const width = side === 'width' ? nextValue : aspectRatio.width
    const height = side === 'height' ? nextValue : aspectRatio.height
    if (width === aspectRatio.width && height === aspectRatio.height) return

    setAspectRatio(width, height)
    resetConversion()
  }

  return (
    <div className="px-4 py-3 flex flex-col gap-2">
      <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
        {t('controls.cropRatio')}
      </label>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={aspectRatio.width}
          onChange={(e) => handleChange('width', e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={t('controls.cropRatioWidth')}
          className="h-8 min-w-0 rounded-md border border-border bg-background px-2 text-center font-mono text-xs font-medium outline-none transition-colors focus:border-primary"
        />
        <span className="text-xs font-mono text-muted-foreground">x</span>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={aspectRatio.height}
          onChange={(e) => handleChange('height', e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={t('controls.cropRatioHeight')}
          className="h-8 min-w-0 rounded-md border border-border bg-background px-2 text-center font-mono text-xs font-medium outline-none transition-colors focus:border-primary"
        />
      </div>
    </div>
  )
}

export function ControlPanel() {
  const { t } = useTranslation()
  const {
    resolution,
    outputMode,
    pixelateMode,
    viewMode,
    gridOverlay,
    gridColor,
    colorVariety,
    darkMode,
    setResolution,
    setOutputMode,
    setPixelateMode,
    setViewMode,
    setGridOverlay,
    setGridColor,
    setColorVariety,
    setDarkMode,
    resetSettings,
  } = useSettingsStore()
  const colorInputRef = useRef<HTMLInputElement>(null)
  const {
    status,
    originalResultDataUrl,
    resizedResultDataUrl,
    detectedResolution,
    colCuts,
    rowCuts,
  } = useConversionStore()
  const resetConversion = useConversionStore((state) => state.reset)
  const resultAnimation = useConversionStore((state) => state.animation)
  const { image } = useUploadStore()
  const { croppedAreaPixels } = useCropStore()
  const validResolutions = useValidResolutions()
  const resultDataUrl = outputMode === 'resized' ? resizedResultDataUrl : originalResultDataUrl

  // Auto-select largest valid resolution when crop changes invalidate current selection
  useEffect(() => {
    if (validResolutions.size > 0 && !validResolutions.has(resolution)) {
      const largest = [...validResolutions].at(-1)!
      setResolution(largest)
    }
  }, [validResolutions, resolution, setResolution])

  // Reset verify viewMode when leaving snap mode
  useEffect(() => {
    if (viewMode === 'verify' && (pixelateMode !== 'snap' || !colCuts || !rowCuts)) {
      setViewMode('after')
    }
  }, [pixelateMode, colCuts, rowCuts, viewMode, setViewMode])

  const isDone = status === 'done'
  const canDownload = isDone && !!resultDataUrl
  const detectedGridLabel =
    colCuts && rowCuts
      ? `~${colCuts.length - 1} × ${rowCuts.length - 1}`
      : detectedResolution
        ? `~${detectedResolution} × ${detectedResolution}`
        : null
  const pixelGridSize =
    croppedAreaPixels && pixelateMode !== 'snap'
      ? fitResolutionToAspect(croppedAreaPixels, resolution)
      : null

  const handleDownload = () => {
    if (!resultDataUrl || !image) return
    if (resultAnimation) {
      // Original size: scale the pixel grid back up to roughly the cropped source size.
      const first = resultAnimation.frames[0]
      const scale =
        outputMode === 'original-size' && croppedAreaPixels
          ? Math.max(1, Math.round(croppedAreaPixels.width / first.width))
          : 1
      const bytes = encodeGif(
        resultAnimation.frames.map((f) => scaleNearest(f, scale)),
        resultAnimation.fps,
      )
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/gif' }))
      downloadDataUrl(
        url,
        buildFilename(image.file.name, resolution, outputMode).replace(/\.png$/, '.gif'),
      )
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      return
    }
    downloadDataUrl(resultDataUrl, buildFilename(image.file.name, resolution, outputMode))
  }

  const handleResetSettings = () => {
    resetSettings()
    resetConversion()
  }

  const handlePixelateModeChange = (mode: PixelateMode) => {
    if (mode === pixelateMode) return
    setPixelateMode(mode)
    // A face needs more pixels than the default grid has.
    if (mode === 'artist' && resolution === DEFAULT_RESOLUTION && validResolutions.has(128)) {
      setResolution(128)
    }
    resetConversion()
  }

  const handleResolutionChange = (nextResolution: Resolution) => {
    if (nextResolution === resolution) return
    setResolution(nextResolution)
    resetConversion()
  }

  const handleColorVarietyChange = (nextColorVariety: ColorVariety) => {
    if (nextColorVariety === colorVariety) return
    setColorVariety(nextColorVariety)
    resetConversion()
  }

  const handleOutputModeChange = (mode: OutputMode) => {
    if (mode === outputMode) return
    setOutputMode(mode)
  }

  const outputSize = croppedAreaPixels
    ? outputMode === 'original-size'
      ? `${croppedAreaPixels.width} × ${croppedAreaPixels.height}`
      : pixelateMode === 'snap'
        ? isDone && detectedGridLabel
          ? detectedGridLabel
          : t('controls.autoDetected')
        : pixelGridSize
          ? `${pixelGridSize.cols} × ${pixelGridSize.rows}`
          : `${resolution}`
    : '—'

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {/* 0. GitHub */}
      <div className="px-4 py-2.5 flex items-center justify-between">
        <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
          GitHub
        </span>
        <a
          href="https://github.com/handsupmin/mono-pix"
          target="_blank"
          rel="noopener noreferrer"
          className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
          title="GitHub"
        >
          <Github className="w-3.5 h-3.5" />
        </a>
      </div>
      <Separator />

      {/* 1. Language */}
      <LanguageSelector />
      <Separator />

      {/* 1b. Dark Mode */}
      <div className="px-4 py-2.5 flex items-center justify-between">
        <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
          {t('controls.darkMode')}
        </span>
        <button
          onClick={() => setDarkMode(!darkMode)}
          className={cn(
            'p-1.5 rounded transition-colors',
            darkMode
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground hover:bg-muted/70 hover:text-foreground',
          )}
          aria-label={t('controls.darkMode')}
        >
          {darkMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        </button>
      </div>
      <Separator />

      {/* 2. Reset Settings */}
      <div className="px-4 py-2.5 flex items-center justify-between">
        <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
          {t('controls.reset')}
        </span>
        <button
          onClick={handleResetSettings}
          className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
          title={t('controls.reset')}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
      <Separator />

      {/* 3. Convert Type */}
      <div className="px-4 py-2.5 flex flex-col gap-2">
        <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
          {t('controls.convertType')}
        </label>
        <div className="grid grid-cols-2 gap-1">
          {(
            [
              ['snap', t('controls.convertType3')],
              ['artist', t('controls.convertType4')],
              ['frequent', t('controls.convertType1')],
              ['average', t('controls.convertType2')],
            ] as [PixelateMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              onClick={() => handlePixelateModeChange(mode)}
              className={cn(
                'text-xs px-2 py-1.5 rounded-md font-medium transition-colors',
                pixelateMode === mode
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted hover:bg-muted/70 text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <Separator />

      {/* 3b. Crop Ratio */}
      <AspectRatioControl />
      <Separator />

      {/* 4. Resolution (hidden in Snap mode) */}
      {pixelateMode !== 'snap' && (
        <>
          <div className="px-4 py-3 flex flex-col gap-2">
            <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
              {t('controls.resolution')}
            </label>
            <div className="grid grid-cols-3 gap-1">
              {RESOLUTIONS.map((r) => {
                const isValid = validResolutions.has(r)
                return (
                  <button
                    key={r}
                    disabled={!isValid}
                    onClick={() => handleResolutionChange(r as Resolution)}
                    className={cn(
                      'text-xs py-1.5 rounded-md font-mono font-medium transition-colors',
                      resolution === r
                        ? 'bg-primary text-primary-foreground'
                        : isValid
                          ? 'bg-muted hover:bg-muted/70 text-foreground'
                          : 'bg-muted/30 text-muted-foreground/40 cursor-not-allowed',
                    )}
                  >
                    {r}
                  </button>
                )
              })}
            </div>
          </div>
          <Separator />
        </>
      )}

      {/* 4b. Color Variety (modes that draw with one small palette) */}
      {(pixelateMode === 'snap' || pixelateMode === 'artist') && (
        <>
          <div className="px-4 py-3 flex flex-col gap-2">
            <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
              {t('controls.colorVariety')}
            </label>
            <div className="grid grid-cols-4 gap-1">
              {COLOR_VARIETIES.map((v) => (
                <button
                  key={v}
                  onClick={() => handleColorVarietyChange(v as ColorVariety)}
                  className={cn(
                    'text-xs py-1.5 rounded-md font-mono font-medium transition-colors',
                    colorVariety === v
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted hover:bg-muted/70 text-foreground',
                  )}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <Separator />
        </>
      )}

      {/* 5. Grid Overlay (Snap: only after conversion) */}
      {(pixelateMode !== 'snap' || (pixelateMode === 'snap' && isDone && detectedGridLabel)) && (
        <>
          <div className="px-4 py-2.5 flex items-center justify-between">
            <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
              {t('controls.gridOverlay')}
            </label>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => colorInputRef.current?.click()}
                className="w-5 h-5 rounded border border-border transition-opacity hover:opacity-80"
                style={{ backgroundColor: gridColor }}
                title="Grid color"
                aria-label="Grid color"
              />
              <input
                ref={colorInputRef}
                type="color"
                value={gridColor}
                onChange={(e) => setGridColor(e.target.value)}
                className="sr-only"
                aria-hidden
              />
              <button
                onClick={() => setGridOverlay(!gridOverlay)}
                aria-label={t('controls.gridOverlay')}
                className={cn(
                  'p-1.5 rounded transition-colors',
                  gridOverlay
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                )}
              >
                <Grid3x3 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <Separator />
        </>
      )}

      {/* 5. Output Mode */}
      <div className="px-4 py-3 flex flex-col gap-2">
        <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
          {t('controls.outputMode')}
        </label>
        <div className="flex flex-col gap-1">
          {(['original-size', 'resized'] as OutputMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => handleOutputModeChange(mode)}
              className={cn(
                'text-xs py-2 px-3 rounded-md text-left font-medium transition-colors',
                outputMode === mode
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted hover:bg-muted/70 text-foreground',
              )}
            >
              {mode === 'original-size'
                ? pixelateMode === 'snap'
                  ? t('controls.outputModeSnapA')
                  : t('controls.outputModeA')
                : pixelateMode === 'snap'
                  ? t('controls.outputModeSnapB')
                  : t('controls.outputModeB')}
            </button>
          ))}
        </div>
      </div>

      {/* Output size info */}
      {croppedAreaPixels && (
        <>
          <Separator />
          <div className="px-4 py-2.5 flex flex-col gap-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">{t('preview.cropSize')}</span>
              <span className="font-mono font-medium">
                {croppedAreaPixels.width} × {croppedAreaPixels.height}
              </span>
            </div>
            {pixelateMode === 'snap' && isDone && detectedGridLabel ? (
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">{t('controls.detectedResolution')}</span>
                <span className="font-mono font-medium">{detectedGridLabel}</span>
              </div>
            ) : (
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">{t('preview.finalOutput')}</span>
                <span className="font-mono font-medium">{outputSize}</span>
              </div>
            )}
          </div>
        </>
      )}

      {/* 6. View Mode — only after conversion */}
      {isDone && (
        <>
          <Separator />
          <div className="px-4 py-3 flex flex-col gap-2">
            <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
              {t('controls.viewMode')}
            </label>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['before', t('controls.viewBefore')],
                  ['after', t('controls.viewAfter')],
                  ['compare', t('controls.viewCompare')],
                ] as [ViewMode, string][]
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={cn(
                    'text-xs py-1.5 rounded-md font-medium transition-colors',
                    viewMode === mode
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted hover:bg-muted/70 text-foreground',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      <div className="flex-1" />

      {/* Actions */}
      <Separator />
      <div className="px-4 py-4 flex flex-col gap-2">
        <ConvertButton />
        <Button
          variant="outline"
          size="sm"
          disabled={!canDownload}
          onClick={handleDownload}
          className="w-full"
        >
          <Download className="w-3.5 h-3.5 mr-2" />
          {t('controls.download')}
        </Button>
      </div>
    </div>
  )
}
