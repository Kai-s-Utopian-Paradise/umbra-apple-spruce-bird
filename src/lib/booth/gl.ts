import { FILTER_INDEX, type FilterId } from "./filters.ts";
import { captureSize } from "./framing.ts";

export { captureSize };

const VERT = `
attribute vec2 aPos;
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_BASE = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uCover;
uniform float uFilter;
uniform float uMirror;
uniform float uTime;

vec2 toTex(vec2 uv) {
  vec2 c = (uv - 0.5) * uCover + 0.5;
  if (uMirror > 0.5) c.x = 1.0 - c.x;
  return clamp(c, 0.0, 1.0);
}

vec3 sampleAt(vec2 uv) {
  return texture2D(uTex, toTex(uv)).rgb;
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  vec3 src = sampleAt(vUv);
  vec3 col = src;

  if (uFilter < 0.5) {
    col = src;
  } else if (uFilter < 1.5) {
    col = pow(max(src, 0.0), vec3(0.92));
    col.r *= 1.08;
    col.g *= 1.02;
    col.b *= 0.86;
    float l = luma(col);
    col = mix(vec3(l), col, 1.12);
    vec2 p = vUv * 2.0 - 1.0;
    float vig = smoothstep(1.22, 0.28, length(p));
    col *= mix(0.7, 1.0, vig);
    float n = fract(sin(dot(gl_FragCoord.xy + uTime * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
    col += (n - 0.5) * 0.045;
  } else if (uFilter < 2.5) {
    col = src * 1.14 + 0.05;
    col.r *= 0.9;
    col.g *= 0.98;
    col.b *= 1.12;
    float l = luma(col);
    col = mix(vec3(l), col, 0.82);
    vec2 p = vUv * 2.0 - 1.0;
    float vig = smoothstep(1.3, 0.15, length(p));
    col = mix(col, vec3(0.78, 0.86, 0.95), (1.0 - vig) * 0.22);
  } else if (uFilter < 3.5) {
    float l = luma(src);
    l = smoothstep(0.06, 0.94, l);
    col = vec3(pow(l, 0.88));
  } else {
    col = (src - 0.5) * 1.22 + 0.5;
    float l = luma(col);
    col = mix(vec3(l), col, 1.55);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export const MAPPA_SHADERS = {
  kuwahara: `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uCover;
uniform vec2 uTexel;
uniform float uMirror;

vec2 toTex(vec2 uv) {
  vec2 c = (uv - 0.5) * uCover + 0.5;
  if (uMirror > 0.5) c.x = 1.0 - c.x;
  return clamp(c, 0.001, 0.999);
}

vec3 sampleSrc(vec2 offset) {
  return texture2D(uTex, toTex(vUv + offset * uTexel)).rgb;
}

