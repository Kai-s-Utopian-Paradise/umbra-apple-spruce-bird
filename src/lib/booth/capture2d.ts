import { CSS_FILTER, type FilterId } from "./filters.ts";
import { captureSize } from "./framing.ts";

export function paintLive(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  filter: FilterId,
  mirror: boolean,
) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(2, Math.round(rect.width * dpr));
  const h = Math.max(2, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: filter === "anime" });
  if (!ctx) return;
  drawFrame(ctx, video, w, h, filter, mirror, filter === "anime" ? 480 : 0);
}

export function snapshotDataUrl(
  video: HTMLVideoElement,
  filter: FilterId,
  mirror: boolean,
  aspect: number,
): string {
  const { w, h } = captureSize(aspect);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: filter === "anime" });
  if (!ctx) throw new Error("Could not draw the photo");
  drawFrame(ctx, video, w, h, filter, mirror, filter === "anime" ? 720 : 0);
  return canvas.toDataURL("image/jpeg", 0.84);
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  w: number,
  h: number,
  filter: FilterId,
  mirror: boolean,
  animeLongEdge: number,
) {
  if (filter === "anime" && animeLongEdge > 0) {
    const longSide = Math.max(w, h);
    const scale = Math.min(1, animeLongEdge / longSide);
    const sw = Math.max(2, Math.round(w * scale));
    const sh = Math.max(2, Math.round(h * scale));
    const small = document.createElement("canvas");
    small.width = sw;
    small.height = sh;
    const sctx = small.getContext("2d", { willReadFrequently: true });
    if (!sctx) return;
    blitCover(sctx, video, sw, sh, mirror);
    const frame = sctx.getImageData(0, 0, sw, sh);
    mappaCelPass(sw, sh, frame.data, frame.data);
    sctx.putImageData(frame, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(small, 0, 0, w, h);
    compositeBloom(ctx, small, w, h);
    return;
  }

  ctx.save();
  ctx.filter = CSS_FILTER[filter];
  blitCover(ctx, video, w, h, mirror);
  ctx.restore();
}

function compositeBloom(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  w: number,
  h: number,
) {
  const bw = Math.max(2, Math.round(source.width / 3));
  const bh = Math.max(2, Math.round(source.height / 3));
  const bloom = document.createElement("canvas");
  bloom.width = bw;
  bloom.height = bh;
  const bctx = bloom.getContext("2d");
  if (!bctx) return;
  bctx.filter = "brightness(1.1) contrast(1.45) blur(4px)";
  bctx.drawImage(source, 0, 0, bw, bh);
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.26;
  ctx.drawImage(bloom, 0, 0, w, h);
  ctx.restore();
}

function blitCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  w: number,
  h: number,
  mirror: boolean,
) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (vw < 2 || vh < 2) return;
  const videoAspect = vw / vh;
  const canvasAspect = w / h;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (videoAspect > canvasAspect) {
    sw = vh * canvasAspect;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / canvasAspect;
    sy = (vh - sh) / 2;
  }
  ctx.save();
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
  ctx.restore();
}

