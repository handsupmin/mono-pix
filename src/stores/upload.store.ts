import { create } from 'zustand'
import type { Animation } from '@/lib/media'

export interface UploadedImage {
  file: File
  dataUrl: string
  naturalWidth: number
  naturalHeight: number
  /** Decoded frames when the upload is an animated GIF or a video (first frame = `dataUrl`). */
  animation?: Animation
}

interface UploadState {
  image: UploadedImage | null
  setImage: (image: UploadedImage | null) => void
}

export const useUploadStore = create<UploadState>((set) => ({
  image: null,
  setImage: (image) => set({ image }),
}))
