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
export type CompareMode = 'split' | 'side-by-side'
export type CompareSplitOrientation = 'left-right' | 'top-bottom'

export interface EditorSnapshot {
  edits: EditParams
  sliderTune: SliderTuneState
  cropAspect: CropAspectId
  cubeLut: CubeLut | null
  cubeLutName: string | null
}

export interface HistoryEntry {
  id: number
  label: string
  timestamp: number
  snapshot: EditorSnapshot
  mergeKey: string
  bookmarked: boolean
}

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
  history: HistoryEntry[]
  historyIndex: number
  /** Bookmarked states. Kept apart from `history` so they survive undo-branching and the cap. */
  bookmarks: HistoryEntry[]
  compareEnabled: boolean
  compareMode: CompareMode
  compareSplitOrientation: CompareSplitOrientation
  /** Entry ids (history or bookmark) shown as compare references; null means Original. */
  compareEntryId: number | null
  compareSecondEntryId: number | null
  compareSideCount: 2 | 3
  comparePosition: number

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
  undo: () => void
  redo: () => void
  restoreHistory: (index: number) => void
  /** Jump to a history entry, or re-apply a bookmark whose entry left the history. */
  restoreEntry: (id: number) => void
  toggleHistoryBookmark: (id: number) => void
  setCompareEnabled: (enabled: boolean) => void
  setCompareMode: (mode: CompareMode) => void
  setCompareSplitOrientation: (orientation: CompareSplitOrientation) => void
  setCompareEntryId: (id: number) => void
  setCompareSecondEntryId: (id: number) => void
  setCompareSideCount: (count: 2 | 3) => void
  setComparePosition: (position: number) => void
}

function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

let historyId = 0

const MAX_HISTORY = 120
const MERGE_WINDOW_MS = 700
const ORIGINAL_MERGE_KEY = 'original'

/** Find an entry by id in the history, falling back to bookmarks. */
export function findEntry(
  state: Pick<EditorState, 'history' | 'bookmarks'>,
  id: number | null,
): HistoryEntry | undefined {
  if (id == null) return state.history[0]
  return state.history.find((e) => e.id === id) ?? state.bookmarks.find((e) => e.id === id)
}

/** History entries plus bookmarks whose entry has left the history. */
export function compareCandidates(
  state: Pick<EditorState, 'history' | 'bookmarks'>,
): HistoryEntry[] {
  const inHistory = new Set(state.history.map((e) => e.id))
  return [...state.history, ...state.bookmarks.filter((b) => !inHistory.has(b.id))]
}

function cloneEdits(edits: EditParams): EditParams {
  return structuredClone(edits)
}

function snapshotFrom(
  edits: EditParams,
  sliderTune: SliderTuneState,
  cropAspect: CropAspectId,
  cubeLut: CubeLut | null,
  cubeLutName: string | null,
): EditorSnapshot {
  return {
    edits: cloneEdits(edits),
    sliderTune: structuredClone(sliderTune),
    cropAspect,
    cubeLut,
    cubeLutName,
  }
}

function restoreSnapshot(snapshot: EditorSnapshot) {
  return {
    edits: cloneEdits(snapshot.edits),
    sliderTune: structuredClone(snapshot.sliderTune),
    cropAspect: snapshot.cropAspect,
    cubeLut: snapshot.cubeLut,
    cubeLutName: snapshot.cubeLutName,
  }
}

function editLabel(keys: string[]): { label: string; mergeKey: string } {
  if (keys.length !== 1) return { label: 'Multiple adjustments', mergeKey: keys.sort().join('+') }
  const key = keys[0]!
  const labels: Record<string, string> = {
    exposure: 'Exposure',
    contrast: 'Contrast',
    highlights: 'Highlights',
    shadows: 'Shadows',
    whites: 'Whites',
    blacks: 'Blacks',
    temp: 'Temperature',
    tint: 'Tint',
    vibrance: 'Vibrance',
    saturation: 'Saturation',
    crop: 'Crop',
    rotate: 'Rotate',
    straighten: 'Straighten',
    curve: 'Tone curve',
    curveRed: 'Red curve',
    curveGreen: 'Green curve',
    curveBlue: 'Blue curve',
    hsl: 'Color mixer',
    colorGrading: 'Color grading',
    lutStrength: 'LUT amount',
  }
  return { label: labels[key] ?? 'Adjustment', mergeKey: key }
}

