import { create } from 'zustand'
import type { Animation } from '@/lib/animate'
import type { Animation as SourceAnimation } from '@/lib/media'
import { imageDataToDataUrl } from '@/lib/canvas'
import {
  backgroundDominance,
  expandWithCuts,
  hasTransparency,
  type LineGuide,
} from '@/lib/pixel-ops'
import { useConversionStore } from '@/stores/conversion.store'

/**
 * Pixel Studio — optional post-processing on the converted grid (one pixel per cell).
 *
 * Nothing runs automatically: a step only produces a *draft* preview while its card is open,
 * and only `commit` changes the result. Every commit is undoable.
 */

export const STUDIO_STEPS = [
  'background',
  'lines',
  'cleanup',
  'outline',
  'palette',
  'animate',
  'export',
] as const
export type StudioStep = (typeof STUDIO_STEPS)[number]

/** Steps that edit pixels (animate and export only read). */
export const EDIT_STEPS: StudioStep[] = ['background', 'lines', 'cleanup', 'outline', 'palette']

export type LockReason = 'needsTransparency' | 'alreadyAnimated' | null

/** Re-runs a step's edit on another frame (by its index) with the exact same parameters. */
export type FrameTransform = (frame: ImageData, index: number) => ImageData

type Entry = { step: StudioStep | 'auto'; image: ImageData; frames?: ImageData[] }

interface StudioState {
  base: ImageData | null
  /** Grid-level frames when the conversion came from a GIF or video. */
  baseAnimation: SourceAnimation | null
  baseUrls: { original: string; resized: string } | null
  /** The cropped source the grid came from: what the line cleanup measures against. */
  guide: LineGuide | null
  colCuts: number[] | null
  rowCuts: number[] | null
  undoStack: Entry[]
  redoStack: Entry[]
  activeStep: StudioStep | null
  draft: { step: StudioStep; image: ImageData; dataUrl: string } | null
  /** Live animation preview while the Animate step is open. */
  animation: Animation | null
  animationExported: boolean
  init: (payload: {
    grid: ImageData
    animation?: SourceAnimation | null
    guide?: LineGuide | null
    colCuts: number[]
    rowCuts: number[]
    originalResultDataUrl: string
    resizedResultDataUrl: string
  }) => void
  reset: () => void
  setActiveStep: (step: StudioStep | null) => void
  setDraft: (step: StudioStep, image: ImageData | null) => void
  setAnimation: (animation: Animation | null) => void
  markAnimationExported: () => void
  /** For animations, `transform` is applied to every frame (frame 0 becomes `image`). */
  commit: (step: StudioStep | 'auto', image: ImageData, transform?: FrameTransform) => void
  undo: () => void
  redo: () => void
  revertAll: () => void
}

const EMPTY = {
  base: null,
  baseAnimation: null,
  baseUrls: null,
  guide: null,
  colCuts: null,
  rowCuts: null,
  undoStack: [],
  redoStack: [],
  activeStep: null,
  draft: null,
  animation: null,
  animationExported: false,
}

