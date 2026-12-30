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
