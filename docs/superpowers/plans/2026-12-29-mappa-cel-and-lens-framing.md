# MAPPA Cel Filter & 9:16 / 16:9 Lens Framing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Popbooth's `"anime"` filter into a 4-pass WebGL1 "MAPPA Cel" renderer (with matching Canvas 2D fallback) and add orientation-adaptive `9:16` / `16:9` optical lens framing with a portrait mobile camera-app overlay and landscape mobile camera rail.

**Architecture:** Pure framing, orientation, and capture-sizing math lives in a new `src/lib/booth/framing.ts` module consumed by both the renderer and UI. `GLPipe` in `src/lib/booth/gl.ts` runs a 4-pass WebGL1 FBO pipeline (Kuwahara paint smoothing → 4-band luminance cel shading & charcoal-indigo ink → half-res separable bloom → anime compositing) for `"anime"` while preserving the fast single-pass path for the other 5 filters, with `src/lib/booth/capture2d.ts` mirroring the look when WebGL is unavailable. `src/components/photo-booth.tsx` renders a `ResizeObserver`-fitted `9:16`/`16:9` lens with UI-only corner crop marks, camera-app overlay + Strip sheet on portrait mobile, a right-hand camera rail on landscape mobile, and the two-column booth on desktop.

**Tech Stack:** React 19, TanStack Start, Tailwind CSS v4, Radix UI Dialog, WebGL1 (GLSL ES 1.00), Canvas 2D, Node native test runner (`node --experimental-strip-types --test`), Playwright (`scripts/browser-smoke.mjs` + `agent-browser`).

**Spec:** [docs/superpowers/specs/2026-12-29-mappa-cel-and-lens-framing-design.md](../specs/2026-12-29-mappa-cel-and-lens-framing-design.md)

## Global Constraints

- 100% client-side, on-device only: zero network uploads, zero AI APIs, live preview matches captured JPEG.
- WebGL1 / GLSL ES 1.00 compatible only (fixed loop bounds, `RGBA`/`UNSIGNED_BYTE`, `CLAMP_TO_EDGE`, `LINEAR`); must include matching Canvas 2D fallback.
- Keep internal `FilterId` `"anime"` unchanged for `localStorage` backward compatibility; user-facing label is `"MAPPA Cel"` and blurb is `"Cel planes, ink & glow"`.
- Other 5 filters (`clean`, `film`, `flash`, `noir`, `pop`) keep their existing look and single-pass execution.
- Capture resolution is `1600 × 900` (`16:9`) and `900 × 1600` (`9:16`) at JPEG quality `0.84`, storing up to 8 shots in `localStorage`.
- Lens framing guides, HUD pills, and bottom gradient scrim are UI-only and never baked into downloaded JPEGs.
- Never alter `<PreviewHostBridge />`, branding/PWA middleware, or `vite.config.ts`/`tsconfig.json`; keep `h-dvh overflow-hidden` shell with zero horizontal/vertical page overflow.
- Pure modules imported by `node --experimental-strip-types --test` must use relative `.ts` imports (`./filters.ts`, `./framing.ts`).

## Review Focus

- **Legacy/malformed `localStorage` shots:** Saved shots from before this change have no `aspect` property and must still load; entries with an invalid non-`"9:16"`/`"16:9"` `aspect` string must be rejected by `loadShots()` (tested in Task 1).
- **Zero or tiny stage measurements before first layout:** `computeFittedLensSize(0, 0, aspect)` or negative inputs must return safe fallback dimensions (`>= 2px`) without `NaN` or `Infinity` (tested in Task 1).
- **Odd viewport dimensions and incomplete FBOs in WebGL1:** Odd canvas dimensions (e.g., `391 × 695`) must produce safe half-res FBO sizes (`>= 2px`), shaders must contain no WebGL2-only syntax, and an incomplete FBO must degrade cleanly to a single-pass fallback rather than a black screen (tested in Task 2).
- **Noisy indoor skin texture under `MAPPA Cel`:** Mild sensor noise on a flat midtone skin region must flatten cleanly without black ink speckles, while a genuine high-contrast silhouette boundary must produce crisp dark charcoal-indigo ink (tested in Task 3).
- **Minor viewport resize vs. real orientation flip after manual toggle:** Address-bar height changes within the same orientation must preserve a manual `9:16` / `16:9` override, whereas a true portrait ↔ landscape flip must auto-sync the lens back to the new orientation (tested in Task 1 via pure state reducer `resolveAspectOnResize` and wired in Task 4).

---

## File Structure

