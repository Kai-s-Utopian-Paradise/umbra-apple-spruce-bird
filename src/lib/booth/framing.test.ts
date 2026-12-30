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
  shouldOverlayControlsInsideLens,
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
    assert.deepEqual(resolveAspectOnResize(manual, 1280, 720), {
      aspect: "9:16",
      orientation: "16:9",
    });
    const flippedPortrait = resolveAspectOnResize(manual, 390, 844);
    assert.deepEqual(flippedPortrait, { aspect: "9:16", orientation: "9:16" });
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

  it("only overlays controls inside the lens on portrait mobile in 9:16 mode", () => {
    assert.equal(
      shouldOverlayControlsInsideLens({ isDesktop: false, compactLandscape: false, aspect: "9:16" }),
      true,
    );
    assert.equal(
      shouldOverlayControlsInsideLens({ isDesktop: false, compactLandscape: false, aspect: "16:9" }),
      false,
    );
    assert.equal(
      shouldOverlayControlsInsideLens({ isDesktop: false, compactLandscape: true, aspect: "9:16" }),
      false,
    );
    assert.equal(
      shouldOverlayControlsInsideLens({ isDesktop: true, compactLandscape: false, aspect: "9:16" }),
      false,
    );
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