export const useStudioStore = create<StudioState>((set, get) => {
  /** Push the current studio image into the conversion store so preview & download follow it. */
  const syncResult = (undoStack: Entry[]) => {
    const { baseUrls, colCuts, rowCuts, baseAnimation } = get()
    const top = undoStack.at(-1)
    if (baseAnimation) {
      useConversionStore.getState().updateAnimation({
        frames: top?.frames ?? baseAnimation.frames,
        fps: baseAnimation.fps,
      })
    }
    if (!top) {
      if (baseUrls) useConversionStore.getState().updateResult(baseUrls.original, baseUrls.resized)
      return
    }
    const resized = imageDataToDataUrl(top.image)
    const original =
      colCuts && rowCuts ? imageDataToDataUrl(expandWithCuts(top.image, colCuts, rowCuts)) : resized
    useConversionStore.getState().updateResult(original, resized)
  }

  return {
    ...EMPTY,
    init: ({
      grid,
      animation,
      guide,
      colCuts,
      rowCuts,
      originalResultDataUrl,
      resizedResultDataUrl,
    }) =>
      set({
        ...EMPTY,
        base: grid,
        baseAnimation: animation ?? null,
        guide: guide ?? null,
        baseUrls: { original: originalResultDataUrl, resized: resizedResultDataUrl },
        colCuts,
        rowCuts,
      }),
    reset: () => set(EMPTY),
    setActiveStep: (activeStep) => set({ activeStep, draft: null, animation: null }),
    setDraft: (step, image) =>
      set({ draft: image ? { step, image, dataUrl: imageDataToDataUrl(image) } : null }),
    setAnimation: (animation) => set({ animation }),
    markAnimationExported: () => set({ animationExported: true }),
    commit: (step, image, transform) => {
      const state = get()
      let frames: ImageData[] | undefined
      if (state.baseAnimation) {
        const current = state.undoStack.at(-1)?.frames ?? state.baseAnimation.frames
        frames = transform
          ? [image, ...current.slice(1).map((frame, i) => transform(frame, i + 1))]
          : current
      }
      const undoStack = [...state.undoStack, { step, image, frames }]
      set({ undoStack, redoStack: [], draft: null, animation: null, activeStep: null })
      syncResult(undoStack)
    },
    undo: () => {
      const { undoStack, redoStack } = get()
      const last = undoStack.at(-1)
      if (!last) return
      const next = undoStack.slice(0, -1)
      set({
        undoStack: next,
        redoStack: [...redoStack, last],
        draft: null,
        animation: null,
        activeStep: null,
      })
      syncResult(next)
    },
    redo: () => {
      const { undoStack, redoStack } = get()
      const last = redoStack.at(-1)
      if (!last) return
      const next = [...undoStack, last]
      set({
        undoStack: next,
        redoStack: redoStack.slice(0, -1),
        draft: null,
        animation: null,
        activeStep: null,
      })
      syncResult(next)
    },
    revertAll: () => {
      if (!get().undoStack.length) return
      set({ undoStack: [], redoStack: [], draft: null, animation: null, activeStep: null })
      syncResult([])
    },
  }
})

// A new conversion (or going back to crop) invalidates every studio edit.
useConversionStore.subscribe((state, prev) => {
  if (state.status !== 'done' && prev.status === 'done') useStudioStore.getState().reset()
})

export const selectCurrentImage = (s: StudioState) => s.undoStack.at(-1)?.image ?? s.base

/**
 * The source guide, while the grid still matches the source. Once a step has redrawn the
 * art (an added outline, a new palette), the source no longer describes it.
 */
export const selectLineGuide = (s: StudioState) =>
  s.undoStack.every((entry) => entry.step === 'background') ? s.guide : null

export const selectCurrentFrames = (s: StudioState) =>
  s.baseAnimation ? (s.undoStack.at(-1)?.frames ?? s.baseAnimation.frames) : null

export function getLockReason(
  step: StudioStep,
  image: ImageData | null,
  isAnimation = false,
): LockReason {
  if (!image) return null
  if (step === 'animate' && isAnimation) return 'alreadyAnimated'
  if ((step === 'cleanup' || step === 'outline' || step === 'animate') && !hasTransparency(image)) {
    return 'needsTransparency'
  }
  return null
}

export function isStepApplied(step: StudioStep, undoStack: Entry[]) {
  return undoStack.some(
    (entry) =>
      entry.step === step || (entry.step === 'auto' && (step === 'background' || step === 'lines')),
  )
}

/** Below this share of flat border pixels the image is a scene, not a sprite on a backdrop. */
const SPRITE_BACKDROP_DOMINANCE = 0.5

/**
 * The next step worth suggesting: the first unlocked edit step that hasn't been used.
 * Background is skipped when the conversion already came out transparent, or when the
 * image looks like a full scene (no flat backdrop to cut away).
 */
export function getRecommendedStep(
  image: ImageData | null,
  base: ImageData | null,
  undoStack: Entry[],
  animationExported = false,
  isAnimation = false,
): StudioStep | null {
  if (!image) return null
  for (const step of EDIT_STEPS) {
    if (isStepApplied(step, undoStack)) continue
    if (
      step === 'background' &&
      base &&
      (hasTransparency(base) || backgroundDominance(base) < SPRITE_BACKDROP_DOMINANCE)
    ) {
      continue
    }
    if (getLockReason(step, image, isAnimation)) continue
    return step
  }
  if (!animationExported && !getLockReason('animate', image, isAnimation)) return 'animate'
  return 'export'
}
