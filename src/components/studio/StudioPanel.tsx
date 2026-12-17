import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Check,
  ChevronDown,
  Eraser,
  Lock,
  Package,
  Palette,
  PenLine,
  Sparkles,
  Play,
  Redo2,
  RotateCcw,
  SquareDashed,
  Undo2,
  WandSparkles,
} from 'lucide-react'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import { analyze, autoClean, getPalette, hasTransparency } from '@/lib/pixel-ops'
import {
  EDIT_STEPS,
  STUDIO_STEPS,
  getLockReason,
  isStepApplied,
  selectCurrentImage,
  selectLineGuide,
  useStudioStore,
  type StudioStep,
} from '@/stores/studio.store'
import { useSettingsStore } from '@/stores/settings.store'
import { useRecommendedStep } from '@/hooks/useRecommendedStep'
import { AnimateStep } from './AnimateStep'
import { Swatch } from './StudioControls'
import {
  BackgroundStep,
  CleanupStep,
  ExportStep,
  LinesStep,
  OutlineStep,
  PaletteStep,
} from './StudioSteps'

const STEP_ICONS: Record<StudioStep, typeof Eraser> = {
  background: Eraser,
  lines: PenLine,
  cleanup: WandSparkles,
  outline: SquareDashed,
  palette: Palette,
  animate: Play,
  export: Package,
}

const STEP_BODIES: Record<StudioStep, typeof BackgroundStep> = {
  background: BackgroundStep,
  lines: LinesStep,
  cleanup: CleanupStep,
  outline: OutlineStep,
  palette: PaletteStep,
  animate: AnimateStep,
  export: ExportStep,
}

const MAX_SWATCHES = 40

function scoreTone(score: number) {
  if (score >= 80) return 'text-emerald-600 dark:text-emerald-400'
  if (score >= 60) return 'text-amber-600 dark:text-amber-400'
  return 'text-rose-600 dark:text-rose-400'
}

