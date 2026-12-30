# MAPPA Cel Filter Rebuild & 9:16 / 16:9 Orientation Lens Framing

**Date:** 2026-12-29  
**Project:** Popbooth  
**Size:** Medium project (two tightly coupled upgrades to the live camera renderer and booth viewport)

---

## 1. Intent & Why

Popbooth's current `"anime"` filter uses a single-pass WebGL shader that does naive 5-level per-channel RGB posterization and a thin 3×3 Sobel edge overlay. On real webcam/phone footage, that produces muddy color stepping, noisy black speckles on skin and backgrounds, and flat output that doesn't read like modern anime compositing.

Meanwhile, the viewfinder currently stretches to whatever leftover rectangle sits between the header, controls, and photo strip. Captured shots inherit that arbitrary box shape, and rotating a phone to landscape squeezes the viewfinder vertically.

This project upgrades Popbooth on both fronts so posing and shooting feels like framing a cinematic anime still:
- Replace the basic anime filter with a **multi-pass GPU "MAPPA Cel" renderer** featuring painted surface smoothing, sculpted cel lighting with cool-shadow/warm-highlight grading, clean dark-ink contours, and anime compositing ("satsuei") highlight bloom/halation.
- Lock the lens viewfinder to **9:16 (portrait)** and **16:9 (landscape)** as the device rotates, with a landscape-friendly layout and matching aspect-accurate captures, strip thumbnails, and lightbox previews.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Authentic real-time MAPPA Cel aesthetic:** Live camera preview and downloaded JPEG share the same multi-pass pipeline—clean flattened paint regions, crisp 4-band luminance cel shading with cool indigo/slate shadows and warm sunlit highlights, clean dark-ink linework without skin-noise speckles, and soft atmospheric highlight bloom/halation.
- **Orientation-aware 9:16 / 16:9 lens framing:** Rotating a phone/tablet between portrait and landscape automatically switches the viewfinder between **9:16** and **16:9**, shows subtle lens framing chrome (corner guides + aspect badge), and reflows the mobile landscape layout so the 16:9 lens remains large and usable.
- **True-aspect capture & gallery:** Exported JPEGs, saved strip thumbnails, and the preview dialog faithfully match the 9:16 or 16:9 frame captured.
- **100% on-device & backward-compatible:** Zero uploads, instant shutter capture, live preview matches the download, and existing `localStorage` preferences and saved shots remain readable without errors.

### Non-Goals
- **No AI / server-side image-to-image redrawing:** We are not adding remote inference, API keys, or post-capture redraw delays that alter facial proportions.
- **No changes to the other 5 filters** (`Clean`, `Warm Film`, `Cool Flash`, `Noir`, `Pop`) beyond ensuring they render cleanly inside the updated 9:16 / 16:9 lens and shared `GLPipe`.
- **No new auth, database, or cloud sync.**
- **No video recording or multi-frame collage strip export.**

### Anti-Goals (What would make this a failure even if it compiles)
- Noisy black Sobel speckles across faces/skin under normal indoor lighting.
- A live preview that looks noticeably different from the downloaded JPEG.
- A 16:9 lens on a rotated phone crushed into a tiny sliver by vertical headers/strips, or any horizontal/vertical page overflow breaking the `h-dvh` booth shell.
- Lens framing guides/badges accidentally baked into the downloaded photo.
- Dropping below smooth interactive frame rates on phones or leaking WebGL framebuffers/textures on resize or camera restart.

---

## 3. Constraints

- **Client-side only:** Must run entirely in the browser with WebGL1 (`BoothRenderer` in `src/lib/booth/gl.ts`) plus a visually aligned Canvas 2D fallback (`src/lib/booth/capture2d.ts`) when WebGL is unavailable.
- **No WebGL2 requirement:** Keep shaders WebGL1 / GLSL ES 1.00 compatible (including fixed loop bounds, `RGBA`/`UNSIGNED_BYTE` FBO textures, and `CLAMP_TO_EDGE` + `LINEAR` so non-power-of-two FBO textures work everywhere).
- **`localStorage` budget:** Popbooth stores up to 8 shots as JPEG data URLs in `localStorage` (~5 MB browser cap). Export resolution must stay sharp without blowing past storage quota.
- **Existing shell & platform contracts:** Keep the TanStack Start setup, Tailwind v4 theme tokens (`--color-ink`, `--color-booth`, `--color-panel`, `--color-cream`, `--color-gold`, `--color-shutter`), `<PreviewHostBridge />`, and branding/PWA middleware untouched.

---

## 4. Approaches Considered

