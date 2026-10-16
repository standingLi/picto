import { create } from 'zustand'
import type { CubeLut } from '../gpu/cubeLut'
import {
  createDefaultEdits,
  type DecodedImage,
  type EditParams,
  type LoadProgress,
} from '../types/edits'
import type { CropAspectId } from '../editor/crop'
import {
  createDefaultSliderTune,
  DEFAULT_SLIDER_TUNE,
  type SliderTuneId,
  type SliderTuneState,
} from '../editor/sliderTune'

export type PanelId = 'basic' | 'crop' | 'curve' | 'hsl' | 'grading'

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 32

interface EditorState {
  edits: EditParams
  image: DecodedImage | null
  loadProgress: LoadProgress
  activePanel: PanelId
  showBefore: boolean
  sidebarCollapsed: boolean
  /** Zoom relative to fit (1 = fit in viewport). */
  zoom: number
  panX: number
  panY: number
  error: string | null
  /** Click image to set white balance. */
  eyedropperActive: boolean
  /** Loaded .cube LUT (GPU upload happens in Viewport). */
  cubeLut: CubeLut | null
  cubeLutName: string | null
  /** Aspect lock while cropping. */
  cropAspect: CropAspectId
  /** Per-slider GPU math (zones, strength, falloff). Independent of the look values. */
  sliderTune: SliderTuneState

  setEdits: (partial: Partial<EditParams>) => void
  patchEdits: (updater: (prev: EditParams) => EditParams) => void
  resetEdits: () => void
  setImage: (image: DecodedImage | null) => void
  setLoadProgress: (progress: LoadProgress) => void
  setActivePanel: (panel: PanelId) => void
  setShowBefore: (show: boolean) => void
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleSidebar: () => void
  setView: (view: { zoom?: number; panX?: number; panY?: number }) => void
  resetView: () => void
  setError: (error: string | null) => void
  setEyedropperActive: (active: boolean) => void
  setCubeLut: (lut: CubeLut | null, name?: string | null) => void
  setCropAspect: (aspect: CropAspectId) => void
  setSliderTuneField: (id: SliderTuneId, key: string, value: number) => void
  resetSliderTune: (id: SliderTuneId) => void
  resetAllSliderTunes: () => void
}

function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

export const useEditorStore = create<EditorState>((set) => ({
  edits: createDefaultEdits(),
  image: null,
  loadProgress: { stage: 'idle', message: '', percent: 0 },
  activePanel: 'basic',
  showBefore: false,
  sidebarCollapsed: true,
  zoom: 1,
  panX: 0,
  panY: 0,
  error: null,
  eyedropperActive: false,
  cubeLut: null,
  cubeLutName: null,
  cropAspect: 'free',
  sliderTune: createDefaultSliderTune(),

  setEdits: (partial) =>
    set((state) => ({ edits: { ...state.edits, ...partial } })),

  patchEdits: (updater) =>
    set((state) => ({ edits: updater(state.edits) })),

  resetEdits: () =>
    set({
      edits: createDefaultEdits(),
      cubeLut: null,
      cubeLutName: null,
      eyedropperActive: false,
      cropAspect: 'free',
    }),

  setImage: (image) =>
    set({
      image,
      zoom: 1,
      panX: 0,
      panY: 0,
      edits: createDefaultEdits(),
      showBefore: false,
      error: null,
      eyedropperActive: false,
      cubeLut: null,
      cubeLutName: null,
      cropAspect: 'free',
      sidebarCollapsed: image == null,
    }),

  setLoadProgress: (loadProgress) => set({ loadProgress }),
  setActivePanel: (activePanel) => set({ activePanel }),
  setShowBefore: (showBefore) => set({ showBefore }),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  setView: (view) =>
    set((state) => ({
      zoom: view.zoom !== undefined ? clampZoom(view.zoom) : state.zoom,
      panX: view.panX !== undefined ? view.panX : state.panX,
      panY: view.panY !== undefined ? view.panY : state.panY,
    })),

  resetView: () => set({ zoom: 1, panX: 0, panY: 0 }),

  setError: (error) => set({ error }),
  setEyedropperActive: (eyedropperActive) => set({ eyedropperActive }),
  setCropAspect: (cropAspect) => set({ cropAspect }),
  setCubeLut: (cubeLut, name = null) =>
    set({
      cubeLut,
      cubeLutName: cubeLut ? (name ?? cubeLut.title) : null,
    }),

  setSliderTuneField: (id, key, value) =>
    set((state) => ({
      sliderTune: {
        ...state.sliderTune,
        [id]: { ...state.sliderTune[id], [key]: value },
      },
    })),

  resetSliderTune: (id) =>
    set((state) => ({
      sliderTune: {
        ...state.sliderTune,
        [id]: structuredClone(DEFAULT_SLIDER_TUNE[id]),
      },
    })),

  resetAllSliderTunes: () => set({ sliderTune: createDefaultSliderTune() }),
}))