function recordHistory(
  state: EditorState,
  snapshot: EditorSnapshot,
  label: string,
  mergeKey: string,
): Pick<EditorState, 'history' | 'historyIndex'> {
  if (!state.image) return { history: state.history, historyIndex: state.historyIndex }
  const now = Date.now()
  const base = state.history.slice(0, state.historyIndex + 1)
  const last = base.at(-1)
  if (
    state.historyIndex === state.history.length - 1 &&
    last &&
    last.mergeKey === mergeKey &&
    last.mergeKey !== ORIGINAL_MERGE_KEY &&
    // A bookmark pins its snapshot; never rewrite it.
    !last.bookmarked &&
    now - last.timestamp < MERGE_WINDOW_MS
  ) {
    const history = [...base]
    history[history.length - 1] = { ...last, timestamp: now, snapshot }
    return { history, historyIndex: history.length - 1 }
  }
  const history = [
    ...base,
    { id: ++historyId, label, timestamp: now, snapshot, mergeKey, bookmarked: false },
  ]
  // Over the cap, drop the oldest edits but always keep Original at index 0.
  if (history.length > MAX_HISTORY) history.splice(1, history.length - MAX_HISTORY)
  return { history, historyIndex: history.length - 1 }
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
  history: [],
  historyIndex: -1,
  bookmarks: [],
  compareEnabled: false,
  compareMode: 'side-by-side',
  compareSplitOrientation: 'left-right',
  compareEntryId: null,
  compareSecondEntryId: null,
  compareSideCount: 2,
  comparePosition: 50,

  setEdits: (partial) =>
    set((state) => {
      const edits = { ...state.edits, ...partial }
      const { label, mergeKey } = editLabel(Object.keys(partial))
      return {
        edits,
        ...recordHistory(
          state,
          snapshotFrom(edits, state.sliderTune, state.cropAspect, state.cubeLut, state.cubeLutName),
          label,
          mergeKey,
        ),
      }
    }),

  patchEdits: (updater) =>
    set((state) => {
      const edits = updater(state.edits)
      const keys = Object.keys(edits).filter(
        (key) => edits[key as keyof EditParams] !== state.edits[key as keyof EditParams],
      )
      if (keys.length === 0) return {}
      const { label, mergeKey } = editLabel(keys)
      return {
        edits,
        ...recordHistory(
          state,
          snapshotFrom(edits, state.sliderTune, state.cropAspect, state.cubeLut, state.cubeLutName),
          label,
          mergeKey,
        ),
      }
    }),

  resetEdits: () =>
    set((state) => {
      const edits = createDefaultEdits()
      const sliderTune = createDefaultSliderTune()
      return {
        edits,
        sliderTune,
        cubeLut: null,
        cubeLutName: null,
        eyedropperActive: false,
        cropAspect: 'free',
        ...recordHistory(
          state,
          snapshotFrom(edits, sliderTune, 'free', null, null),
          'Reset all edits',
          'reset-all',
        ),
      }
    }),

  setImage: (image) => {
    const edits = createDefaultEdits()
    const sliderTune = createDefaultSliderTune()
    const snapshot = snapshotFrom(edits, sliderTune, 'free', null, null)
    const history = image
      ? [{ id: ++historyId, label: 'Original', timestamp: Date.now(), snapshot, mergeKey: ORIGINAL_MERGE_KEY, bookmarked: false }]
      : []
    set({
      image,
      zoom: 1,
      panX: 0,
      panY: 0,
      edits,
      sliderTune,
      showBefore: false,
      error: null,
      eyedropperActive: false,
      cubeLut: null,
      cubeLutName: null,
      cropAspect: 'free',
      sidebarCollapsed: image == null,
      history,
      historyIndex: history.length - 1,
      bookmarks: [],
      compareEnabled: false,
      compareEntryId: null,
      compareSecondEntryId: null,
    })
  },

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
    set((state) => {
      const cubeLutName = cubeLut ? (name ?? cubeLut.title) : null
      return {
        cubeLut,
        cubeLutName,
        ...recordHistory(
          state,
          snapshotFrom(state.edits, state.sliderTune, state.cropAspect, cubeLut, cubeLutName),
          cubeLut ? 'Load LUT' : 'Clear LUT',
          'cube-lut',
        ),
      }
    }),

  setSliderTuneField: (id, key, value) =>
    set((state) => {
      const sliderTune = {
        ...state.sliderTune,
        [id]: { ...state.sliderTune[id], [key]: value },
      }
      return {
        sliderTune,
        ...recordHistory(
          state,
          snapshotFrom(state.edits, sliderTune, state.cropAspect, state.cubeLut, state.cubeLutName),
          `${id} advanced`,
          `tune-${id}-${key}`,
        ),
      }
    }),

  resetSliderTune: (id) =>
    set((state) => {
      const sliderTune = {
        ...state.sliderTune,
        [id]: structuredClone(DEFAULT_SLIDER_TUNE[id]),
      }
      return {
        sliderTune,
        ...recordHistory(
          state,
          snapshotFrom(state.edits, sliderTune, state.cropAspect, state.cubeLut, state.cubeLutName),
          `Reset ${id} advanced`,
          `reset-tune-${id}`,
        ),
      }
    }),

  resetAllSliderTunes: () =>
    set((state) => {
      const sliderTune = createDefaultSliderTune()
      return {
        sliderTune,
        ...recordHistory(
          state,
          snapshotFrom(state.edits, sliderTune, state.cropAspect, state.cubeLut, state.cubeLutName),
          'Reset advanced controls',
          'reset-tunes',
        ),
      }
    }),

  undo: () =>
    set((state) => {
      const index = Math.max(0, state.historyIndex - 1)
      const entry = state.history[index]
      return entry ? { ...restoreSnapshot(entry.snapshot), historyIndex: index } : {}
    }),
  redo: () =>
    set((state) => {
      const index = Math.min(state.history.length - 1, state.historyIndex + 1)
      const entry = state.history[index]
      return entry ? { ...restoreSnapshot(entry.snapshot), historyIndex: index } : {}
    }),
  restoreHistory: (index) =>
    set((state) => {
      const safeIndex = Math.min(state.history.length - 1, Math.max(0, index))
      const entry = state.history[safeIndex]
      return entry ? { ...restoreSnapshot(entry.snapshot), historyIndex: safeIndex } : {}
    }),
  restoreEntry: (id) =>
    set((state) => {
      const index = state.history.findIndex((e) => e.id === id)
      if (index >= 0) {
        return { ...restoreSnapshot(state.history[index]!.snapshot), historyIndex: index }
      }
      const bookmark = state.bookmarks.find((e) => e.id === id)
      if (!bookmark) return {}
      return {
        ...restoreSnapshot(bookmark.snapshot),
        ...recordHistory(state, bookmark.snapshot, `Restore ${bookmark.label}`, `restore-${id}`),
      }
    }),
  toggleHistoryBookmark: (id) =>
    set((state) => {
      const wasBookmarked = state.bookmarks.some((e) => e.id === id)
      const history = state.history.map((entry) =>
        entry.id === id ? { ...entry, bookmarked: !wasBookmarked } : entry,
      )
      if (wasBookmarked) {
        return { history, bookmarks: state.bookmarks.filter((e) => e.id !== id) }
      }
      const entry = history.find((e) => e.id === id)
      if (!entry) return {}
      return { history, bookmarks: [...state.bookmarks, entry] }
    }),
  setCompareEnabled: (compareEnabled) =>
    set(compareEnabled ? { compareEnabled, compareMode: 'side-by-side' } : { compareEnabled }),
  setCompareMode: (compareMode) => set({ compareMode }),
  setCompareSplitOrientation: (compareSplitOrientation) => set({ compareSplitOrientation }),
  setCompareEntryId: (compareEntryId) => set({ compareEntryId }),
  setCompareSecondEntryId: (compareSecondEntryId) => set({ compareSecondEntryId }),
  setCompareSideCount: (compareSideCount) => set({ compareSideCount }),
  setComparePosition: (comparePosition) =>
    set({ comparePosition: Math.min(95, Math.max(5, comparePosition)) }),
}))