1. **Approach 1 — Multi-Pass WebGL "MAPPA Cel" Pipeline + Orientation-Adaptive 9:16 / 16:9 Lens *(Picked)***
   - Uses a 4-pass WebGL1 FBO pipeline for the `"anime"` filter (edge-preserving paint smoothing → sculpted luminance cel shading + clean dark-ink contours → half-res separable highlight bloom → anime compositing finish) alongside an orientation-locked 9:16 / 16:9 viewfinder with landscape mobile layout reflow.
   - *Trade-offs:* More WebGL state/FBO management in `gl.ts`, in exchange for genuine cel-composited visual quality, clean noise-free ink lines, smooth real-time performance, and 100% on-device privacy where preview matches download.
2. **Approach 2 — Single-Pass Upgraded Shader + Simple CSS Aspect Box**
   - Keeps a single fragment pass without FBOs and applies CSS aspect ratio to the existing vertical stack.
   - *Trade-offs:* Smaller code diff, but cannot perform true multi-scale bloom/halation or clean two-stage smooth-then-ink without noisy single-pass sampling, and landscape mobile viewports remain cramped vertically.
3. **Approach 3 — Live Cel Preview + Optional Post-Shutter AI Re-Render**
   - Sends captured frames to an external image-to-image model after capture.
   - *Trade-offs:* Only way to redraw facial anatomy into drawn anime proportions, but breaks on-device privacy ("Nothing is uploaded"), adds multi-second latency per shot, requires external API keys/billing, and breaks preview-to-download parity.

**Why Approach 1 was picked:** The user selected Approach 1 ("1") after asking for the strongest on-device solution that fits Popbooth's live, zero-upload booth experience.

---

## 5. Detailed Design

### 5.1 MAPPA Cel Filter Pipeline

#### Filter Identity & Compatibility *(Agent calls)*
- **Internal `FilterId`:** Keep `"anime"` in `src/lib/booth/filters.ts` so existing `localStorage` preferences (`popbooth.prefs.v1`) and saved shots (`popbooth.shots.v1`) continue to work seamlessly.
- **User-facing label & copy:** Update label from `"Anime"` to `"MAPPA Cel"` and blurb to `"Cel planes, ink & glow"`. Update the desktop aside description to match.
- **Swatch styling:** Give `"anime"` a distinct high-contrast swatch reflecting the MAPPA palette (e.g., deep indigo-ink fill with gold rim).

#### WebGL1 Multi-Pass FBO Architecture (`src/lib/booth/gl.ts`)
- **Other 5 filters (`clean`, `film`, `flash`, `noir`, `pop`):** Continue executing through the existing fast single-pass program directly to the default framebuffer.
- **`"anime"` (`MAPPA Cel`) 4-stage pipeline:** Executed via lazily allocated offscreen FBOs (`FBO` helper holding `framebuffer`, `texture`, `width`, `height`) reused across frames and resized only when canvas dimensions change. Both `display` and `capturePipe` share the exact same `GLPipe` multi-pass path so live preview and snapshots match 1:1.
  1. **Pass 1 — Edge-Preserving Paint Smoothing (`uTex` → `smoothFbo` at full render size):**
     - Applies camera `uCover` crop and `uMirror` transform once here (all subsequent passes sample `vUv` directly in screen space without re-applying `uCover`/`uMirror`).
     - Runs a **4-quadrant Kuwahara filter** (radius 2, 5×5 support split into four 3×3 quadrants) to select the lowest-variance quadrant mean. This turns noisy webcam pixels and skin texture into flat, painted cel regions while preserving crisp borders around eyes, hair, jaws, and clothing.
  2. **Pass 2 — Sculpted Cel Shading + Clean Ink Linework (`smoothFbo` → `celFbo` at full render size):**
     - **Luminance-based cel banding:** Separates perceptual luma from chroma on the smoothed image, applies a subtle S-curve contrast lift, and maps luma onto **4 sculpted cel bands** using narrow `smoothstep` transitions (sharp anime terminator edges without stair-step aliasing):
       - Deep shadow band → hue-shifted toward cool indigo/plum (`#1c1730` bias)
       - Mid shadow band → slightly desaturated cool slate-violet shift
       - Lit midtone band → clean vibrant base color (chroma boost ~1.25× with gentle highlight rolloff to prevent neon clipping)
       - Highlight band → warm sunlit cream-gold lift (`#fff2d6` bias)
     - **Clean multi-scale / XDoG-inspired ink lines:** Computes edge strength on the **smoothed** `smoothFbo` luma (Sobel gradient + local dark-valley / DoG response) scaled relative to frame resolution (`span` normalized to the shorter dimension so line weight looks consistent across both `9:16` and `16:9` and between live preview and high-res snapshot). Thresholds softly so faint skin gradients stay completely clean while silhouettes, hair strands, eyes, and high-contrast folds draw crisp **deep charcoal-indigo ink** (`vec3(0.08, 0.06, 0.11)`), slightly attenuated in bright highlights.
  3. **Pass 3 — Half-Resolution Separable Highlight Bloom (`celFbo` → `bloomFboA` → `bloomFboB` at `ceil(w/2) × ceil(h/2)`):**
     - **Pass 3a (Extract + Horizontal Blur):** Extracts bright highlights from `celFbo` using a soft threshold (`smoothstep(0.68, 0.96, luma)`) tinted slightly warm/luminous and blurs horizontally with a 9-tap Gaussian kernel.
     - **Pass 3b (Vertical Blur):** Blurs `bloomFboA` vertically into `bloomFboB` with the matching 9-tap Gaussian kernel, creating wide, creamy anime "satsuei" halation.
  4. **Pass 4 — Anime Compositing ("Satsuei") Output (`celFbo` + `bloomFboB` → screen):**
     - Screen-blends `bloomFboB` onto `celFbo` for atmospheric highlight glow/rim diffusion.
     - Adds a subtle radial-edge chromatic fringe (tiny R/B offset only near outer corners), gentle cinematic vignette, and very faint animated/subtle compositing grain so large flat planes feel film-finished rather than sterile vector blocks.