void main() {
  vec3 m0 = vec3(0.0);
  vec3 s0 = vec3(0.0);
  vec3 m1 = vec3(0.0);
  vec3 s1 = vec3(0.0);
  vec3 m2 = vec3(0.0);
  vec3 s2 = vec3(0.0);
  vec3 m3 = vec3(0.0);
  vec3 s3 = vec3(0.0);

  for (int y = -2; y <= 0; y++) {
    for (int x = -2; x <= 0; x++) {
      vec3 c = sampleSrc(vec2(float(x), float(y)));
      m0 += c;
      s0 += c * c;
    }
  }
  for (int y = -2; y <= 0; y++) {
    for (int x = 0; x <= 2; x++) {
      vec3 c = sampleSrc(vec2(float(x), float(y)));
      m1 += c;
      s1 += c * c;
    }
  }
  for (int y = 0; y <= 2; y++) {
    for (int x = -2; x <= 0; x++) {
      vec3 c = sampleSrc(vec2(float(x), float(y)));
      m2 += c;
      s2 += c * c;
    }
  }
  for (int y = 0; y <= 2; y++) {
    for (int x = 0; x <= 2; x++) {
      vec3 c = sampleSrc(vec2(float(x), float(y)));
      m3 += c;
      s3 += c * c;
    }
  }

  float inv = 1.0 / 9.0;
  m0 *= inv;
  m1 *= inv;
  m2 *= inv;
  m3 *= inv;

  vec3 lw = vec3(0.299, 0.587, 0.114);
  float v0 = dot(max(s0 * inv - m0 * m0, 0.0), lw);
  float v1 = dot(max(s1 * inv - m1 * m1, 0.0), lw);
  float v2 = dot(max(s2 * inv - m2 * m2, 0.0), lw);
  float v3 = dot(max(s3 * inv - m3 * m3, 0.0), lw);

  vec3 best = m0;
  float minV = v0;
  if (v1 < minV) {
    minV = v1;
    best = m1;
  }
  if (v2 < minV) {
    minV = v2;
    best = m2;
  }
  if (v3 < minV) {
    best = m3;
  }

  gl_FragColor = vec4(clamp(best, 0.0, 1.0), 1.0);
}
`,

  celInk: `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  vec3 c = texture2D(uTex, vUv).rgb;
  float l = luma(c);
  float lc = clamp((l - 0.48) * 1.18 + 0.5, 0.0, 1.0);

  float s1 = smoothstep(0.19, 0.25, lc);
  float s2 = smoothstep(0.45, 0.51, lc);
  float s3 = smoothstep(0.74, 0.81, lc);
  float qLuma = 0.13 + 0.23 * s1 + 0.29 * s2 + 0.27 * s3;

  float scale = min(qLuma / max(l, 0.045), 2.15);
  vec3 lit = c * scale;
  float satBoost = mix(1.26, 1.06, s3);
  vec3 cel = clamp(mix(vec3(qLuma), lit, satBoost), 0.0, 1.0);

  // MAPPA cool indigo/slate shadows + warm sunlit highlights
  float deepShadow = 1.0 - s1;
  float midShadow = s1 * (1.0 - s2);
  cel = mix(cel, vec3(0.11, 0.09, 0.20), deepShadow * 0.42);
  cel = mix(cel, mix(cel, vec3(0.18, 0.20, 0.30), 0.32), midShadow * 0.52);
  cel = mix(cel, mix(cel, vec3(1.0, 0.96, 0.87), 0.28), s3 * 0.65);

  vec3 cTL = texture2D(uTex, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
  vec3 cT = texture2D(uTex, vUv + vec2(0.0, uTexel.y)).rgb;
  vec3 cTR = texture2D(uTex, vUv + vec2(uTexel.x, uTexel.y)).rgb;
  vec3 cML = texture2D(uTex, vUv + vec2(-uTexel.x, 0.0)).rgb;
  vec3 cMR = texture2D(uTex, vUv + vec2(uTexel.x, 0.0)).rgb;
  vec3 cBL = texture2D(uTex, vUv + vec2(-uTexel.x, -uTexel.y)).rgb;
  vec3 cB = texture2D(uTex, vUv + vec2(0.0, -uTexel.y)).rgb;
  vec3 cBR = texture2D(uTex, vUv + vec2(uTexel.x, -uTexel.y)).rgb;

  float tl = luma(cTL);
  float t = luma(cT);
  float tr = luma(cTR);
  float ml = luma(cML);
  float mr = luma(cMR);
  float bl = luma(cBL);
  float b = luma(cB);
  float br = luma(cBR);

  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
  float edge = length(vec2(gx, gy));
  float chromaEdge = length(cMR - cML) + length(cT - cB);
  float mean8 = (tl + t + tr + ml + mr + bl + b + br) * 0.125;
  float valley = max(0.0, mean8 - l);

  float inkRaw = edge * 0.86 + chromaEdge * 0.24 + valley * 1.15;
  inkRaw *= mix(1.0, 0.72, s3);
  float line = smoothstep(0.24, 0.56, inkRaw);

  vec3 inkColor = vec3(0.08, 0.06, 0.11);
  vec3 outCol = mix(cel, inkColor, line);
  gl_FragColor = vec4(clamp(outCol, 0.0, 1.0), 1.0);
}
`,

  bloomH: `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec3 extractHi(vec2 uv) {
  vec3 c = texture2D(uTex, clamp(uv, 0.001, 0.999)).rgb;
  float m = smoothstep(0.68, 0.96, luma(c));
  return c * vec3(1.04, 0.99, 0.94) * m;
}