export function mappaCelPass(
  width: number,
  height: number,
  data: Uint8ClampedArray,
  target?: Uint8ClampedArray,
): Uint8ClampedArray {
  const count = width * height;
  const smoothR = new Float32Array(count);
  const smoothG = new Float32Array(count);
  const smoothB = new Float32Array(count);
  const luma = new Float32Array(count);

  // Pass 1: Edge-preserving 4-quadrant Kuwahara-lite smoothing (radius 1, zero per-pixel allocs)
  for (let y = 0; y < height; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < height ? y + 1 : height - 1;
    const rowYm1 = ym1 * width;
    const rowY = y * width;
    const rowYp1 = yp1 * width;

    for (let x = 0; x < width; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < width ? x + 1 : width - 1;
      const p = rowY + x;

      const iTL = (rowYm1 + xm1) * 4;
      const iT = (rowYm1 + x) * 4;
      const iTR = (rowYm1 + xp1) * 4;
      const iL = (rowY + xm1) * 4;
      const iC = p * 4;
      const iR = (rowY + xp1) * 4;
      const iBL = (rowYp1 + xm1) * 4;
      const iB = (rowYp1 + x) * 4;
      const iBR = (rowYp1 + xp1) * 4;

      // Quadrant 0: top-left (iTL, iT, iL, iC)
      let mr = (data[iTL] + data[iT] + data[iL] + data[iC]) * 0.25;
      let mg = (data[iTL + 1] + data[iT + 1] + data[iL + 1] + data[iC + 1]) * 0.25;
      let mb = (data[iTL + 2] + data[iT + 2] + data[iL + 2] + data[iC + 2]) * 0.25;
      let bestVar =
        0.299 *
          ((data[iTL] - mr) ** 2 +
            (data[iT] - mr) ** 2 +
            (data[iL] - mr) ** 2 +
            (data[iC] - mr) ** 2) +
        0.587 *
          ((data[iTL + 1] - mg) ** 2 +
            (data[iT + 1] - mg) ** 2 +
            (data[iL + 1] - mg) ** 2 +
            (data[iC + 1] - mg) ** 2) +
        0.114 *
          ((data[iTL + 2] - mb) ** 2 +
            (data[iT + 2] - mb) ** 2 +
            (data[iL + 2] - mb) ** 2 +
            (data[iC + 2] - mb) ** 2);
      let bestR = mr;
      let bestG = mg;
      let bestB = mb;

      // Quadrant 1: top-right (iT, iTR, iC, iR)
      mr = (data[iT] + data[iTR] + data[iC] + data[iR]) * 0.25;
      mg = (data[iT + 1] + data[iTR + 1] + data[iC + 1] + data[iR + 1]) * 0.25;
      mb = (data[iT + 2] + data[iTR + 2] + data[iC + 2] + data[iR + 2]) * 0.25;
      let v =
        0.299 *
          ((data[iT] - mr) ** 2 +
            (data[iTR] - mr) ** 2 +
            (data[iC] - mr) ** 2 +
            (data[iR] - mr) ** 2) +
        0.587 *
          ((data[iT + 1] - mg) ** 2 +
            (data[iTR + 1] - mg) ** 2 +
            (data[iC + 1] - mg) ** 2 +
            (data[iR + 1] - mg) ** 2) +
        0.114 *
          ((data[iT + 2] - mb) ** 2 +
            (data[iTR + 2] - mb) ** 2 +
            (data[iC + 2] - mb) ** 2 +
            (data[iR + 2] - mb) ** 2);
      if (v < bestVar) {
        bestVar = v;
        bestR = mr;
        bestG = mg;
        bestB = mb;
      }

      // Quadrant 2: bottom-left (iL, iC, iBL, iB)
      mr = (data[iL] + data[iC] + data[iBL] + data[iB]) * 0.25;
      mg = (data[iL + 1] + data[iC + 1] + data[iBL + 1] + data[iB + 1]) * 0.25;
      mb = (data[iL + 2] + data[iC + 2] + data[iBL + 2] + data[iB + 2]) * 0.25;
      v =
        0.299 *
          ((data[iL] - mr) ** 2 +
            (data[iC] - mr) ** 2 +
            (data[iBL] - mr) ** 2 +
            (data[iB] - mr) ** 2) +
        0.587 *
          ((data[iL + 1] - mg) ** 2 +
            (data[iC + 1] - mg) ** 2 +
            (data[iBL + 1] - mg) ** 2 +
            (data[iB + 1] - mg) ** 2) +
        0.114 *
          ((data[iL + 2] - mb) ** 2 +
            (data[iC + 2] - mb) ** 2 +
            (data[iBL + 2] - mb) ** 2 +
            (data[iB + 2] - mb) ** 2);
      if (v < bestVar) {
        bestVar = v;
        bestR = mr;
        bestG = mg;
        bestB = mb;
      }

      // Quadrant 3: bottom-right (iC, iR, iB, iBR)
      mr = (data[iC] + data[iR] + data[iB] + data[iBR]) * 0.25;
      mg = (data[iC + 1] + data[iR + 1] + data[iB + 1] + data[iBR + 1]) * 0.25;
      mb = (data[iC + 2] + data[iR + 2] + data[iB + 2] + data[iBR + 2]) * 0.25;
      v =
        0.299 *
          ((data[iC] - mr) ** 2 +
            (data[iR] - mr) ** 2 +
            (data[iB] - mr) ** 2 +
            (data[iBR] - mr) ** 2) +
        0.587 *
          ((data[iC + 1] - mg) ** 2 +
            (data[iR + 1] - mg) ** 2 +
            (data[iB + 1] - mg) ** 2 +
            (data[iBR + 1] - mg) ** 2) +
        0.114 *
          ((data[iC + 2] - mb) ** 2 +
            (data[iR + 2] - mb) ** 2 +
            (data[iB + 2] - mb) ** 2 +
            (data[iBR + 2] - mb) ** 2);
      if (v < bestVar) {
        bestR = mr;
        bestG = mg;
        bestB = mb;
      }

      smoothR[p] = bestR / 255;
      smoothG[p] = bestG / 255;
      smoothB[p] = bestB / 255;
      luma[p] = 0.299 * smoothR[p] + 0.587 * smoothG[p] + 0.114 * smoothB[p];
    }
  }

  // Pass 2: 4-band sculpted MAPPA cel shading + cool/warm grade + charcoal-indigo Sobel ink
  const out = target ?? new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 4;
      const sr = smoothR[p];
      const sg = smoothG[p];
      const sb = smoothB[p];
      const l = luma[p];

      const lc = clamp01((l - 0.48) * 1.18 + 0.5);
      const s1 = smoothstep(0.19, 0.25, lc);
      const s2 = smoothstep(0.45, 0.51, lc);
      const s3 = smoothstep(0.74, 0.81, lc);
      const qLuma = 0.13 + 0.23 * s1 + 0.29 * s2 + 0.27 * s3;

      const scale = Math.min(qLuma / Math.max(l, 0.045), 2.15);
      const satBoost = mix(1.26, 1.06, s3);
      let r = clamp01(mix(qLuma, sr * scale, satBoost));
      let g = clamp01(mix(qLuma, sg * scale, satBoost));
      let b = clamp01(mix(qLuma, sb * scale, satBoost));

      const deepShadow = 1 - s1;
      const midShadow = s1 * (1 - s2);
      r = mix(r, 0.11, deepShadow * 0.42);
      g = mix(g, 0.09, deepShadow * 0.42);
      b = mix(b, 0.2, deepShadow * 0.42);

      const midW = midShadow * 0.52 * 0.32;
      r = mix(r, 0.18, midW);
      g = mix(g, 0.2, midW);
      b = mix(b, 0.3, midW);

      const hiW = s3 * 0.65 * 0.28;
      r = mix(r, 1.0, hiW);
      g = mix(g, 0.96, hiW);
      b = mix(b, 0.87, hiW);

      let line = 0;
      if (x > 0 && y > 0 && x < width - 1 && y < height - 1) {
        const tl = luma[p - width - 1];
        const t = luma[p - width];
        const tr = luma[p - width + 1];
        const ml = luma[p - 1];
        const mr = luma[p + 1];
        const bl = luma[p + width - 1];
        const bm = luma[p + width];
        const br = luma[p + width + 1];
        const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
        const gy = -tl - 2 * t - tr + bl + 2 * bm + br;
        const edge = Math.hypot(gx, gy) * 0.86;
        const mean8 = (tl + t + tr + ml + mr + bl + bm + br) * 0.125;
        const valley = Math.max(0, mean8 - l) * 1.15;
        const inkRaw = (edge + valley) * mix(1.0, 0.72, s3);
        line = smoothstep(0.24, 0.56, inkRaw);
      }

      out[i] = clamp255(Math.round((r * (1 - line) + 0.08 * line) * 255));
      out[i + 1] = clamp255(Math.round((g * (1 - line) + 0.06 * line) * 255));
      out[i + 2] = clamp255(Math.round((b * (1 - line) + 0.11 * line) * 255));
      out[i + 3] = 255;
    }
  }

  return out;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clamp255(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value;
}
