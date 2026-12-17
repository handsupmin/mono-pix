import { create } from 'zustand'
import type { Animation } from '@/lib/media'

export type ConversionStatus = 'idle' | 'converting' | 'done' | 'error'

interface ProgressState {
  step: number
  total: number
  messageKey: string
}

interface ConversionState {
  status: ConversionStatus
  originalResultDataUrl: string | null
  resizedResultDataUrl: string | null
  originalCroppedDataUrl: string | null
  detectedResolution: number | null
  colCuts: number[] | null
  rowCuts: number[] | null
  progress: ProgressState
  errorKey: string | null
  /** Grid-level result frames when the input was an animation (follows Pixel Studio edits). */
  animation: Animation | null
  /** The cropped source frames, for the "before" view of an animation. */
  sourceAnimation: Animation | null
  setAnimations: (source: Animation | null, result: Animation | null) => void
  updateAnimation: (animation: Animation) => void
  setConverting: (progress: ProgressState) => void
  setDone: (
    originalResultDataUrl: string,
    resizedResultDataUrl: string,
    originalCroppedDataUrl: string,
    detectedResolution?: number,
    colCuts?: number[],
    rowCuts?: number[],
  ) => void
  setError: (errorKey: string) => void
  /** Replace the displayed/downloaded result (used by Pixel Studio edits). */
  updateResult: (originalResultDataUrl: string, resizedResultDataUrl: string) => void
  reset: () => void
}

export const useConversionStore = create<ConversionState>((set) => ({
  status: 'idle',
  originalResultDataUrl: null,
  resizedResultDataUrl: null,
  originalCroppedDataUrl: null,
  detectedResolution: null,
  colCuts: null,
  rowCuts: null,
  progress: { step: 0, total: 4, messageKey: '' },
  errorKey: null,
  animation: null,
  sourceAnimation: null,
  setAnimations: (sourceAnimation, animation) => set({ sourceAnimation, animation }),
  updateAnimation: (animation) => set({ animation }),
  setConverting: (progress) => set({ status: 'converting', progress, errorKey: null }),
  setDone: (
    originalResultDataUrl,
    resizedResultDataUrl,
    originalCroppedDataUrl,
    detectedResolution,
    colCuts,
    rowCuts,
  ) =>
    set({
      status: 'done',
      originalResultDataUrl,
      resizedResultDataUrl,
      originalCroppedDataUrl,
      detectedResolution: detectedResolution ?? null,
      colCuts: colCuts ?? null,
      rowCuts: rowCuts ?? null,
    }),
  setError: (errorKey) => set({ status: 'error', errorKey }),
  updateResult: (originalResultDataUrl, resizedResultDataUrl) =>
    set({ originalResultDataUrl, resizedResultDataUrl }),
  reset: () =>
    set({
      status: 'idle',
      originalResultDataUrl: null,
      resizedResultDataUrl: null,
      originalCroppedDataUrl: null,
      detectedResolution: null,
      colCuts: null,
      rowCuts: null,
      progress: { step: 0, total: 4, messageKey: '' },
      errorKey: null,
      animation: null,
      sourceAnimation: null,
    }),
}))
