import { useMemo } from 'react'
import { getRecommendedStep, selectCurrentImage, useStudioStore } from '@/stores/studio.store'

export function useRecommendedStep() {
  const current = useStudioStore(selectCurrentImage)
  const base = useStudioStore((s) => s.base)
  const undoStack = useStudioStore((s) => s.undoStack)
  const animationExported = useStudioStore((s) => s.animationExported)
  const isAnimation = useStudioStore((s) => !!s.baseAnimation)
  return useMemo(
    () => getRecommendedStep(current, base, undoStack, animationExported, isAnimation),
    [current, base, undoStack, animationExported, isAnimation],
  )
}