- **Resource cleanup:** `GLPipe.dispose()` deletes all programs, FBOs, textures, and buffers cleanly.

#### Canvas 2D Fallback (`src/lib/booth/capture2d.ts`)
- When WebGL is unavailable, `animePass` is upgraded to mirror the MAPPA Cel look:
  1. Edge-preserving smoothing pre-pass on the working buffer (`480px` live / `720px` snapshot) to eliminate skin speckles.
  2. 4-band luminance cel quantization with cool-indigo shadow tinting and warm-highlight lift (instead of raw RGB stepping).
  3. Charcoal-indigo Sobel ink computed on the smoothed luma buffer.
  4. Soft highlight bloom composite using a small blurred offscreen canvas drawn back with `globalCompositeOperation = "screen"`.

---

### 5.2 Orientation-Adaptive 9:16 / 16:9 Lens Framing

#### Orientation & Aspect State *(Agent calls)*
- Introduce `FrameAspect = "9:16" | "16:9"` (exported from `src/lib/booth/filters.ts`).
- **Auto-orientation detection:** On mount and whenever viewport/device orientation changes (`window.matchMedia("(orientation: landscape)")` + `resize` / `orientationchange`), set `aspect` to `"16:9"` when landscape (`width > height`) and `"9:16"` when portrait (`height >= width`).
- **Manual override toggle *(Agent call)*:** Include a compact `9:16` / `16:9` ratio toggle button so desktop users (whose monitors don't physically rotate) or anyone wanting the opposite framing can switch ratios manually at any time. Whenever the physical viewport orientation actually flips (portrait ↔ landscape), auto-orientation resumes and updates the lens to match the new orientation.
- **Resolution sizing (`captureSize` in `src/lib/booth/gl.ts`):**
  - Normalize capture dimensions by a `1600px` long edge so both orientations export crisp, uniform-weight JPEGs:
    - `16:9` → `1600 × 900`
    - `9:16` → `900 × 1600`
  - At JPEG quality `0.84`, each shot stays comfortably within `localStorage` limits for up to 8 shots while remaining sharp for sharing/downloading.
- **Camera stream constraints (`openCamera` in `src/components/photo-booth.tsx`):**
  - Request `width: { ideal: 1280 }, height: { ideal: 720 }` when `aspect === "16:9"` and `width: { ideal: 720 }, height: { ideal: 1280 }` when `aspect === "9:16"`. (Never use `exact`, so fixed-aspect desktop webcams continue to open reliably and center-crop via `coverScale`.)
  - When rotating while already live, do **not** tear down and restart `getUserMedia` (which causes camera flicker/permission hiccups); let the viewfinder box resize smoothly and `coverScale` re-crop immediately in real time.

#### Viewfinder Lens Chrome & Layout Reflow (`src/components/photo-booth.tsx`, `src/styles.css`)
- **Strict aspect-locked lens box:** Inside the main stage area, render a centered container that enforces exact `9/16` or `16/9` aspect ratio while fitting wholly within the available stage width and height (using a `ResizeObserver` on the stage container to compute the largest exact `9:16` or `16:9` rectangle that fits, avoiding CSS flexbox aspect-ratio overflow bugs across Safari/Chrome).
- **Lens framing overlay (UI-only, never baked into exported photos):**
  - Crisp corner L-bracket framing marks inside the viewfinder border so the 9:16 or 16:9 crop reads unmistakably as an optical lens frame (visible in both idle and live states).
  - Top-left HUD pills: active filter name (`MAPPA Cel`, etc.) and interactive `9:16` / `16:9` lens badge button (showing current framing ratio).
  - Camera facing pill (`Front camera · mirrored` / `Rear camera · not mirrored`), countdown overlay, hold preview, flash overlay, and status notice stay cleanly anchored inside the aspect-locked lens frame without colliding with overlaid mobile controls.
- **Responsive layout across 3 viewport shapes:**
  1. **Portrait phone / narrow vertical viewport (`height >= width`, `< lg`) — Camera-App Overlay *(User choice)*:**
     - Single-screen `h-dvh overflow-hidden` layout where a slim single-row header (`Popbooth` + live status pill, hiding the subtitle on compact screens) sits above a dominant, near-full-width **9:16** lens (~`360×640px` on `390×844` and cleanly scaled on shorter `375×667` phones).
     - **Top-right lens HUD *(Agent call)*:** Compact 1-tap countdown cycle pill (`Off` / `3s` / `5s`) and sound mute icon button, keeping timer and audio controls immediately accessible without crowding the bottom bar.
     - **Bottom lens overlay:** Subtle dark bottom gradient scrim (UI-only, never captured) holding the horizontal scrollable filter pill strip directly above a 3-control camera bar:
       - **Left:** Recent shots thumbnail button (displays latest shot thumbnail + shot count badge, or an empty strip icon) that opens a bottom **Strip** drawer/sheet listing all saved shots on this device.
       - **Center:** Primary shutter button.
       - **Right:** Flip camera button (with download-latest accessible inside the Strip sheet or when a shot is inspected).
  2. **Landscape phone / short wide viewport (`width > height` and compact height, e.g. `max-height: 540px`, `< lg`) *(Agent call)*:**
     - Single-screen `h-dvh overflow-hidden` horizontal camera layout matching the portrait camera-app ergonomics: the large **16:9** lens dominates the left/center area (retaining corner L-brackets, top-left filter/`16:9` HUD, and top-right countdown/mute HUD), while a compact right-hand camera rail holds the Strip thumbnail button (opening the Strip sheet), primary shutter button, flip camera button, and a compact filter trigger/rail so the `16:9` viewfinder keeps maximum vertical height (~`620×350px` on `844×390`).
  3. **Desktop / large screen (`lg:`):**
     - Keeps the two-column Popbooth layout: header + centered aspect-locked lens (`16:9` by default on landscape desktops, switchable to `9:16`) + shutter row + always-visible photo strip rail on the left, and the `w-72` controls panel on the right.

#### Aspect-Aware Shot Storage, Strip & Lightbox (`src/lib/booth/filters.ts`, `src/lib/booth/storage.ts`, `src/components/photo-booth.tsx`)
- Add optional `aspect?: FrameAspect` to `Shot`. `isShot()` accepts shots both with and without `aspect` for backward compatibility with existing saved shots.
- **Strip thumbnails (desktop rail & mobile Strip sheet):** Give strip items a uniform height (`h-16` on desktop rail, comfortable grid/rail sizing in mobile Strip sheet) with width driven by the shot's aspect (`aspect-[9/16]` vs `aspect-[16/9]`, defaulting to `aspect-3/4` for legacy shots without `aspect`) so wide 16:9 shots and tall 9:16 shots both look uncropped.
- **Lightbox dialog:** Constrain the preview `<img>` with `max-h-[70dvh] w-auto mx-auto object-contain` inside a responsive dialog (`max-w-sm` for 9:16, `max-w-2xl` for 16:9) so neither tall vertical nor wide widescreen shots overflow the screen.

---

## 6. Verification Plan (High-Level)

- Unit tests for pure helpers (`captureSize` for `9:16`/`16:9`, `isShot` backward compatibility with and without `aspect`, `computeFittedLensSize` fitting exact ratios inside arbitrary stage boxes).
- `npm run typecheck`, `npm run test`, and `npm run build` must all pass cleanly.
- Browser visual verification (both dev and production preview) across:
  - Desktop landscape (`16:9` default + manual toggle to `9:16`)
  - Mobile portrait (`390×844` → full-width dominant `9:16` lens with overlaid filter/shutter controls, Strip sheet open/close, no overflow)
  - Mobile landscape (`844×390` → large `16:9` lens with right-side camera rail, no vertical crush or overflow)
  - Live `"MAPPA Cel"` rendering + captured shot parity check with zero console/WebGL errors.

---

## 7. Left to the Builder

- Exact shader constants and tuning curves (Kuwahara neighborhood tuning, luminance band thresholds, shadow/highlight color tints, XDoG/Sobel ink threshold & weight, bloom threshold/gain, and subtle grain amplitude) tuned visually against real camera/synthetic test frames.
- Exact CSS/Tailwind breakpoints and spacing tokens for the compact landscape phone layout.
- Exact helper module boundaries (e.g., placing lens fitting / orientation helpers in a small dedicated `src/lib/booth/framing.ts` module if cleaner).
