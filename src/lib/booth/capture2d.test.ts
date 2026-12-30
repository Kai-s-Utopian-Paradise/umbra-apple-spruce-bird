import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mappaCelPass } from "./capture2d.ts";

function makeSolidNoisyBuffer(w: number, h: number, r: number, g: number, b: number, amp: number) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = ((x * 37 + y * 73) % 11) - 5;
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
    const shadowIdx = (12 * w + 4) * 4;
    assert.ok(out[shadowIdx + 2] > out[shadowIdx], "deep shadows should shift cool indigo");
    const edgeIdx = (12 * w + 12) * 4;
    const edgeLuma = 0.299 * out[edgeIdx] + 0.587 * out[edgeIdx + 1] + 0.114 * out[edgeIdx + 2];
    const farBrightIdx = (12 * w + 19) * 4;
    const brightLuma =
      0.299 * out[farBrightIdx] + 0.587 * out[farBrightIdx + 1] + 0.114 * out[farBrightIdx + 2];
    assert.ok(
      edgeLuma < brightLuma - 60,
      `expected dark ink line at boundary (edge=${edgeLuma}, bright=${brightLuma})`,
    );
  });

  it("writes directly into a caller-supplied output buffer without extra copies", () => {
    const w = 16;
    const h = 16;
    const input = makeSolidNoisyBuffer(w, h, 180, 140, 120, 6);
    const allocated = mappaCelPass(w, h, input);
    const target = new Uint8ClampedArray(input.length);
    const returned = mappaCelPass(w, h, input, target);
    assert.equal(returned, target);
    assert.deepEqual(target, allocated);
  });
});