| File | Responsibility |
|------|----------------|
| `src/lib/booth/filters.ts` | Filter types, `FrameAspect`, `isFrameAspect`, optional `aspect` on `Shot`, updated `"MAPPA Cel"` metadata |
| `src/lib/booth/framing.ts` | Pure orientation, ratio fitting, resize-sync reducer, ideal camera dimensions, `captureSize` (`1600px` long edge), and compact-landscape predicate |
| `src/lib/booth/storage.ts` | Backward-compatible `Shot` validation (`aspect` optional, validated when present) and relative `.ts` import |
| `src/lib/booth/framing.test.ts` | Unit tests for `filters.ts`, `framing.ts`, and `storage.ts` |
| `src/lib/booth/gl.ts` | WebGL1 FBO helpers, 4-pass `MAPPA Cel` shaders & pipeline, single-pass fallback & existing 5 filters, pure helper exports |
| `src/lib/booth/gl.test.ts` | Unit tests for WebGL1 shader invariants, half-res sizing, and normalized ink span |
| `src/lib/booth/capture2d.ts` | Upgraded `mappaCelPass` (Kuwahara-lite smoothing, 4-band cel grading, charcoal-indigo ink) + blurred screen bloom composite |
| `src/lib/booth/capture2d.test.ts` | Unit tests for `mappaCelPass` noise suppression, cel tinting, and clean edge ink |
| `src/components/photo-booth.tsx` | Orientation tracking + manual ratio toggle, `ResizeObserver` fitted lens with optical L-brackets, portrait overlay + Strip sheet, landscape right rail, desktop booth, aspect-aware strip/lightbox |
| `src/styles.css` | Lens framing bracket styles, subtle scrim gradient, and swatch/mobile polish |
| `package.json` | Add new booth test files to `npm test` |

---

### Task 1: Filter Metadata, Framing Math & Backward-Compatible Shot Storage

**Files:**
- Modify: `src/lib/booth/filters.ts:1-55`
- Create: `src/lib/booth/framing.ts`
- Modify: `src/lib/booth/storage.ts:1-81`
- Test: `src/lib/booth/framing.test.ts`
- Modify: `package.json:19`

**Interfaces:**
- Produces in `src/lib/booth/filters.ts`:
  - `export type FrameAspect = "9:16" | "16:9";`
  - `export function isFrameAspect(value: unknown): value is FrameAspect;`
  - `Shot.aspect?: FrameAspect;`
  - `FILTERS` entry `{ id: "anime", label: "MAPPA Cel", blurb: "Cel planes, ink & glow" }`
- Produces in `src/lib/booth/framing.ts`:
  - `export function aspectRatioValue(aspect: FrameAspect): number;`
  - `export function orientationAspect(width: number, height: number): FrameAspect;`
  - `export function resolveAspectOnResize(prev: { aspect: FrameAspect; orientation: FrameAspect }, width: number, height: number): { aspect: FrameAspect; orientation: FrameAspect };`
  - `export function computeFittedLensSize(stageWidth: number, stageHeight: number, aspect: FrameAspect): { w: number; h: number };`
  - `export function cameraIdealSize(aspect: FrameAspect): { width: number; height: number };`
  - `export function captureSize(aspect: number): { w: number; h: number };`
  - `export function isCompactLandscape(width: number, height: number): boolean;`

- [ ] **Step 1: Write failing unit tests in `src/lib/booth/framing.test.ts`**

```ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FILTERS, filterLabel, isFrameAspect } from "./filters.ts";
import {
  aspectRatioValue,
  cameraIdealSize,
  captureSize,
  computeFittedLensSize,
  isCompactLandscape,
  orientationAspect,
  resolveAspectOnResize,
} from "./framing.ts";
import { loadShots, saveShots } from "./storage.ts";

function withMemoryStorage(run: () => void) {
  const store = new Map<string, string>();
  const stub = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
  (globalThis as { localStorage?: unknown }).localStorage = stub;
  try {
    run();
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
}

describe("filters metadata", () => {
  it("relabels anime to MAPPA Cel while keeping anime FilterId", () => {
    const anime = FILTERS.find((f) => f.id === "anime");
    assert.deepEqual(anime, {
      id: "anime",
      label: "MAPPA Cel",
      blurb: "Cel planes, ink & glow",
    });
    assert.equal(filterLabel("anime"), "MAPPA Cel");
  });

  it("validates FrameAspect values", () => {
    assert.equal(isFrameAspect("9:16"), true);
    assert.equal(isFrameAspect("16:9"), true);
    assert.equal(isFrameAspect("3:4"), false);
    assert.equal(isFrameAspect(null), false);
  });
});

describe("framing helpers", () => {
  it("maps orientation and numeric aspect ratios", () => {
    assert.equal(orientationAspect(390, 844), "9:16");
    assert.equal(orientationAspect(844, 390), "16:9");
    assert.equal(orientationAspect(500, 500), "9:16");
    assert.equal(aspectRatioValue("9:16"), 9 / 16);
    assert.equal(aspectRatioValue("16:9"), 16 / 9);
  });

  it("preserves manual override on same-orientation resize and resyncs on flip", () => {
    const manual = { aspect: "9:16" as const, orientation: "16:9" as const };
    // Minor resize within landscape keeps manual 9:16
    assert.deepEqual(resolveAspectOnResize(manual, 1280, 720), {
      aspect: "9:16",
      orientation: "16:9",
    });
    // Flipping to portrait updates orientation to 9:16
    const flippedPortrait = resolveAspectOnResize(manual, 390, 844);
    assert.deepEqual(flippedPortrait, { aspect: "9:16", orientation: "9:16" });
    // Flipping back to landscape auto-syncs lens to 16:9
    assert.deepEqual(resolveAspectOnResize(flippedPortrait, 844, 390), {
      aspect: "16:9",
      orientation: "16:9",
    });
  });

  it("fits exact 9:16 and 16:9 boxes within stage bounds safely", () => {
    assert.deepEqual(computeFittedLensSize(366, 700, "9:16"), { w: 366, h: 651 });
    assert.deepEqual(computeFittedLensSize(640, 360, "16:9"), { w: 640, h: 360 });
    assert.deepEqual(computeFittedLensSize(900, 400, "16:9"), { w: 711, h: 400 });
    assert.deepEqual(computeFittedLensSize(400, 900, "16:9"), { w: 400, h: 225 });
    // Safe fallback on zero/invalid stage measurements before layout
    const zero = computeFittedLensSize(0, 0, "9:16");
    assert.ok(zero.w >= 2 && zero.h >= 2 && Number.isFinite(zero.w) && Number.isFinite(zero.h));
  });

  it("returns 1600px long-edge capture sizes and orientation-matched camera ideals", () => {
    assert.deepEqual(captureSize(16 / 9), { w: 1600, h: 900 });
    assert.deepEqual(captureSize(9 / 16), { w: 900, h: 1600 });
    assert.deepEqual(cameraIdealSize("16:9"), { width: 1280, height: 720 });
    assert.deepEqual(cameraIdealSize("9:16"), { width: 720, height: 1280 });
  });

  it("detects compact landscape phone viewports", () => {
    assert.equal(isCompactLandscape(844, 390), true);
    assert.equal(isCompactLandscape(390, 844), false);
    assert.equal(isCompactLandscape(1280, 800), false);
    assert.equal(isCompactLandscape(1024, 520), false);
  });
});

describe("storage backward compatibility", () => {
  it("loads legacy shots without aspect, preserves valid aspect, and drops invalid aspect", () => {
    withMemoryStorage(() => {
      const legacy = {
        id: "1",
        src: "data:image/jpeg;base64,abc",
        filter: "anime",
        createdAt: 1000,
      };
      const withAspect = {
        id: "2",
        src: "data:image/jpeg;base64,def",
        filter: "clean",
        createdAt: 2000,
        aspect: "16:9",
      };
      const invalidAspect = {
        id: "3",
        src: "data:image/jpeg;base64,ghi",
        filter: "pop",
        createdAt: 3000,
        aspect: "4:3",
      };
      localStorage.setItem("popbooth.shots.v1", JSON.stringify([legacy, withAspect, invalidAspect]));
      const loaded = loadShots();
      assert.equal(loaded.length, 2);
      assert.equal(loaded[0]?.id, "1");
      assert.equal(loaded[0]?.aspect, undefined);
      assert.equal(loaded[1]?.id, "2");
      assert.equal(loaded[1]?.aspect, "16:9");

      saveShots(loaded);
      assert.equal(loadShots().length, 2);
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test src/lib/booth/framing.test.ts`
Expected: FAIL because `./framing.ts` does not exist and `isFrameAspect` / `"MAPPA Cel"` are not defined yet.

- [ ] **Step 3: Update `src/lib/booth/filters.ts`, create `src/lib/booth/framing.ts`, update `src/lib/booth/storage.ts`, and register the test in `package.json`**