function QualityScore({ shown }: { shown: ImageData }) {
  const { t } = useTranslation()
  const report = useMemo(() => analyze(shown), [shown])
  const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`)
  const details = [
    t('studio.quality.outline', { value: pct(report.outlineCoverage) }),
    report.lineThickness === null
      ? t('studio.quality.noOutline')
      : t('studio.quality.even', {
          value: pct(report.evenLines),
          count: report.lineThickness,
        }),
    t('studio.quality.stray', { count: report.strayInk }),
    t('studio.quality.corners', { count: report.mixedCorners }),
    t('studio.quality.orphans', { count: report.orphanPixels }),
  ]
  return (
    <div className="flex flex-col items-end gap-0.5" title={details.join('\n')}>
      <span
        className={cn(
          'font-mono text-2xl font-semibold tabular-nums leading-none',
          scoreTone(report.score),
        )}
      >
        {report.score.toFixed(1)}
      </span>
      <span className="text-[10px] text-muted-foreground">{t('studio.quality.label')}</span>
    </div>
  )
}

function AutoCleanButton({ current }: { current: ImageData }) {
  const { t } = useTranslation()
  const commit = useStudioStore((s) => s.commit)
  const undoStack = useStudioStore((s) => s.undoStack)
  const guide = useStudioStore(selectLineGuide)
  const used = undoStack.some((e) => e.step === 'auto' || e.step === 'lines')
  return (
    <button
      onClick={() => {
        const cleaned = autoClean(current, guide)
        commit('auto', cleaned.image, cleaned.transform)
      }}
      disabled={used}
      className="group w-full flex items-center justify-center gap-1.5 h-8 rounded-md text-xs font-semibold bg-gradient-to-r from-amber-400 to-orange-400 text-black shadow-sm hover:brightness-105 transition disabled:from-muted disabled:to-muted disabled:text-muted-foreground disabled:shadow-none"
      title={t('studio.autoClean.hint')}
    >
      <Sparkles className="w-3.5 h-3.5 transition-transform group-hover:rotate-12" />
      {used ? t('studio.autoClean.done') : t('studio.autoClean.label')}
    </button>
  )
}

function StudioHeader({ shown, current }: { shown: ImageData; current: ImageData }) {
  const { t } = useTranslation()
  const { undoStack, redoStack, undo, redo, revertAll, draft } = useStudioStore()
  const palette = useMemo(() => getPalette(shown), [shown])
  const transparent = useMemo(() => hasTransparency(shown), [shown])
  const frameCount = useStudioStore((s) => s.baseAnimation?.frames.length ?? 0)

  return (
    <div className="px-4 pt-3 pb-3 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
          {t('studio.title')}
        </span>
        <div className="flex items-center gap-0.5">
          {(
            [
              [Undo2, undo, !undoStack.length, t('studio.undo')],
              [Redo2, redo, !redoStack.length, t('studio.redo')],
              [RotateCcw, revertAll, !undoStack.length, t('studio.revert')],
            ] as const
          ).map(([Icon, action, disabled, label]) => (
            <button
              key={label}
              onClick={action}
              disabled={disabled}
              title={label}
              aria-label={label}
              className="p-1 rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-30 disabled:pointer-events-none"
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-end justify-between">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-2xl font-semibold tabular-nums leading-none">
            {palette.length}
          </span>
          <span className="text-xs text-muted-foreground">{t('studio.colors')}</span>
        </div>
        <QualityScore shown={shown} />
      </div>
      <div className="flex justify-between text-[10px] font-mono text-muted-foreground -mt-1">
        <span>
          {shown.width} × {shown.height}
          {frameCount > 1 && ` · ${t('studio.frames', { count: frameCount })}`}
        </span>
        <span>{transparent ? t('studio.transparent') : t('studio.opaque')}</span>
      </div>

      <div className="flex flex-wrap gap-px">
        {palette.slice(0, MAX_SWATCHES).map(({ color, count }) => (
          <Swatch key={color.join()} color={color} size="sm" title={`${count}px`} />
        ))}
        {palette.length > MAX_SWATCHES && (
          <span className="text-[9px] font-mono text-muted-foreground leading-[10px] pl-0.5">
            +{palette.length - MAX_SWATCHES}
          </span>
        )}
      </div>

      <AutoCleanButton current={current} />

      {/* Progress pips, one per editing step */}
      <div className="flex items-center gap-1">
        {EDIT_STEPS.map((step) => (
          <span
            key={step}
            title={t(`studio.${step}.title`)}
            className={cn(
              'h-1.5 flex-1 transition-colors',
              draft?.step === step
                ? 'bg-amber-400'
                : isStepApplied(step, undoStack)
                  ? 'bg-primary'
                  : 'bg-muted',
            )}
          />
        ))}
      </div>
    </div>
  )
}

function StepCard({ step, index, image }: { step: StudioStep; index: number; image: ImageData }) {
  const { t } = useTranslation()
  const { activeStep, setActiveStep, undoStack } = useStudioStore()
  const recommended = useRecommendedStep()
  const isAnimation = useStudioStore((s) => !!s.baseAnimation)
  const lockReason = useMemo(
    () => getLockReason(step, image, isAnimation),
    [step, image, isAnimation],
  )
  const applied = isStepApplied(step, undoStack)
  const active = activeStep === step && !lockReason
  const Icon = STEP_ICONS[step]
  const Body = STEP_BODIES[step]

  return (
    <div
      className={cn(
        'rounded-lg border transition-colors',
        active
          ? 'border-primary/60 bg-card shadow-sm'
          : recommended === step && !lockReason
            ? 'border-amber-400/70 bg-amber-400/5'
            : 'border-border',
      )}
    >
      <button
        onClick={() => !lockReason && setActiveStep(active ? null : step)}
        disabled={!!lockReason}
        className="w-full flex items-start gap-2.5 px-3 py-2.5 text-left disabled:cursor-not-allowed"
      >
        <span
          className={cn(
            'mt-0.5 w-6 h-6 shrink-0 rounded-md flex items-center justify-center',
            applied
              ? 'bg-primary text-primary-foreground'
              : lockReason
                ? 'bg-muted text-muted-foreground/50'
                : 'bg-muted text-foreground',
          )}
        >
          {applied ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono text-muted-foreground">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span className={cn('text-xs font-semibold', lockReason && 'text-muted-foreground')}>
              {t(`studio.${step}.title`)}
            </span>
            {recommended === step && !active && !lockReason && (
              <span className="ml-auto text-[9px] font-semibold uppercase tracking-wider px-1.5 py-px rounded bg-amber-400 text-black">
                {t('studio.next')}
              </span>
            )}
          </span>
          <span className="text-[10px] text-muted-foreground leading-snug">
            {lockReason ? (
              <span className="flex items-center gap-1">
                <Lock className="w-2.5 h-2.5" />
                {t(`studio.lock.${lockReason}`)}
              </span>
            ) : (
              t(`studio.${step}.desc`)
            )}
          </span>
        </span>
        {!lockReason && (
          <ChevronDown
            className={cn(
              'w-3.5 h-3.5 mt-1 shrink-0 text-muted-foreground transition-transform',
              active && 'rotate-180',
            )}
          />
        )}
      </button>
      {/* Bodies stay mounted so each step remembers its settings while collapsed. */}
      <div className={cn('px-3 pb-3 flex flex-col gap-3', !active && 'hidden')}>
        <Body image={image} active={active} />
      </div>
    </div>
  )
}

export function StudioPanel() {
  const { t } = useTranslation()
  const current = useStudioStore(selectCurrentImage)
  const draft = useStudioStore((s) => s.draft)
  const activeStep = useStudioStore((s) => s.activeStep)
  const { undo, redo } = useStudioStore()
  const { viewMode, setViewMode } = useSettingsStore()

  // Opening a step should show its effect, not the untouched source.
  useEffect(() => {
    if (activeStep && viewMode === 'before') setViewMode('after')
  }, [activeStep, viewMode, setViewMode])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      e.preventDefault()
      if (e.shiftKey) redo()
      else undo()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [undo, redo])

  if (!current) return null

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      <StudioHeader shown={draft?.image ?? current} current={current} />
      <Separator />
      <p className="px-4 pt-3 text-[10px] text-muted-foreground leading-snug">
        {t('studio.intro')}
      </p>
      <div className="p-3 flex flex-col gap-2">
        {STUDIO_STEPS.map((step, index) => (
          <StepCard key={step} step={step} index={index} image={current} />
        ))}
      </div>
    </div>
  )
}