void main() {
  vec2 stepUv = vec2(uTexel.x * 1.6, 0.0);
  vec3 acc = extractHi(vUv) * 0.204164;
  acc += extractHi(vUv + stepUv * 1.0) * 0.180174;
  acc += extractHi(vUv - stepUv * 1.0) * 0.180174;
  acc += extractHi(vUv + stepUv * 2.0) * 0.123832;
  acc += extractHi(vUv - stepUv * 2.0) * 0.123832;
  acc += extractHi(vUv + stepUv * 3.0) * 0.066282;
  acc += extractHi(vUv - stepUv * 3.0) * 0.066282;
  acc += extractHi(vUv + stepUv * 4.0) * 0.027630;
  acc += extractHi(vUv - stepUv * 4.0) * 0.027630;
  gl_FragColor = vec4(clamp(acc, 0.0, 1.0), 1.0);
}
`,

  bloomV: `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;

vec3 sampleBlur(vec2 uv) {
  return texture2D(uTex, clamp(uv, 0.001, 0.999)).rgb;
}

void main() {
  vec2 stepUv = vec2(0.0, uTexel.y * 1.6);
  vec3 acc = sampleBlur(vUv) * 0.204164;
  acc += sampleBlur(vUv + stepUv * 1.0) * 0.180174;
  acc += sampleBlur(vUv - stepUv * 1.0) * 0.180174;
  acc += sampleBlur(vUv + stepUv * 2.0) * 0.123832;
  acc += sampleBlur(vUv - stepUv * 2.0) * 0.123832;
  acc += sampleBlur(vUv + stepUv * 3.0) * 0.066282;
  acc += sampleBlur(vUv - stepUv * 3.0) * 0.066282;
  acc += sampleBlur(vUv + stepUv * 4.0) * 0.027630;
  acc += sampleBlur(vUv - stepUv * 4.0) * 0.027630;
  gl_FragColor = vec4(clamp(acc, 0.0, 1.0), 1.0);
}
`,

  composite: `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uBloom;
