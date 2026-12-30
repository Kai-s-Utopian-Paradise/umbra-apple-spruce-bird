import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { captureSize, halfResSize, MAPPA_SHADERS, mappaInkSpan, wrapShaderTime } from "./gl.ts";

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

  it("bounds shader time safely for mobile fp16 GPUs", () => {
    assert.equal(wrapShaderTime(0), 0);
    assert.equal(wrapShaderTime(12.5), 12.5);
    assert.ok(wrapShaderTime(99999.25) >= 0 && wrapShaderTime(99999.25) < 60);
    assert.ok(wrapShaderTime(-5) >= 0 && wrapShaderTime(-5) < 60);
  });

  it("keeps all MAPPA fragment shaders strictly WebGL1 / GLSL ES 1.00 and fp16-safe", () => {
    const entries = Object.entries(MAPPA_SHADERS);
    assert.equal(entries.length, 6);
    for (const [name, src] of entries) {
      assert.match(src, /precision\s+mediump\s+float\s*;/, `${name} missing mediump float`);
      assert.match(src, /gl_FragColor\s*=/, `${name} missing gl_FragColor`);
      assert.match(src, /texture2D\s*\(/, `${name} missing texture2D`);
      assert.doesNotMatch(src, /#version\s+300/, `${name} must not use GLSL 300`);
      assert.doesNotMatch(src, /\btexture\s*\(/, `${name} must use texture2D not texture()`);
    }
    assert.doesNotMatch(
      MAPPA_SHADERS.composite,
      /43758\.5453/,
      "composite grain must not use fp16-overflowing sin*43758.5453 hash",
    );
    assert.match(
      MAPPA_SHADERS.composite,
      /mod\s*\(\s*gl_FragCoord\.xy/,
      "composite grain must wrap gl_FragCoord.xy to stay within fp16 range",
    );
  });
});
