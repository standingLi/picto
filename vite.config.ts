import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const host = process.env.TAURI_DEV_HOST

// Safari ignores COEP: credentialless, so SharedArrayBuffer stays off and libraw-wasm
// cannot construct WebAssembly.Memory({ shared: true }). require-corp works in Safari,
// Chrome, and Firefox; all Picto assets are same-origin.
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
}

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  optimizeDeps: {
    exclude: ['libraw-wasm'],
  },
  worker: {
    format: 'es',
  },
  server: {
    port: 5173,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 5173,
        }
      : undefined,
    headers: isolationHeaders,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  preview: {
    headers: isolationHeaders,
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  build: {
    outDir: 'dist',
    // Modern WKWebView / Chromium; avoid legacy transpile that breaks libraw workers
    target: 'es2022',
    minify: !process.env.TAURI_ENV_DEBUG,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
})