uniform vec2 uTexel;
uniform float uTime;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = dot(p, p);
  vec2 fringe = p * uTexel * r2 * 1.4;

  float r = texture2D(uTex, clamp(vUv + fringe, 0.001, 0.999)).r;
  float g = texture2D(uTex, vUv).g;
  float b = texture2D(uTex, clamp(vUv - fringe, 0.001, 0.999)).b;
  vec3 cel = vec3(r, g, b);

  vec3 bloom = texture2D(uBloom, vUv).rgb;
  vec3 col = 1.0 - (1.0 - cel) * (1.0 - bloom * 0.44);

  float vig = smoothstep(1.42, 0.36, length(p));
  col *= mix(0.84, 1.0, vig);

  vec2 seed = mod(gl_FragCoord.xy, 128.0) + mod(floor(uTime * 12.0), 64.0) * 1.37;
  vec3 p3 = fract(vec3(seed.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 19.19);
  vec3 q = fract(p3);
  float n = fract((q.x + q.y) * q.z + dot(q, vec3(0.37, 0.53, 0.71)));
  col += (n - 0.5) * 0.018;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,

  fallbackSingle: `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uCover;
uniform vec2 uTexel;
uniform float uMirror;

vec2 toTex(vec2 uv) {
  vec2 c = (uv - 0.5) * uCover + 0.5;
  if (uMirror > 0.5) c.x = 1.0 - c.x;
  return clamp(c, 0.001, 0.999);
}

vec3 sampleAt(vec2 uv) {
  return texture2D(uTex, toTex(uv)).rgb;
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  vec3 src = sampleAt(vUv);
  float l = luma(src);
  float lc = clamp((l - 0.48) * 1.18 + 0.5, 0.0, 1.0);
  float s1 = smoothstep(0.19, 0.25, lc);
  float s2 = smoothstep(0.45, 0.51, lc);
  float s3 = smoothstep(0.74, 0.81, lc);
  float qLuma = 0.13 + 0.23 * s1 + 0.29 * s2 + 0.27 * s3;
  vec3 cel = clamp(mix(vec3(qLuma), src * min(qLuma / max(l, 0.045), 2.15), 1.24), 0.0, 1.0);
  cel = mix(cel, vec3(0.11, 0.09, 0.20), (1.0 - s1) * 0.42);
  cel = mix(cel, mix(cel, vec3(1.0, 0.96, 0.87), 0.28), s3 * 0.65);

  float tl = luma(sampleAt(vUv + vec2(-uTexel.x, uTexel.y)));
  float t = luma(sampleAt(vUv + vec2(0.0, uTexel.y)));
  float tr = luma(sampleAt(vUv + vec2(uTexel.x, uTexel.y)));
  float ml = luma(sampleAt(vUv + vec2(-uTexel.x, 0.0)));
  float mr = luma(sampleAt(vUv + vec2(uTexel.x, 0.0)));
  float bl = luma(sampleAt(vUv + vec2(-uTexel.x, -uTexel.y)));
  float b = luma(sampleAt(vUv + vec2(0.0, -uTexel.y)));
  float br = luma(sampleAt(vUv + vec2(uTexel.x, -uTexel.y)));
  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
  float line = smoothstep(0.24, 0.56, length(vec2(gx, gy)) * 0.9);
  vec3 col = mix(cel, vec3(0.08, 0.06, 0.11), line);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
} as const;

export function halfResSize(width: number, height: number): { w: number; h: number } {
  return {
    w: Math.max(2, Math.ceil(width / 2)),
    h: Math.max(2, Math.ceil(height / 2)),
  };
}

export function mappaInkSpan(width: number, height: number): number {
  return Math.max(1.0, Math.min(width, height) / 420);
}

export function wrapShaderTime(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  const wrapped = seconds % 60;
  return wrapped < 0 ? wrapped + 60 : wrapped;
}

type GL = WebGLRenderingContext;

type FBO = {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
  complete: boolean;
};

type MappaPrograms = {
  kuwahara: {
    program: WebGLProgram;
    tex: WebGLUniformLocation | null;
    cover: WebGLUniformLocation | null;
    texel: WebGLUniformLocation | null;
    mirror: WebGLUniformLocation | null;
  };
  celInk: {
    program: WebGLProgram;
    tex: WebGLUniformLocation | null;
    texel: WebGLUniformLocation | null;
  };
  bloomH: {
    program: WebGLProgram;
    tex: WebGLUniformLocation | null;
    texel: WebGLUniformLocation | null;
  };
  bloomV: {
    program: WebGLProgram;
    tex: WebGLUniformLocation | null;
    texel: WebGLUniformLocation | null;
  };
  composite: {
    program: WebGLProgram;
    tex: WebGLUniformLocation | null;
    bloom: WebGLUniformLocation | null;
    texel: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
  };
};

type FallbackProgram = {
  program: WebGLProgram;
  tex: WebGLUniformLocation | null;
  cover: WebGLUniformLocation | null;
  texel: WebGLUniformLocation | null;
  mirror: WebGLUniformLocation | null;
};

class GLPipe {
  readonly gl: GL;
  private baseProgram: WebGLProgram;
  private baseLoc: {
    tex: WebGLUniformLocation | null;
    cover: WebGLUniformLocation | null;
    filter: WebGLUniformLocation | null;
    mirror: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
  };
  private mappa: MappaPrograms | null;
  private fallback: FallbackProgram | null;
  private smoothFbo: FBO | null = null;
  private celFbo: FBO | null = null;
  private bloomFboA: FBO | null = null;
  private bloomFboB: FBO | null = null;
  private tex: WebGLTexture;
  private buf: WebGLBuffer;

  private constructor(
    gl: GL,
    baseProgram: WebGLProgram,
    mappa: MappaPrograms | null,
    fallback: FallbackProgram | null,
    tex: WebGLTexture,
    buf: WebGLBuffer,
  ) {
    this.gl = gl;
    this.baseProgram = baseProgram;
    this.mappa = mappa;
    this.fallback = fallback;
    this.tex = tex;
    this.buf = buf;
    this.baseLoc = {
      tex: gl.getUniformLocation(baseProgram, "uTex"),
      cover: gl.getUniformLocation(baseProgram, "uCover"),
      filter: gl.getUniformLocation(baseProgram, "uFilter"),
      mirror: gl.getUniformLocation(baseProgram, "uMirror"),
      time: gl.getUniformLocation(baseProgram, "uTime"),
    };
  }

  static tryCreate(canvas: HTMLCanvasElement, preserve: boolean): GLPipe | null {
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: preserve,
    });
    if (!gl) return null;
    const baseProgram = buildProgram(gl, VERT, FRAG_BASE);
    if (!baseProgram) return null;
    const tex = gl.createTexture();
    const buf = gl.createBuffer();
    if (!tex || !buf) {
      gl.deleteProgram(baseProgram);
      return null;
    }

    configureTexture(gl, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255]),
    );

    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, 1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const mappa = buildMappaPrograms(gl);
    const fallbackProg = buildProgram(gl, VERT, MAPPA_SHADERS.fallbackSingle);
    const fallback = fallbackProg
      ? {
          program: fallbackProg,
          tex: gl.getUniformLocation(fallbackProg, "uTex"),
          cover: gl.getUniformLocation(fallbackProg, "uCover"),
          texel: gl.getUniformLocation(fallbackProg, "uTexel"),
          mirror: gl.getUniformLocation(fallbackProg, "uMirror"),
        }
      : null;

    return new GLPipe(gl, baseProgram, mappa, fallback, tex, buf);
  }

  private bindQuad() {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
  }

  private ensureMappaFbos(w: number, h: number): boolean {
    const { gl } = this;
    const half = halfResSize(w, h);
    this.smoothFbo = ensureFboSize(gl, this.smoothFbo, w, h);
    this.celFbo = ensureFboSize(gl, this.celFbo, w, h);
    this.bloomFboA = ensureFboSize(gl, this.bloomFboA, half.w, half.h);
    this.bloomFboB = ensureFboSize(gl, this.bloomFboB, half.w, half.h);
    return Boolean(
      this.smoothFbo?.complete &&
        this.celFbo?.complete &&
        this.bloomFboA?.complete &&
        this.bloomFboB?.complete,
    );
  }

  private drawMappaFallback(
    w: number,
    h: number,
    cover: [number, number],
    mirror: boolean,
  ) {
    const { gl, fallback } = this;
    if (!fallback) return;
    const span = mappaInkSpan(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(fallback.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(fallback.tex, 0);
    gl.uniform2f(fallback.cover, cover[0], cover[1]);
    gl.uniform2f(fallback.texel, span / w, span / h);
    gl.uniform1f(fallback.mirror, mirror ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawMappa(
    w: number,
    h: number,
    cover: [number, number],
    mirror: boolean,
    time: number,
  ) {
    const { gl, mappa } = this;
    if (!mappa || !this.ensureMappaFbos(w, h)) {
      this.drawMappaFallback(w, h, cover, mirror);
      return;
    }

    const smoothFbo = this.smoothFbo!;
    const celFbo = this.celFbo!;
    const bloomFboA = this.bloomFboA!;
    const bloomFboB = this.bloomFboB!;
    const span = mappaInkSpan(w, h);
    const smoothSpan = Math.max(0.85, span * 0.85);

    // Pass 1: Edge-preserving Kuwahara paint smoothing (uTex -> smoothFbo)
    gl.bindFramebuffer(gl.FRAMEBUFFER, smoothFbo.framebuffer);
    gl.viewport(0, 0, w, h);
    gl.useProgram(mappa.kuwahara.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(mappa.kuwahara.tex, 0);
    gl.uniform2f(mappa.kuwahara.cover, cover[0], cover[1]);
    gl.uniform2f(mappa.kuwahara.texel, smoothSpan / w, smoothSpan / h);
    gl.uniform1f(mappa.kuwahara.mirror, mirror ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Pass 2: 4-band sculpted MAPPA cel shading + clean charcoal-indigo ink (smoothFbo -> celFbo)
    gl.bindFramebuffer(gl.FRAMEBUFFER, celFbo.framebuffer);
    gl.viewport(0, 0, w, h);
    gl.useProgram(mappa.celInk.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, smoothFbo.texture);
    gl.uniform1i(mappa.celInk.tex, 0);
    gl.uniform2f(mappa.celInk.texel, span / w, span / h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Pass 3a: Highlight extraction + horizontal Gaussian bloom (celFbo -> bloomFboA)
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFboA.framebuffer);
    gl.viewport(0, 0, bloomFboA.width, bloomFboA.height);
    gl.useProgram(mappa.bloomH.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, celFbo.texture);
    gl.uniform1i(mappa.bloomH.tex, 0);
    gl.uniform2f(mappa.bloomH.texel, 1 / bloomFboA.width, 1 / bloomFboA.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Pass 3b: Vertical Gaussian bloom (bloomFboA -> bloomFboB)
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFboB.framebuffer);
    gl.viewport(0, 0, bloomFboB.width, bloomFboB.height);
    gl.useProgram(mappa.bloomV.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bloomFboA.texture);
    gl.uniform1i(mappa.bloomV.tex, 0);
    gl.uniform2f(mappa.bloomV.texel, 1 / bloomFboB.width, 1 / bloomFboB.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Pass 4: Anime "satsuei" compositing output (celFbo + bloomFboB -> screen)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(mappa.composite.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, celFbo.texture);
    gl.uniform1i(mappa.composite.tex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomFboB.texture);
    gl.uniform1i(mappa.composite.bloom, 1);
    gl.uniform2f(mappa.composite.texel, span / w, span / h);
    gl.uniform1f(mappa.composite.time, time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
  }

  draw(video: HTMLVideoElement, filter: FilterId, mirror: boolean, time: number) {
    const { gl } = this;
    const canvas = gl.canvas as HTMLCanvasElement;
    if (canvas.width < 2 || canvas.height < 2 || video.videoWidth < 2) return;

    this.bindQuad();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

    const cover = coverScale(video.videoWidth, video.videoHeight, canvas.width, canvas.height);

    if (filter === "anime") {
      this.drawMappa(canvas.width, canvas.height, cover, mirror, time);
      return;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(this.baseProgram);
    gl.uniform1i(this.baseLoc.tex, 0);
    gl.uniform2f(this.baseLoc.cover, cover[0], cover[1]);
    gl.uniform1f(this.baseLoc.filter, FILTER_INDEX[filter]);
    gl.uniform1f(this.baseLoc.mirror, mirror ? 1 : 0);
    gl.uniform1f(this.baseLoc.time, time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose() {
    const { gl } = this;
    disposeFbo(gl, this.smoothFbo);
    disposeFbo(gl, this.celFbo);
    disposeFbo(gl, this.bloomFboA);
    disposeFbo(gl, this.bloomFboB);
    this.smoothFbo = null;
    this.celFbo = null;
    this.bloomFboA = null;
    this.bloomFboB = null;
    if (this.mappa) {
      gl.deleteProgram(this.mappa.kuwahara.program);
      gl.deleteProgram(this.mappa.celInk.program);
      gl.deleteProgram(this.mappa.bloomH.program);
      gl.deleteProgram(this.mappa.bloomV.program);
      gl.deleteProgram(this.mappa.composite.program);
      this.mappa = null;
    }
    if (this.fallback) {
      gl.deleteProgram(this.fallback.program);
      this.fallback = null;
    }
    gl.deleteTexture(this.tex);
    gl.deleteBuffer(this.buf);
    gl.deleteProgram(this.baseProgram);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

export class BoothRenderer {
  private display: GLPipe | null;
  private captureCanvas: HTMLCanvasElement | null = null;
  private capturePipe: GLPipe | null = null;
  readonly ok: boolean;

  constructor(displayCanvas: HTMLCanvasElement) {
    this.display = GLPipe.tryCreate(displayCanvas, false);
    this.ok = this.display !== null;
  }

  drawDisplay(video: HTMLVideoElement, filter: FilterId, mirror: boolean) {
    const canvas = this.display?.gl.canvas as HTMLCanvasElement | undefined;
    if (!canvas || !this.display) return;
    resizeToClient(canvas);
    this.display.draw(video, filter, mirror, wrapShaderTime(performance.now() / 1000));
  }

  snapshot(video: HTMLVideoElement, filter: FilterId, mirror: boolean, aspect: number): string {
    if (!this.capturePipe) {
      this.captureCanvas = document.createElement("canvas");
      this.capturePipe = GLPipe.tryCreate(this.captureCanvas, true);
    }
    if (!this.capturePipe || !this.captureCanvas) {
      throw new Error("Filter renderer is unavailable");
    }
    const { w, h } = captureSize(aspect);
    this.captureCanvas.width = w;
    this.captureCanvas.height = h;
    this.capturePipe.draw(video, filter, mirror, wrapShaderTime(performance.now() / 1000));
    return this.captureCanvas.toDataURL("image/jpeg", 0.84);
  }

  dispose() {
    this.display?.dispose();
    this.capturePipe?.dispose();
    this.display = null;
    this.capturePipe = null;
  }
}

function configureTexture(gl: GL, tex: WebGLTexture) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
}

function ensureFboSize(gl: GL, current: FBO | null, width: number, height: number): FBO | null {
  const w = Math.max(2, width);
  const h = Math.max(2, height);
  if (current && current.width === w && current.height === h) {
    return current;
  }
  disposeFbo(gl, current);
  const framebuffer = gl.createFramebuffer();
  const texture = gl.createTexture();
  if (!framebuffer || !texture) {
    if (framebuffer) gl.deleteFramebuffer(framebuffer);
    if (texture) gl.deleteTexture(texture);
    return null;
  }
  configureTexture(gl, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { framebuffer, texture, width: w, height: h, complete };
}

function disposeFbo(gl: GL, fbo: FBO | null) {
  if (!fbo) return;
  gl.deleteTexture(fbo.texture);
  gl.deleteFramebuffer(fbo.framebuffer);
}

function buildMappaPrograms(gl: GL): MappaPrograms | null {
  const kuwahara = buildProgram(gl, VERT, MAPPA_SHADERS.kuwahara);
  const celInk = buildProgram(gl, VERT, MAPPA_SHADERS.celInk);
  const bloomH = buildProgram(gl, VERT, MAPPA_SHADERS.bloomH);
  const bloomV = buildProgram(gl, VERT, MAPPA_SHADERS.bloomV);
  const composite = buildProgram(gl, VERT, MAPPA_SHADERS.composite);
  if (!kuwahara || !celInk || !bloomH || !bloomV || !composite) {
    if (kuwahara) gl.deleteProgram(kuwahara);
    if (celInk) gl.deleteProgram(celInk);
    if (bloomH) gl.deleteProgram(bloomH);
    if (bloomV) gl.deleteProgram(bloomV);
    if (composite) gl.deleteProgram(composite);
    return null;
  }
  return {
    kuwahara: {
      program: kuwahara,
      tex: gl.getUniformLocation(kuwahara, "uTex"),
      cover: gl.getUniformLocation(kuwahara, "uCover"),
      texel: gl.getUniformLocation(kuwahara, "uTexel"),
      mirror: gl.getUniformLocation(kuwahara, "uMirror"),
    },
    celInk: {
      program: celInk,
      tex: gl.getUniformLocation(celInk, "uTex"),
      texel: gl.getUniformLocation(celInk, "uTexel"),
    },
    bloomH: {
      program: bloomH,
      tex: gl.getUniformLocation(bloomH, "uTex"),
      texel: gl.getUniformLocation(bloomH, "uTexel"),
    },
    bloomV: {
      program: bloomV,
      tex: gl.getUniformLocation(bloomV, "uTex"),
      texel: gl.getUniformLocation(bloomV, "uTexel"),
    },
    composite: {
      program: composite,
      tex: gl.getUniformLocation(composite, "uTex"),
      bloom: gl.getUniformLocation(composite, "uBloom"),
      texel: gl.getUniformLocation(composite, "uTexel"),
      time: gl.getUniformLocation(composite, "uTime"),
    },
  };
}

function coverScale(
  videoW: number,
  videoH: number,
  canvasW: number,
  canvasH: number,
): [number, number] {
  const videoAspect = videoW / videoH;
  const canvasAspect = canvasW / canvasH;
  if (canvasAspect > videoAspect) return [1, videoAspect / canvasAspect];
  return [canvasAspect / videoAspect, 1];
}

function resizeToClient(canvas: HTMLCanvasElement) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(2, Math.round(rect.width * dpr));
  const h = Math.max(2, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function buildProgram(gl: GL, vert: string, frag: string): WebGLProgram | null {
  const vs = compile(gl, gl.VERTEX_SHADER, vert);
  const fs = compile(gl, gl.FRAGMENT_SHADER, frag);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.bindAttribLocation(program, 0, "aPos");
  gl.bindAttribLocation(program, 1, "aUv");
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function compile(gl: GL, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}
