import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { AERIS_PICTURES, AerisResolutionTier, getAerisImageUrl } from '../../data/aerisDive';
import {
  AERIS_DRIFT_SPEED,
  AERIS_MAX_SPEED,
  AERIS_RING_COUNT,
  AERIS_START_T,
  computeCappedDpr,
  decomposeAerisT,
  getTargetSharpSize,
  ringDistance,
  stepAerisVelocity,
  wrapAerisIndex,
} from '../../lib/aerisDiveMath';

export interface AerisDiveHandle {
  pushVelocity: (deltaSpeed: number) => void;
  togglePause: () => void;
  jumpNextCard: () => void;
}

interface AerisDiveCanvasProps {
  captureWheel: boolean;
  reducedMotion: boolean;
  onLoadProgress: (fraction: number) => void;
  onReady: () => void;
  onFrameState: (t: number, speed: number, paused: boolean) => void;
  onFirstInteract: () => void;
}

const VERT_SHADER = `#version 300 es
precision highp float;

out vec2 v_fragPx;
uniform vec2 u_res;

void main() {
  vec2 pos = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  gl_Position = vec4(pos, 0.0, 1.0);
  v_fragPx = (pos * 0.5 + 0.5) * u_res;
}
`;

const FRAG_SHADER = `#version 300 es
precision highp float;

in vec2 v_fragPx;
out vec4 outColor;

uniform vec2 u_res;
uniform float u_f;
uniform float u_time;
uniform float u_reducedMotion;

uniform sampler2D u_tex0Low;
uniform sampler2D u_tex0High;
uniform float u_mix0;
uniform float u_highW0;
uniform vec4 u_water0; // (hasWater, top, halfWidth, widening)

uniform sampler2D u_tex1Low;
uniform sampler2D u_tex1High;
uniform float u_mix1;
uniform float u_highW1;
uniform vec4 u_water1;

uniform sampler2D u_tex2Low;
uniform sampler2D u_tex2High;
uniform float u_mix2;
uniform float u_highW2;
uniform vec4 u_water2;

float boxMask(vec2 uv, float edge) {
  float dx = min(uv.x, 1.0 - uv.x);
  float dy = min(uv.y, 1.0 - uv.y);
  float d = min(dx, dy);
  if (edge <= 0.0001) {
    return step(0.0, d);
  }
  return smoothstep(0.0, edge, d);
}

vec3 sampleSharpened(sampler2D tex, vec2 uv, float texW, float screenSide) {
  vec3 c = texture(tex, uv, -0.5).rgb;
  float texelScreen = screenSide / max(texW, 1.0);
  if (texelScreen <= 0.72) {
    return c;
  }
  float strength = clamp((texelScreen - 0.72) * 0.9, 0.0, 1.4);
  vec2 e = vec2(1.0 / max(texW, 1.0));
  vec3 n0 = texture(tex, uv + vec2(e.x, 0.0), -0.5).rgb;
  vec3 n1 = texture(tex, uv - vec2(e.x, 0.0), -0.5).rgb;
  vec3 n2 = texture(tex, uv + vec2(0.0, e.y), -0.5).rgb;
  vec3 n3 = texture(tex, uv - vec2(0.0, e.y), -0.5).rgb;
  vec3 avg = (n0 + n1 + n2 + n3) * 0.25;
  vec3 lo = min(min(n0, n1), min(n2, n3));
  vec3 hi = max(max(n0, n1), max(n2, n3));
  return clamp(c + (c - avg) * strength, lo, hi);
}

vec3 samplePicture(
  sampler2D texLow,
  sampler2D texHigh,
  float highMix,
  float highW,
  vec4 water,
  vec2 uv,
  float screenSide
) {
  vec2 sampleUv = uv;
  float glint = 0.0;

  if (water.x > 0.5 && u_reducedMotion < 0.5 && uv.y > water.y) {
    float dy = uv.y - water.y;
    float maxHalf = water.z + water.w * dy;
    float dx = abs(uv.x - 0.5);
    if (dx < maxHalf) {
      // Fade cleanly to zero near outer ring boundary and inner half-size ring boundary
      float edgeFade = smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
      float innerDist = max(abs(uv.x - 0.5), abs(uv.y - 0.5)) - 0.25;
      float innerFade = smoothstep(0.0, 0.06, abs(innerDist));
      float waterFade = smoothstep(0.0, 0.04, dy) * smoothstep(maxHalf, maxHalf - 0.08, dx) * edgeFade * innerFade;

      float wave = sin(uv.y * 260.0 - u_time * 1.9 + uv.x * 24.0) * 0.55
                 + sin(uv.y * 410.0 + u_time * 1.3 - uv.x * 38.0) * 0.45;
      float pxOffset = (0.65 / max(screenSide, 1.0)) * wave * waterFade;
      sampleUv.x = clamp(uv.x + pxOffset, 0.001, 0.999);
      glint = max(0.0, wave) * 0.045 * waterFade;
    }
  }

  vec3 colLow = sampleSharpened(texLow, sampleUv, 512.0, screenSide);
  vec3 col = colLow;
  if (highMix > 0.001 && highW > 1.0) {
    vec3 colHigh = sampleSharpened(texHigh, sampleUv, highW, screenSide);
    col = mix(colLow, colHigh, highMix);
  }
  return col + vec3(glint * 1.05, glint * 0.9, glint * 0.55);
}

void main() {
  vec2 center = u_res * 0.5;
  float side0 = max(u_res.x, u_res.y) * exp2(u_f);
  float side1 = side0 * 0.5;
  float side2 = side0 * 0.25;

  vec2 rel = vec2(v_fragPx.x - center.x, center.y - v_fragPx.y);
  vec2 uv0 = 0.5 + rel / side0;
  vec2 uv1 = 0.5 + rel / side1;
  vec2 uv2 = 0.5 + rel / side2;

  float edge1 = mix(0.03, 0.0, smoothstep(0.72, 1.0, u_f));
  float m1 = boxMask(uv1, edge1);
  float m2 = boxMask(uv2, 0.03);

  vec3 color = vec3(0.24, 0.19, 0.17);

  if (m2 >= 0.999) {
    color = samplePicture(u_tex2Low, u_tex2High, u_mix2, u_highW2, u_water2, uv2, side2);
  } else if (m1 >= 0.999 && m2 <= 0.001) {
    color = samplePicture(u_tex1Low, u_tex1High, u_mix1, u_highW1, u_water1, uv1, side1);
  } else if (m1 <= 0.001) {
    color = samplePicture(u_tex0Low, u_tex0High, u_mix0, u_highW0, u_water0, uv0, side0);
  } else {
    vec3 c0 = (m1 < 0.999) ? samplePicture(u_tex0Low, u_tex0High, u_mix0, u_highW0, u_water0, uv0, side0) : vec3(0.0);
    vec3 c1 = (m1 > 0.001 && m2 < 0.999) ? samplePicture(u_tex1Low, u_tex1High, u_mix1, u_highW1, u_water1, uv1, side1) : vec3(0.0);
    vec3 c2 = (m2 > 0.001) ? samplePicture(u_tex2Low, u_tex2High, u_mix2, u_highW2, u_water2, uv2, side2) : vec3(0.0);
    color = mix(c0, c1, m1);
    color = mix(color, c2, m2);
  }

  outColor = vec4(color, 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

interface TextureSlot {
  tex: WebGLTexture;
  width: number;
  fadeStart: number;
  ready: boolean;
}

interface PendingStripUpload {
  picIndex: number;
  tier: AerisResolutionTier;
  bitmap: ImageBitmap;
  tex: WebGLTexture;
  width: number;
  height: number;
  nextRow: number;
  rowsPerStep: number;
  mipDone: boolean;
}

export const AerisDiveCanvas = forwardRef<AerisDiveHandle, AerisDiveCanvasProps>(
  function AerisDiveCanvas(
    {
      captureWheel,
      reducedMotion,
      onLoadProgress,
      onReady,
      onFrameState,
      onFirstInteract,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const captureWheelRef = useRef(captureWheel);
    captureWheelRef.current = captureWheel;

    const callbacksRef = useRef({
      onLoadProgress,
      onReady,
      onFrameState,
      onFirstInteract,
    });
    callbacksRef.current = {
      onLoadProgress,
      onReady,
      onFrameState,
      onFirstInteract,
    };

    const controlsRef = useRef<AerisDiveHandle | null>(null);

    useImperativeHandle(ref, () => ({
      pushVelocity: (d) => controlsRef.current?.pushVelocity(d),
      togglePause: () => controlsRef.current?.togglePause(),
      jumpNextCard: () => controlsRef.current?.jumpNextCard(),
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return undefined;

      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        powerPreference: 'high-performance',
      });
      if (!gl) {
        callbacksRef.current.onLoadProgress(1);
        callbacksRef.current.onReady();
        return undefined;
      }

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER);
      if (!vs || !fs) return undefined;

      const program = gl.createProgram();
      if (!program) return undefined;
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined;
      gl.useProgram(program);

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      // Uniform locations
      const uRes = gl.getUniformLocation(program, 'u_res');
      const uF = gl.getUniformLocation(program, 'u_f');
      const uTime = gl.getUniformLocation(program, 'u_time');
      const uReducedMotion = gl.getUniformLocation(program, 'u_reducedMotion');

      const layerLocs = [0, 1, 2].map((i) => ({
        texLow: gl.getUniformLocation(program, `u_tex${i}Low`),
        texHigh: gl.getUniformLocation(program, `u_tex${i}High`),
        mix: gl.getUniformLocation(program, `u_mix${i}`),
        highW: gl.getUniformLocation(program, `u_highW${i}`),
        water: gl.getUniformLocation(program, `u_water${i}`),
      }));

      // 1x1 warm umber fallback texture so shader never reads unbound samplers
      const fallbackTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, fallbackTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([61, 49, 45, 255])
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      // Texture stores per picture index (0..32)
      const lowCache = new Map<number, TextureSlot>();
      const highCache = new Map<number, TextureSlot>();
      const pool4k: WebGLTexture[] = [];

      const createAllocatedTex = (size?: number): WebGLTexture => {
        const tex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (size) {
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA8,
            size,
            size,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
          );
        }
        return tex;
      };

      // Pre-allocate 5 4096px textures up front per spec when desktop capable
      const initialSharpTier = getTargetSharpSize(
        window.innerWidth * Math.min(2, window.devicePixelRatio || 1),
        window.innerWidth < 760
      );
      if (initialSharpTier === 4096) {
        for (let i = 0; i < 5; i++) {
          pool4k.push(createAllocatedTex(4096));
        }
      }

      let alive = true;
      let t = AERIS_START_T;
      let speed = reducedMotion ? 0 : AERIS_DRIFT_SPEED;
      let driftDir: 1 | -1 = 1;
      let paused = false;
      let interacted = false;

      const markInteracted = () => {
        if (!interacted) {
          interacted = true;
          callbacksRef.current.onFirstInteract();
        }
      };

      controlsRef.current = {
        pushVelocity: (delta: number) => {
          markInteracted();
          paused = false;
          speed = Math.max(-AERIS_MAX_SPEED, Math.min(AERIS_MAX_SPEED, speed + delta));
          if (Math.abs(delta) > 0.05) {
            driftDir = delta > 0 ? 1 : -1;
          }
        },
        togglePause: () => {
          markInteracted();
          paused = !paused;
          if (paused) speed = 0;
        },
        jumpNextCard: () => {
          markInteracted();
          paused = false;
          driftDir = 1;
          speed = Math.min(AERIS_MAX_SPEED, speed + 1.5);
        },
      };

      // Resize handling with 9.5M pixel cap
      let viewW = 1440;
      let viewH = 900;
      let dpr = 1;

      const resize = () => {
        const parent = canvas.parentElement;
        viewW = parent?.clientWidth || window.innerWidth;
        viewH = parent?.clientHeight || window.innerHeight;
        dpr = computeCappedDpr(viewW, viewH, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.round(viewW * dpr));
        canvas.height = Math.max(1, Math.round(viewH * dpr));
        gl.viewport(0, 0, canvas.width, canvas.height);
      };
      resize();
      window.addEventListener('resize', resize, { passive: true });

      // Progressive fetch & strip upload queue
      const pendingUploads: PendingStripUpload[] = [];
      const activeHighControllers = new Map<number, AbortController>();
      let activeMidPic: number | null = null;
      let loadedLowCount = 0;
      let readyFired = false;

      const fireReady = () => {
        if (!readyFired && alive) {
          readyFired = true;
          callbacksRef.current.onLoadProgress(1);
          callbacksRef.current.onReady();
        }
      };

      // Failsafe so loader never hangs on slow/offline networks
      const readyFailsafe = window.setTimeout(fireReady, 4500);

      // Load all 33 512px images ordered nearest to AERIS_START_T first
      const lowOrder = Array.from({ length: AERIS_RING_COUNT }, (_, i) => i).sort(
        (a, b) => ringDistance(a, Math.floor(AERIS_START_T)) - ringDistance(b, Math.floor(AERIS_START_T))
      );

      const loadLowRes = async () => {
        const concurrency = 6;
        let ptr = 0;
        const worker = async () => {
          while (alive && ptr < lowOrder.length) {
            const idx = lowOrder[ptr++];
            try {
              const res = await fetch(getAerisImageUrl(idx, 512), { mode: 'cors' });
              if (!res.ok) throw new Error('fetch failed');
              const blob = await res.blob();
              const bmp = await createImageBitmap(blob);
              if (!alive) {
                bmp.close();
                return;
              }
              const tex = createAllocatedTex();
              gl.bindTexture(gl.TEXTURE_2D, tex);
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
              gl.generateMipmap(gl.TEXTURE_2D);
              bmp.close();
              lowCache.set(idx, {
                tex,
                width: 512,
                fadeStart: performance.now(),
                ready: true,
              });
            } catch {
              // Ignore transient image error so ring stays resilient
            } finally {
              loadedLowCount += 1;
              if (alive && !readyFired) {
                callbacksRef.current.onLoadProgress(loadedLowCount / AERIS_RING_COUNT);
                if (loadedLowCount >= AERIS_RING_COUNT) {
                  fireReady();
                }
              }
            }
          }
        };
        await Promise.all(Array.from({ length: concurrency }, worker));
        fireReady();
      };
      loadLowRes();

      const scheduleHighFetch = (picIndex: number, tier: AerisResolutionTier) => {
        if (activeHighControllers.has(picIndex)) return;
        const existing = highCache.get(picIndex);
        if (existing && existing.width >= tier) return;
        if (pendingUploads.some((u) => u.picIndex === picIndex && u.tier >= tier)) return;

        const ctrl = new AbortController();
        activeHighControllers.set(picIndex, ctrl);

        fetch(getAerisImageUrl(picIndex, tier), { mode: 'cors', signal: ctrl.signal })
          .then((r) => {
            if (!r.ok) throw new Error('http');
            return r.blob();
          })
          .then((blob) => createImageBitmap(blob))
          .then((bmp) => {
            activeHighControllers.delete(picIndex);
            if (!alive) {
              bmp.close();
              return;
            }
            if (ringDistance(picIndex, Math.floor(t)) > 5) {
              bmp.close();
              return;
            }
            let tex: WebGLTexture;
            if (tier === 4096 && pool4k.length > 0) {
              tex = pool4k.pop()!;
            } else {
              tex = createAllocatedTex(bmp.width);
            }
            pendingUploads.push({
              picIndex,
              tier,
              bitmap: bmp,
              tex,
              width: bmp.width,
              height: bmp.height,
              nextRow: 0,
              rowsPerStep: tier >= 4096 ? 128 : tier >= 2048 ? 256 : bmp.height,
              mipDone: false,
            });
          })
          .catch(() => {
            activeHighControllers.delete(picIndex);
          });
      };

      const manageResolutionRing = () => {
        const curIdx = wrapAerisIndex(Math.floor(t));
        const isPhone = viewW < 760;
        const sharpTier = getTargetSharpSize(canvas.width, isPhone);

        // Evict stale high/mid textures beyond threshold
        for (const [idx, slot] of highCache.entries()) {
          const d = ringDistance(idx, curIdx);
          const dropLimit = slot.width >= 4096 ? 4 : slot.width >= 2048 ? 6 : 13;
          if (d > dropLimit) {
            if (slot.width === 4096 && pool4k.length < 5) {
              pool4k.push(slot.tex);
            } else {
              gl.deleteTexture(slot.tex);
            }
            highCache.delete(idx);
          }
        }

        // Cancel stale sharp downloads > 4 behind
        for (const [idx, ctrl] of activeHighControllers.entries()) {
          if (ringDistance(idx, curIdx) > 4) {
            ctrl.abort();
            activeHighControllers.delete(idx);
          }
        }

        // Queue 1024px mid-res ring (up to 9 ahead, 5 behind, 1 at a time nearest first)
        if (activeMidPic === null) {
          let bestMid: number | null = null;
          let bestDist = Infinity;
          for (let offset = -5; offset <= 9; offset++) {
            const idx = wrapAerisIndex(curIdx + offset);
            const existing = highCache.get(idx);
            if (!existing && !activeHighControllers.has(idx)) {
              const dist = Math.abs(offset);
              if (dist < bestDist) {
                bestDist = dist;
                bestMid = idx;
              }
            }
          }
          if (bestMid !== null) {
            activeMidPic = bestMid;
            const targetIdx = bestMid;
            const ctrl = new AbortController();
            activeHighControllers.set(targetIdx, ctrl);
            fetch(getAerisImageUrl(targetIdx, 1024), { mode: 'cors', signal: ctrl.signal })
              .then((r) => r.blob())
              .then((b) => createImageBitmap(b))
              .then((bmp) => {
                activeHighControllers.delete(targetIdx);
                activeMidPic = null;
                if (!alive) {
                  bmp.close();
                  return;
                }
                const tex = createAllocatedTex(bmp.width);
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
                gl.generateMipmap(gl.TEXTURE_2D);
                bmp.close();
                const prev = highCache.get(targetIdx);
                if (!prev || prev.width < 1024) {
                  if (prev) gl.deleteTexture(prev.tex);
                  highCache.set(targetIdx, {
                    tex,
                    width: 1024,
                    fadeStart: performance.now(),
                    ready: true,
                  });
                } else {
                  gl.deleteTexture(tex);
                }
              })
              .catch(() => {
                activeHighControllers.delete(targetIdx);
                activeMidPic = null;
              });
          }
        }

        // Queue sharp (2048/4096) when not diving faster than 1.4 pic/sec
        if (Math.abs(speed) <= 1.4 && sharpTier > 1024) {
          const dir = driftDir;
          const targets = [
            curIdx,
            wrapAerisIndex(curIdx + dir),
            wrapAerisIndex(curIdx + dir * 2),
            wrapAerisIndex(curIdx + dir * 3),
            wrapAerisIndex(curIdx - dir),
          ];
          for (const idx of targets) {
            if (activeHighControllers.size >= 3) break;
            scheduleHighFetch(idx, sharpTier);
          }
        }
      };

      const processStripUploads = () => {
        if (pendingUploads.length === 0) return;
        const job = pendingUploads[0];
        gl.bindTexture(gl.TEXTURE_2D, job.tex);

        if (job.nextRow < job.height) {
          const count = Math.min(job.rowsPerStep, job.height - job.nextRow);
          gl.pixelStorei(gl.UNPACK_ROW_LENGTH, job.width);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, job.nextRow);
          gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            0,
            job.nextRow,
            job.width,
            count,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            job.bitmap
          );
          gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
          job.nextRow += count;
          return;
        }

        if (!job.mipDone) {
          gl.generateMipmap(gl.TEXTURE_2D);
          job.mipDone = true;
          return;
        }

        job.bitmap.close();
        pendingUploads.shift();

        const prev = highCache.get(job.picIndex);
        if (prev) {
          if (prev.width === 4096 && pool4k.length < 5) {
            pool4k.push(prev.tex);
          } else {
            gl.deleteTexture(prev.tex);
          }
        }
        highCache.set(job.picIndex, {
          tex: job.tex,
          width: job.width,
          fadeStart: performance.now(),
          ready: true,
        });
      };

      // Input handlers (Wheel when captureWheel is true, Drag anywhere on canvas, Keys)
      const onWheel = (e: WheelEvent) => {
        if (!captureWheelRef.current) return;
        e.preventDefault();
        markInteracted();
        paused = false;

        let dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 33;
        else if (e.deltaMode === 2) dy *= window.innerHeight;

        const clamped = Math.max(-240, Math.min(240, dy));
        const push = clamped * 0.0022;
        speed = Math.max(-AERIS_MAX_SPEED, Math.min(AERIS_MAX_SPEED, speed + push));
        if (Math.abs(push) > 0.005) {
          driftDir = push > 0 ? 1 : -1;
        }
      };

      let pointerDown = false;
      let lastPointerY = 0;

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return;
        pointerDown = true;
        lastPointerY = e.clientY;
        canvas.style.cursor = 'grabbing';
        canvas.setPointerCapture?.(e.pointerId);
      };

      const onPointerMove = (e: PointerEvent) => {
        if (!pointerDown) return;
        const dy = lastPointerY - e.clientY; // dragging upward dives inward (+)
        lastPointerY = e.clientY;
        if (Math.abs(dy) > 0.5) {
          markInteracted();
          paused = false;
          const push = dy * 0.008;
          speed = Math.max(-AERIS_MAX_SPEED, Math.min(AERIS_MAX_SPEED, speed + push));
          if (Math.abs(push) > 0.01) {
            driftDir = push > 0 ? 1 : -1;
          }
        }
      };

      const onPointerUp = () => {
        pointerDown = false;
        canvas.style.cursor = 'grab';
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (!captureWheelRef.current) return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        if (e.key === 'ArrowDown' || e.key === 'PageDown') {
          e.preventDefault();
          controlsRef.current?.pushVelocity(0.9);
        } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
          e.preventDefault();
          controlsRef.current?.pushVelocity(-0.9);
        } else if (e.key === ' ') {
          e.preventDefault();
          controlsRef.current?.togglePause();
        }
      };

      canvas.style.cursor = 'grab';
      canvas.addEventListener('wheel', onWheel, { passive: false });
      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('keydown', onKeyDown);

      let lastNow = performance.now();
      let raf = 0;
      let tick = 0;

      const render = (now: number) => {
        if (!alive) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;

        speed = stepAerisVelocity(speed, driftDir, dt, paused, reducedMotion);
        t += speed * dt;

        processStripUploads();
        tick += 1;
        if (tick % 6 === 0) {
          manageResolutionRing();
        }

        const { k0, k1, k2, f } = decomposeAerisT(t);
        const indices = [k0, k1, k2];

        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform1f(uF, f);
        gl.uniform1f(uTime, now / 1000);
        gl.uniform1f(uReducedMotion, reducedMotion ? 1 : 0);

        for (let slotIdx = 0; slotIdx < 3; slotIdx++) {
          const picIdx = indices[slotIdx];
          const lowSlot = lowCache.get(picIdx);
          const highSlot = highCache.get(picIdx);
          const locs = layerLocs[slotIdx];

          const lowUnit = slotIdx * 2;
          const highUnit = slotIdx * 2 + 1;

          gl.activeTexture(gl.TEXTURE0 + lowUnit);
          gl.bindTexture(gl.TEXTURE_2D, lowSlot?.tex ?? fallbackTex);
          gl.uniform1i(locs.texLow, lowUnit);

          gl.activeTexture(gl.TEXTURE0 + highUnit);
          gl.bindTexture(gl.TEXTURE_2D, highSlot?.tex ?? fallbackTex);
          gl.uniform1i(locs.texHigh, highUnit);

          const mixVal = highSlot
            ? Math.min(1, Math.max(0, (now - highSlot.fadeStart) / 450))
            : 0;
          gl.uniform1f(locs.mix, mixVal);
          gl.uniform1f(locs.highW, highSlot?.width ?? 0);

          const water = AERIS_PICTURES[picIdx].water;
          if (water) {
            gl.uniform4f(locs.water, 1, water.top, water.halfWidth, water.widening);
          } else {
            gl.uniform4f(locs.water, 0, 1, 0, 0);
          }
        }

        gl.drawArrays(gl.TRIANGLES, 0, 3);
        callbacksRef.current.onFrameState(t, speed, paused);

        raf = requestAnimationFrame(render);
      };

      raf = requestAnimationFrame(render);

      return () => {
        alive = false;
        window.clearTimeout(readyFailsafe);
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('keydown', onKeyDown);

        for (const ctrl of activeHighControllers.values()) ctrl.abort();
        for (const job of pendingUploads) {
          job.bitmap.close();
          gl.deleteTexture(job.tex);
        }
        for (const s of lowCache.values()) gl.deleteTexture(s.tex);
        for (const s of highCache.values()) gl.deleteTexture(s.tex);
        for (const tex of pool4k) gl.deleteTexture(tex);
        gl.deleteTexture(fallbackTex);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      };
    }, [reducedMotion]);

    return (
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none select-none bg-[#3D312D]"
        aria-label="Mindora Context Dive endless zoom canvas"
      />
    );
  }
);
