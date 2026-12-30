import type { FrameAspect } from "./filters.ts";

export function aspectRatioValue(aspect: FrameAspect): number {
  return aspect === "16:9" ? 16 / 9 : 9 / 16;
}

export function orientationAspect(width: number, height: number): FrameAspect {
  return width > height ? "16:9" : "9:16";
}

export function resolveAspectOnResize(
  prev: { aspect: FrameAspect; orientation: FrameAspect },
  width: number,
  height: number,
): { aspect: FrameAspect; orientation: FrameAspect } {
  const nextOrientation = orientationAspect(width, height);
  if (nextOrientation !== prev.orientation) {
    return { aspect: nextOrientation, orientation: nextOrientation };
  }
  return prev;
}

export function computeFittedLensSize(
  stageWidth: number,
  stageHeight: number,
  aspect: FrameAspect,
): { w: number; h: number } {
  if (!Number.isFinite(stageWidth) || !Number.isFinite(stageHeight) || stageWidth <= 0 || stageHeight <= 0) {
    return aspect === "16:9" ? { w: 320, h: 180 } : { w: 180, h: 320 };
  }
  const ratio = aspectRatioValue(aspect);
  const stageRatio = stageWidth / stageHeight;
  let w: number;
  let h: number;
  if (stageRatio > ratio) {
    h = stageHeight;
    w = h * ratio;
  } else {
    w = stageWidth;
    h = w / ratio;
  }
  return {
    w: Math.max(2, Math.round(w)),
    h: Math.max(2, Math.round(h)),
  };
}

export function cameraIdealSize(aspect: FrameAspect): { width: number; height: number } {
  return aspect === "16:9" ? { width: 1280, height: 720 } : { width: 720, height: 1280 };
}

export function captureSize(aspect: number): { w: number; h: number } {
  const safe = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 9 / 16;
  const longEdge = 1600;
  if (safe >= 1) {
    const w = longEdge;
    const h = Math.round(longEdge / safe);
    return { w: Math.max(2, w), h: Math.max(2, h) };
  }
  const h = longEdge;
  const w = Math.round(longEdge * safe);
  return { w: Math.max(2, w), h: Math.max(2, h) };
}

export function isCompactLandscape(width: number, height: number): boolean {
  return width > height && height <= 540 && width < 1024;
}

export function shouldOverlayControlsInsideLens(params: {
  isDesktop: boolean;
  compactLandscape: boolean;
  aspect: FrameAspect;
}): boolean {
  return !params.isDesktop && !params.compactLandscape && params.aspect === "9:16";
}