- In `src/lib/booth/filters.ts`: add `export type FrameAspect = "9:16" | "16:9"`, `aspect?: FrameAspect` on `Shot`, `export function isFrameAspect(value: unknown): value is FrameAspect`, and update `"anime"` in `FILTERS` to `{ id: "anime", label: "MAPPA Cel", blurb: "Cel planes, ink & glow" }`.
- In `src/lib/booth/framing.ts`: implement all 7 pure helpers listed in Interfaces using `./filters.ts` relative import. `captureSize(aspect)` uses `longEdge = 1600` (if `safe >= 1`, `w = 1600, h = Math.round(1600 / safe)`; else `h = 1600, w = Math.round(1600 * safe)`). `computeFittedLensSize` falls back to `{ w: 180, h: 320 }` (for `"9:16"`) or `{ w: 320, h: 180 }` (for `"16:9"`) when `stageWidth <= 0` or `stageHeight <= 0` or non-finite.
- In `src/lib/booth/storage.ts`: switch import to `./filters.ts` and update `isShot` to accept `shot.aspect === undefined || isFrameAspect(shot.aspect)`.
- In `package.json`: append `src/lib/booth/framing.test.ts` to the `test` script.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --experimental-strip-types --test src/lib/booth/framing.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/booth/filters.ts src/lib/booth/framing.ts src/lib/booth/storage.ts src/lib/booth/framing.test.ts package.json
git commit -m "feat: add 9:16/16:9 framing math, MAPPA Cel metadata, and aspect-aware shot storage"
```

---

### Task 2: 4-Pass WebGL1 MAPPA Cel Pipeline (`src/lib/booth/gl.ts`)

**Files:**
- Modify: `src/lib/booth/gl.ts:1-314`
- Test: `src/lib/booth/gl.test.ts`
- Modify: `package.json:19`

**Interfaces:**
- Consumes: `FILTER_INDEX`, `FilterId` from `./filters.ts`; `captureSize` from `./framing.ts`.
- Produces in `src/lib/booth/gl.ts`:
  - Re-exports `captureSize` from `./framing.ts`
  - `export class BoothRenderer` (same public methods: `ok`, `drawDisplay(video, filter, mirror)`, `snapshot(video, filter, mirror, aspect)`, `dispose()`)
  - Pure testable exports for shader/FBO invariants:
    - `export function halfResSize(width: number, height: number): { w: number; h: number };`
    - `export function mappaInkSpan(width: number, height: number): number;`
    - `export const MAPPA_SHADERS: { kuwahara: string; celInk: string; bloomH: string; bloomV: string; composite: string; fallbackSingle: string };`

- [ ] **Step 1: Write failing unit tests in `src/lib/booth/gl.test.ts`**

```ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { captureSize, halfResSize, MAPPA_SHADERS, mappaInkSpan } from "./gl.ts";

