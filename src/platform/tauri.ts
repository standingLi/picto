import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open, save } from '@tauri-apps/plugin-dialog'

const IMAGE_FILTER = {
  name: 'Images & RAW',
  extensions: [
    'jpg',
    'jpeg',
    'png',
    'webp',
    'gif',
    'bmp',
    'avif',
    'tif',
    'tiff',
    'cr2',
    'cr3',
    'nef',
    'arw',
    'dng',
    'orf',
    'rw2',
    'pef',
    'srw',
    'raf',
    'x3f',
    'raw',
  ],
}

export function isTauri(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window ||
      Boolean(import.meta.env.TAURI_ENV_PLATFORM))
  )
}

function basename(path: string): string {
  const parts = path.split(/[/\\]/)
  return parts[parts.length - 1] || 'image'
}

/** Read arbitrary user-picked path via Rust (avoids fs-plugin scope limits). */
async function readPickedBytes(path: string): Promise<Uint8Array> {
  const data = await invoke<number[] | Uint8Array>('read_file_bytes', { path })
  if (data instanceof Uint8Array) return data
  return new Uint8Array(data)
}

async function writePickedBytes(path: string, bytes: Uint8Array): Promise<void> {
  await invoke('write_file_bytes', { path, bytes })
}

/**
 * Native open dialog (async — never use Rust blocking_pick_file from IPC;
 * that deadlocks the macOS UI).
 */
export async function pickImageFile(): Promise<File | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    filters: [IMAGE_FILTER],
  })
  if (!selected) return null

  const path = Array.isArray(selected) ? selected[0] : selected
  if (!path) return null

  const bytes = await readPickedBytes(path)
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new File([copy], basename(path))
}

export async function saveImageFile(
  defaultName: string,
  blob: Blob,
  format: 'jpeg' | 'png',
): Promise<boolean> {
  const path = await save({
    defaultPath: defaultName,
    filters:
      format === 'png'
        ? [{ name: 'PNG', extensions: ['png'] }]
        : [{ name: 'JPEG', extensions: ['jpg', 'jpeg'] }],
  })
  if (!path) return false

  let outPath = path
  if (!/\.(png|jpe?g)$/i.test(outPath)) {
    outPath = `${outPath}.${format === 'png' ? 'png' : 'jpg'}`
  }

  const bytes = new Uint8Array(await blob.arrayBuffer())
  await writePickedBytes(outPath, bytes)
  return true
}

/** Start native window drag. Requires core:window:allow-start-dragging. */
export function startWindowDrag(): void {
  if (!isTauri()) return
  void getCurrentWindow().startDragging()
}

/** Double-click titlebar maximize/restore. */
export function toggleWindowMaximize(): void {
  if (!isTauri()) return
  void getCurrentWindow().toggleMaximize()
}

export async function onMenuOpen(handler: () => void): Promise<UnlistenFn> {
  return listen('menu://open', () => handler())
}

export async function onMenuExport(handler: () => void): Promise<UnlistenFn> {
  return listen('menu://export', () => handler())
}

export async function onMenuReset(handler: () => void): Promise<UnlistenFn> {
  return listen('menu://reset', () => handler())
}

/** Load a file from an absolute path (Open With / drag from Finder). */
export async function openPathAsFile(path: string): Promise<File> {
  const bytes = await readPickedBytes(path)
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new File([copy], basename(path))
}

/** Paths queued by Finder before the UI mounted. */
export async function takePendingOpenPaths(): Promise<string[]> {
  if (!isTauri()) return []
  return invoke<string[]>('take_pending_open_paths')
}

/** Live Open With / double-click while the app is running. */
export async function onOpenPaths(handler: (paths: string[]) => void): Promise<UnlistenFn> {
  return listen<string[]>('app://open-paths', (e) => {
    const paths = e.payload
    if (Array.isArray(paths) && paths.length) handler(paths)
  })
}

/**
 * Finder / Explorer file drops onto the window.
 * HTML5 dataTransfer.files is empty in Tauri’s webview — use native paths instead.
 */
export async function onFileDrop(handler: (paths: string[]) => void): Promise<UnlistenFn> {
  if (!isTauri()) return () => {}
  return getCurrentWindow().onDragDropEvent((event) => {
    if (event.payload.type !== 'drop') return
    const paths = event.payload.paths
    if (Array.isArray(paths) && paths.length) handler(paths)
  })
}

/** Re-apply macOS traffic-light insets after webview layout. */
export async function fixTrafficLights(): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke('fix_traffic_lights')
  } catch {
    // non-macOS / older builds
  }
}
