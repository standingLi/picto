# Picto

Browser-based Camera Raw–style photo editor. Open JPEG, PNG, TIFF, or camera RAW files, adjust exposure and color non-destructively with a WebGL2 preview, and export JPEG/PNG — entirely client-side.

## Requirements

- Node.js 20+
- A **WebGL2** browser (Chrome, Edge, Firefox, or Safari recent)
- For RAW decode: browsers that support **SharedArrayBuffer** (Chromium/Firefox with cross-origin isolation; Vite sets `COOP: same-origin` + `COEP: credentialless` in dev/preview)

## Run (browser)

```bash
npm install
npm run dev
```

Open the printed local URL. Drag a photo onto the canvas or use **Open**.

```bash
npm run build
npm run preview
```

## Run (macOS app)

Requires [Rust](https://rustup.rs/) and Xcode Command Line Tools.

```bash
npm install
npm run tauri:dev      # native window + hot reload
npm run tauri:build    # .app + .dmg in src-tauri/target/release/bundle/
```

The packaged app uses native Open/Export dialogs and a macOS menu bar (⌘O / ⌘E).

## Features (v1)

- **Formats:** JPEG, PNG, WebP, TIFF (UTIF), RAW via LibRaw WASM (CR2, CR3, NEF, ARW, DNG, ORF, RW2, PEF, SRW, RAF, …)
- **Basic:** Temp, Tint, Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Vibrance, Saturation
- **Tone curve:** Interactive RGB master curve
- **HSL:** Per-band hue / saturation / luminance
- **Color grading:** Shadows / Midtones / Highlights wheels + blending & balance
- **Crop & rotate:** Drag a crop, lock aspect, rotate 90°/180°, or straighten ±45°
- **Export:** Full-resolution JPEG or PNG
- **Compare:** Hold **\\** or the **Before** button
- **Zoom:** scroll / pinch toward cursor · drag to pan when zoomed · toolbar Fit / %

### Shortcuts

| Key | Action |
|-----|--------|
| `⌘/Ctrl+O` | Open file |
| `⌘/Ctrl+E` | Export |
| Scroll / pinch | Zoom toward cursor |
| Drag / Space+drag | Pan |
| Double-click canvas | Toggle fit ↔ 100% |
| `⌘/Ctrl+0` | Fit |
| `⌘/Ctrl+1` | 100% |
| `⌘/Ctrl+` `+`/`-` | Zoom in / out |
| `\\` (hold) | Before / after |
| `[` / `]` | Nudge exposure |
| `l` / `r` | Rotate 90° left / right |

## Notes

- Edits are parameter-based; the source buffer is never baked until export.
- Browser RAW decode is typically **8-bit** demosaiced RGB. Large files may open at half size for speed.
- Deploy as a static site; keep COOP/COEP (or equivalent) if you need RAW + SharedArrayBuffer in production.