describe("WebGL1 MAPPA Cel helpers", () => {
  it("computes safe half-resolution FBO dimensions for even, odd, and tiny inputs", () => {
    assert.deepEqual(halfResSize(1600, 900), { w: 800, h: 450 });
    assert.deepEqual(halfResSize(391, 695), { w: 196, h: 348 });
    assert.deepEqual(halfResSize(2, 2), { w: 2, h: 2 });
    assert.deepEqual(halfResSize(1, 1), { w: 2, h: 2 });
  });

  it("normalizes ink span to the shorter dimension so 9:16 and 16:9 have matched line weight", () => {
    assert.equal(mappaInkSpan(1600, 900), mappaInkSpan(900, 1600));
    assert.ok(mappaInkSpan(900, 1600) > mappaInkSpan(360, 640));
    assert.ok(mappaInkSpan(100, 100) >= 1.0);
  });

  it("re-exports 1600px long-edge captureSize", () => {
    assert.deepEqual(captureSize(16 / 9), { w: 1600, h: 900 });
    assert.deepEqual(captureSize(9 / 16), { w: 900, h: 1600 });
  });

  it("keeps all MAPPA fragment shaders strictly WebGL1 / GLSL ES 1.00 compatible", () => {
    const entries = Object.entries(MAPPA_SHADERS);
    assert.equal(entries.length, 6);
    for (const [name, src] of entries) {
      assert.match(src, /precision\s+mediump\s+float\s*;/, `${name} missing mediump float`);
      assert.match(src, /gl_FragColor\s*=/, `${name} missing gl_FragColor`);
      assert.match(src, /texture2D\s*\(/, `${name} missing texture2D`);
      assert.doesNotMatch(src, /#version\s+300/, `${name} must not use GLSL 300`);
      assert.doesNotMatch(src, /\btexture\s*\(/, `${name} must use texture2D not texture()`);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test src/lib/booth/gl.test.ts`
Expected: FAIL because `halfResSize`, `MAPPA_SHADERS`, and `mappaInkSpan` do not exist in `gl.ts` yet.

- [ ] **Step 3: Implement the 4-pass WebGL1 MAPPA Cel pipeline in `src/lib/booth/gl.ts`**

- Switch imports to `./filters.ts` and `./framing.ts`, re-export `captureSize`.
- Add `halfResSize(w, h)` returning `{ w: Math.max(2, Math.ceil(w / 2)), h: Math.max(2, Math.ceil(h / 2)) }` and `mappaInkSpan(w, h)` returning `Math.max(1.0, Math.min(w, h) / 420)`.
- Implement `FBO` helper (`createFbo`, `ensureFboSize`, `disposeFbo`) using `RGBA`/`UNSIGNED_BYTE`, `CLAMP_TO_EDGE`, `LINEAR` and checking `gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE`.
- Author the 6 GLSL ES 1.00 shaders in `MAPPA_SHADERS`:
  1. `kuwahara`: Samples `uTex` through `toTex(vUv)` (`uCover` + `uMirror`) with a radius-2 (5×5 → four 3×3 quadrants) Kuwahara filter selecting the lowest-variance quadrant mean.
  2. `celInk`: Samples smoothed `uTex` in screen space (`vUv`). Computes perceptual luma + subtle S-curve contrast, quantizes luminance into 4 sculpted cel bands with narrow `smoothstep` transitions (deep shadow tinted cool indigo-plum `vec3(0.11, 0.09, 0.20)`, mid shadow shifted cool slate-violet `vec3(0.18, 0.20, 0.30)`, vibrant midtone at ~1.26× chroma with highlight rolloff, warm cream-gold highlight `vec3(1.0, 0.96, 0.87)`). Computes Sobel gradient + Difference-of-Gaussians local dark-valley response on the smoothed luma at `uTexel = span / canvasSize`, suppressed softly in bright highlights, composited with charcoal-indigo ink `vec3(0.08, 0.06, 0.11)`.
  3. `bloomH`: Extracts highlights (`smoothstep(0.68, 0.96, luma)`) tinted warm-luminous and applies a 9-tap horizontal Gaussian blur.
  4. `bloomV`: Applies the matching 9-tap vertical Gaussian blur.
  5. `composite`: Screen-blends `uBloom` onto `uCel` (`1.0 - (1.0 - cel) * (1.0 - bloom * 0.42)`), adds subtle outer-corner chromatic fringe (`uTexel` radial R/B offset weighted by `r^2`), gentle cinematic vignette, and very faint compositing grain (`uTime`).
  6. `fallbackSingle`: Clean single-pass cel + cool-shadow/warm-highlight + charcoal-indigo Sobel ink used only if FBO creation/completeness fails on an exotic GPU.
- In `GLPipe`:
  - Compile the standard single-pass program (for the 5 other filters) plus the MAPPA programs.
  - Lazily allocate/resize `smoothFbo` (`w×h`), `celFbo` (`w×h`), `bloomFboA` (half-res), and `bloomFboB` (half-res) only when `filter === "anime"`. If any FBO is incomplete, run `fallbackSingle` instead so it never draws a black frame.
  - Delete all extra programs, FBOs, and textures in `GLPipe.dispose()`.
- Register `src/lib/booth/gl.test.ts` in `package.json`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --experimental-strip-types --test src/lib/booth/gl.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/booth/gl.ts src/lib/booth/gl.test.ts package.json
git commit -m "feat: rebuild anime filter as 4-pass WebGL1 MAPPA Cel pipeline"
```

---

### Task 3: Matching Canvas 2D Fallback (`src/lib/booth/capture2d.ts`)

**Files:**
- Modify: `src/lib/booth/capture2d.ts:1-156`
- Test: `src/lib/booth/capture2d.test.ts`
- Modify: `package.json:19`

**Interfaces:**
- Consumes: `CSS_FILTER`, `FilterId` from `./filters.ts`; `captureSize` from `./framing.ts`.
- Produces in `src/lib/booth/capture2d.ts`:
  - `export function paintLive(canvas, video, filter, mirror): void;`
  - `export function snapshotDataUrl(video, filter, mirror, aspect): string;`
  - `export function mappaCelPass(width: number, height: number, data: Uint8ClampedArray): Uint8ClampedArray;` (pure pixel buffer transform, testable in Node without DOM `ImageData`)

- [ ] **Step 1: Write failing unit tests in `src/lib/booth/capture2d.test.ts`**

```ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mappaCelPass } from "./capture2d.ts";

function makeSolidNoisyBuffer(w: number, h: number, r: number, g: number, b: number, amp: number) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = ((x * 37 + y * 73) % 11) - 5; // deterministic small sensor noise
      buf[i] = Math.max(0, Math.min(255, r + Math.round((n / 5) * amp)));
      buf[i + 1] = Math.max(0, Math.min(255, g + Math.round((n / 5) * amp)));
      buf[i + 2] = Math.max(0, Math.min(255, b + Math.round((n / 5) * amp)));
      buf[i + 3] = 255;
    }
  }
  return buf;
}

describe("mappaCelPass (Canvas 2D fallback)", () => {
  it("flattens noisy midtone skin without triggering dark ink speckles", () => {
    const w = 24;
    const h = 24;
    const input = makeSolidNoisyBuffer(w, h, 205, 162, 138, 8);
    const out = mappaCelPass(w, h, input);
    for (let y = 3; y < h - 3; y++) {
      for (let x = 3; x < w - 3; x++) {
        const i = (y * w + x) * 4;
        const luma = 0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2];
        assert.ok(luma > 110, `unexpected dark ink speckle at (${x},${y}): luma=${luma}`);
      }
    }
  });

  it("draws crisp charcoal-indigo ink on sharp silhouette edges and cools deep shadows", () => {
    const w = 24;
    const h = 24;
    const input = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const bright = x >= 12;
        input[i] = bright ? 235 : 42;
        input[i + 1] = bright ? 230 : 42;
        input[i + 2] = bright ? 225 : 42;
        input[i + 3] = 255;
      }
    }
    const out = mappaCelPass(w, h, input);
    // Deep shadow region shifts cool (blue > red)
    const shadowIdx = (12 * w + 4) * 4;
    assert.ok(out[shadowIdx + 2] > out[shadowIdx], "deep shadows should shift cool indigo");
    // Boundary at x=11..12 gets dark ink stroke
    const edgeIdx = (12 * w + 12) * 4;
    const edgeLuma = 0.299 * out[edgeIdx] + 0.587 * out[edgeIdx + 1] + 0.114 * out[edgeIdx + 2];
    const farBrightIdx = (12 * w + 19) * 4;
    const brightLuma =
      0.299 * out[farBrightIdx] + 0.587 * out[farBrightIdx + 1] + 0.114 * out[farBrightIdx + 2];
    assert.ok(edgeLuma < brightLuma - 60, `expected dark ink line at boundary (edge=${edgeLuma}, bright=${brightLuma})`);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test src/lib/booth/capture2d.test.ts`
Expected: FAIL because `mappaCelPass` is not exported from `capture2d.ts`.

- [ ] **Step 3: Implement `mappaCelPass` and screen-blended bloom in `src/lib/booth/capture2d.ts`**

- Switch imports to `./filters.ts` and `./framing.ts`.
- Export `mappaCelPass(width: number, height: number, data: Uint8ClampedArray): Uint8ClampedArray`:
  1. Edge-preserving 4-quadrant Kuwahara-lite smoothing (radius 1–2) into a smoothed RGB buffer.
  2. Compute smoothed luminance buffer, apply 4-band sculpted cel quantization with cool indigo-plum deep shadow shift, cool slate mid-shadow shift, vibrant midtone chroma boost, and warm highlight lift.
  3. Compute Sobel edge magnitude on the smoothed luminance buffer with noise-safe threshold (`edge > 0.24`), blending deep charcoal-indigo ink `[20, 15, 28]`.
- In `drawFrame`, scale `"anime"` working canvas by the **long edge** (`Math.min(Math.max(w, h), animeLongEdge)` so both `9:16` and `16:9` get balanced resolution), run `mappaCelPass`, draw onto `ctx`, then composite a soft highlight bloom pass using a small blurred offscreen canvas drawn with `globalCompositeOperation = "screen"` (`globalAlpha = 0.26`).
- Register `src/lib/booth/capture2d.test.ts` in `package.json`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --experimental-strip-types --test src/lib/booth/capture2d.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/booth/capture2d.ts src/lib/booth/capture2d.test.ts package.json
git commit -m "feat: align Canvas 2D fallback with MAPPA Cel smoothing, grading, and bloom"
```

---

### Task 4: Orientation-Adaptive 9:16 / 16:9 Lens Framing, Portrait Overlay & Landscape Reflow (`src/components/photo-booth.tsx`, `src/styles.css`)

**Files:**
- Modify: `src/components/photo-booth.tsx:1-907`
- Modify: `src/styles.css:1-124`

**Interfaces:**
- Consumes: `FILTERS`, `CSS_FILTER`, `filterLabel`, `FrameAspect`, `FilterId`, `Shot`, `CamStatus`, `Facing` from `@/lib/booth/filters`; `aspectRatioValue`, `cameraIdealSize`, `computeFittedLensSize`, `isCompactLandscape`, `orientationAspect`, `resolveAspectOnResize` from `@/lib/booth/framing`; `BoothRenderer` from `@/lib/booth/gl`; `paintLive`, `snapshotDataUrl` from `@/lib/booth/capture2d`; `loadPrefs`, `loadShots`, `savePrefs`, `saveShots`, `CountdownLen` from `@/lib/booth/storage`.
- Produces: Complete orientation-adaptive `PhotoBooth` component and updated booth CSS tokens/classes.

- [ ] **Step 1: Add lens framing styles and utilities to `src/styles.css`**

Add clean CSS utilities for:
- `.lens-bracket` / corner L-bracket framing guides inside the optical viewfinder (using `--color-cream` / `--color-gold` at crisp low-glare opacity so they read unmistakably as a camera lens frame in both idle and live states).
- `.lens-scrim` subtle bottom gradient fade for the portrait mobile overlay controls (`linear-gradient(to top, color-mix(in srgb, var(--color-ink) 88%, transparent) 0%, color-mix(in srgb, var(--color-ink) 45%, transparent) 58%, transparent 100%)`).
- `.no-scrollbar` helper for clean horizontal filter pill scrolling on mobile.

- [ ] **Step 2: Implement orientation-adaptive 9:16 / 16:9 lens & responsive layouts in `src/components/photo-booth.tsx`**

Implement the exact behavior from §5.2 of the spec:
1. **Orientation & Aspect State:**
   - Track `{ aspect, orientation }` initialized from `orientationAspect(window.innerWidth, window.innerHeight)` (SSR-safe default `"16:9"` synced in `useEffect`) and `compactLandscape` from `isCompactLandscape(window.innerWidth, window.innerHeight)`.
   - Listen to `window` `resize`, `orientationchange`, and `matchMedia("(orientation: landscape)")` `change` events, updating via `resolveAspectOnResize(...)` so manual toggles persist across minor resizes while real orientation flips auto-sync between `"9:16"` and `"16:9"`.
   - Manual ratio toggle handler flips `aspect` (`"9:16"` ↔ `"16:9"`) without restarting the live `MediaStream`.
2. **Exact Fitted Lens Stage:**
   - Attach a `ResizeObserver` to the stage wrapper (`stageRef`) and compute `{ w, h } = computeFittedLensSize(stageWidth, stageHeight, aspect)` (accounting for `.booth-frame` padding) so `frameRef` renders at an exact `9:16` or `16:9` aspect ratio, centered inside the stage with zero clipping or flexbox overflow.
3. **Optical Lens Chrome (UI-only, never captured):**
   - Render 4 crisp corner L-brackets inside the viewfinder border (visible in idle and live states).
   - Top-left HUD pills: active filter label (`MAPPA Cel`, etc.) + interactive `9:16` / `16:9` toggle button (`aria-label="Switch lens framing to ..."`, `title`).
   - On mobile (`< lg`), top-right lens HUD renders a 1-tap countdown cycle pill (`Off` / `3s` / `5s`) and mute icon toggle button so timer and audio are always 1 tap away.
   - Position the camera facing pill (`Front camera · mirrored` / `Rear camera · not mirrored`) and toast `notice` so they never collide with the bottom portrait overlay controls.
4. **3 Responsive Layouts inside `h-dvh overflow-hidden`:**
   - **Portrait mobile (`< lg`, not `compactLandscape`) — Camera-App Overlay:** Slim single-row header (`Popbooth` + status pill, subtitle hidden on `< lg`) above a full-width dominant `9:16` lens. Inside the bottom of the lens over `.lens-scrim`: compact horizontal filter pill rail directly above the 3-action camera bar — Left: Strip thumbnail button (shows latest shot thumbnail + count badge, or `Images` icon when empty) opening the Radix Dialog **Strip sheet**; Center: primary shutter button; Right: Flip camera button.
   - **Landscape mobile (`compactLandscape` — `width > height && height <= 540 && width < 1024`) — Horizontal Camera Rail:** Single-row `h-dvh overflow-hidden` split with a minimal compact header/status indicator integrated cleanly and the large `16:9` lens dominating the left/main stage, paired with a compact right-hand camera rail (`w-36`–`w-44`) holding the Strip thumbnail button, primary shutter button, flip camera button, and a compact filter trigger button (opening a clean filter picker popover/sheet or scrollable vertical pill stack) so the `16:9` lens keeps maximum vertical room.
   - **Desktop (`lg:`):** Two-column layout with full header, centered fitted lens (`16:9` default, switchable to `9:16`), shutter row, always-visible aspect-aware Strip rail, and `w-72` controls panel with updated `MAPPA Cel` copy and distinct `"anime"` swatch (deep indigo-ink fill with gold ring).
5. **Camera Stream, Capture, Strip & Lightbox:**
   - `openCamera` requests `cameraIdealSize(aspectRef.current)` (`1280×720` or `720×1280` as `ideal`).
   - `takePhoto` passes `aspectRatioValue(aspectRef.current)` to `renderer.snapshot` / `snapshotDataUrl` and saves `aspect: aspectRef.current` on `Shot`.
   - Strip thumbnails (desktop rail & mobile Strip sheet) use uniform height (`h-16` on desktop, `h-24` in mobile Strip sheet) with width set by aspect (`aspect-[9/16]`, `aspect-[16/9]`, or `aspect-3/4` for legacy shots).
   - Mobile Strip sheet (`Dialog.Root`) shows all saved shots on this device, empty state copy, and tapping any shot opens the Lightbox dialog.
   - Lightbox dialog adapts width (`max-w-2xl` for `"16:9"`, `max-w-sm` for `"9:16"`/legacy) and constrains the image with `max-h-[70dvh] w-auto mx-auto object-contain` so neither orientation overflows the viewport.

- [ ] **Step 3: Run typecheck and unit tests**

Run: `npm run typecheck && npm test`
Expected: PASS with zero TypeScript errors and all unit tests passing.

- [ ] **Step 4: Commit**

```bash
git add src/components/photo-booth.tsx src/styles.css
git commit -m "feat: add orientation-adaptive 9:16/16:9 lens framing, portrait overlay, and landscape camera rail"
```

---

### Task 5: Full Build, Dev/Prod Smoke Checks & Visual QA

**Files:**
- Verify: running dev server (`startup.sh`), `npm run build`, `npm run preview:restart`, screenshots in `screenshots/`

**Interfaces:**
- Consumes: Complete app from Tasks 1–4.

- [ ] **Step 1: Ensure dev server is running and run parallel quality gates**

Run: `sh /home/antigravity/Kai-s-Utopian-Paradise/umbra-apple-spruce-bird/startup.sh` (or workspace `startup.sh`), then run `npm run typecheck`, `npm test`, and `npm run build`.
Expected: All three exit 0 cleanly with zero errors.

- [ ] **Step 2: Run browser smoke audit on dev and visually inspect screenshots**

Run: `node scripts/browser-smoke.mjs`
Inspect both desktop and mobile screenshots (`screenshots/app-builder-preview.png` and `screenshots/app-builder-preview-mobile.png`) to confirm visible content, exact lens framing, zero console/WebGL errors, and zero horizontal/vertical overflow.

- [ ] **Step 3: Interactive QA across all 3 viewport modes + live MAPPA Cel capture**

Using `agent-browser` (or Playwright with Chromium fake video device `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`) against `http://127.0.0.1:8080`, verify and screenshot:
1. **Desktop landscape (`1280×800`):** Defaults to `16:9` lens; selecting `MAPPA Cel`, starting live camera, taking a shot (confirming `1600×900` JPEG dimensions & clean console), toggling `16:9` → `9:16` lens manually.
2. **Mobile portrait (`390×844`):** Defaults to dominant full-width `9:16` lens with overlaid bottom filter rail + shutter bar + top-right countdown/mute HUD; taking a `9:16` shot (`900×1600`); opening the Strip sheet and lightbox with zero overflow.
3. **Mobile landscape (`844×390`):** Automatically switches to `16:9` lens with right-hand camera rail, large uncrushed `16:9` viewfinder, and zero overflow.

Inspect every captured QA screenshot visually; fix any visual or layout issues found, re-test, and commit fixes.

- [ ] **Step 4: Verify production build via `preview:restart` + smoke baseline**

Run: `npm run build && npm run preview:restart && node scripts/browser-smoke.mjs --url http://127.0.0.1:8081 --baseline screenshots/app-builder-preview.json`
Expected: Clean JSON verdict with zero console errors, no `Failed to load module script`, and no regression from dev baseline.
