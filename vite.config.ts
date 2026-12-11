import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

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
    headers: isolationHeaders,
  },
  preview: {
    headers: isolationHeaders,
  },
  build: {
    outDir: 'dist',
    // Modern browsers only; legacy transpile breaks libraw workers
    target: 'es2022',
  },
})
