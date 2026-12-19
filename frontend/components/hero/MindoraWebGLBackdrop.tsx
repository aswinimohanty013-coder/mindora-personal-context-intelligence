import { useEffect, useRef } from 'react';
import {
  computePieceLayout,
  HERO_SLICES,
  PLATE_ASPECT,
} from '../../lib/nocheMotion';

export interface MindoraWebGLUniformState {
  tAfterHold: number;
  nightAmount: number;
  panAmount: number;
}

interface MindoraWebGLBackdropProps {
  motionRef: React.MutableRefObject<MindoraWebGLUniformState>;
  getPieceProgressFn: (tAfterHold: number, leadSeconds: number) => number;
  reducedMotion: boolean;
}

const VERT_SHADER = `#version 300 es
precision highp float;

in vec2 a_uv;
uniform float u_px;
uniform float u_pw;
uniform float u_ph;
uniform float u_W;
uniform float u_H;
uniform float u_pieceOffset;
uniform float u_pan;

out vec2 v_uv;

void main() {
  float xf = u_px + a_uv.x * u_pw;
  float d = (xf - u_W * 0.5) / max(u_W, 1.0);
  float rise = min(0.32, 0.022 + 1.02 * pow(abs(d), 1.5));
  float screenX = xf + u_pieceOffset;
  float screenY = a_uv.y * u_ph - u_pan * rise * u_H;

  float clipX = (screenX / max(u_W, 1.0)) * 2.0 - 1.0;
  float clipY = 1.0 - (screenY / max(u_H, 1.0)) * 2.0;

  v_uv = a_uv;
  gl_Position = vec4(clipX, clipY, 0.0, 1.0);
}
`;

const FRAG_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_dayTex;
uniform sampler2D u_nightTex;
uniform float u_night;

out vec4 outColor;

float mirrorCoord(float t) {
  if (t < 0.0) return -t;
  if (t > 1.0) return 2.0 - t;
  return t;
}

void main() {
  float u = mirrorCoord(v_uv.x);
  float v = clamp(v_uv.y, 0.0, 1.0);

  vec4 dayCol = texture(u_dayTex, vec2(u, v));
  float nightShift = 0.0016 * clamp((0.87 - u) / 0.37, 0.0, 1.0);
  vec4 nightCol = texture(u_nightTex, vec2(clamp(u + nightShift, 0.0, 1.0), v));

  outColor = mix(dayCol, nightCol, u_night);
}
`;

function buildPerspectiveTexture(mode: 'day' | 'night'): HTMLCanvasElement {
  const w = 1536;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isNight = mode === 'night';

  // Background atmosphere
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  if (isNight) {
    bg.addColorStop(0, '#04040a');
    bg.addColorStop(0.45, '#0c0a1d');
    bg.addColorStop(1, '#020203');
  } else {
    bg.addColorStop(0, '#070709');
    bg.addColorStop(0.45, '#121218');
    bg.addColorStop(1, '#030305');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.48;

  // Radial glow at vanishing point
  const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, w * 0.48);
  if (isNight) {
    glow.addColorStop(0, 'rgba(167, 139, 250, 0.44)');
    glow.addColorStop(0.38, 'rgba(96, 144, 255, 0.18)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  } else {
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    glow.addColorStop(0.45, 'rgba(155, 165, 190, 0.06)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // One-point perspective architectural corridors / memory pillars (8-column rhythm)
  const colEdges = [0, 0.12, 0.205, 0.27, 0.35, 0.65, 0.73, 0.805, 0.88, 1];
  for (let i = 0; i < colEdges.length - 1; i++) {
    const x0 = colEdges[i] * w;
    const x1 = colEdges[i + 1] * w;
    const mid = (x0 + x1) * 0.5;
    const dist = Math.abs(mid - cx) / cx;

    const shade = ctx.createLinearGradient(x0, 0, x1, 0);
    if (isNight) {
      const violet = 0.04 + dist * 0.1;
      shade.addColorStop(0, `rgba(139, 92, 246, ${violet})`);
      shade.addColorStop(0.5, 'rgba(12, 12, 20, 0.2)');
      shade.addColorStop(1, `rgba(59, 130, 246, ${violet})`);
    } else {
      const silver = 0.02 + dist * 0.05;
      shade.addColorStop(0, `rgba(255, 255, 255, ${silver})`);
      shade.addColorStop(0.5, 'rgba(18, 18, 22, 0.15)');
      shade.addColorStop(1, `rgba(255, 255, 255, ${silver})`);
    }
    ctx.fillStyle = shade;
    ctx.fillRect(x0, 0, x1 - x0, h);

    // Subtle vertical architectural light strips
    ctx.strokeStyle = isNight
      ? `rgba(167, 139, 250, ${(0.12 + dist * 0.25).toFixed(2)})`
      : `rgba(255, 255, 255, ${(0.05 + dist * 0.1).toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x0 + 2, 40);
    ctx.lineTo(x0 + 2, h - 40);
    ctx.stroke();
  }

  // Perspective vanishing rays converging to center
  const rayTargets = [
    [0, 0], [w * 0.2, 0], [w * 0.35, 0], [w * 0.65, 0], [w * 0.8, 0], [w, 0],
    [0, h], [w * 0.2, h], [w * 0.35, h], [w * 0.65, h], [w * 0.8, h], [w, h],
    [0, h * 0.28], [w, h * 0.28], [0, h * 0.72], [w, h * 0.72],
  ];
  ctx.lineWidth = isNight ? 1.4 : 1;
  for (const [rx, ry] of rayTargets) {
    ctx.strokeStyle = isNight ? 'rgba(167, 139, 250, 0.22)' : 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(rx, ry);
    ctx.stroke();
  }

  // Perspective constellation nodes & memory arcs (dark silver by day, illuminated violet/amber by night)
  const nodes: Array<{ x: number; y: number; r: number; color: string }> = [
    { x: w * 0.11, y: h * 0.32, r: 9, color: isNight ? '#A78BFA' : '#7a7a85' },
    { x: w * 0.24, y: h * 0.44, r: 7, color: isNight ? '#60A5FA' : '#6e6e78' },
    { x: w * 0.31, y: h * 0.27, r: 6, color: isNight ? '#FBBF24' : '#757580' },
    { x: w * 0.41, y: h * 0.39, r: 5, color: isNight ? '#34D399' : '#6a6a74' },
    { x: w * 0.59, y: h * 0.36, r: 5, color: isNight ? '#A78BFA' : '#6a6a74' },
    { x: w * 0.69, y: h * 0.28, r: 7, color: isNight ? '#60A5FA' : '#757580' },
    { x: w * 0.77, y: h * 0.46, r: 8, color: isNight ? '#FBBF24' : '#6e6e78' },
    { x: w * 0.89, y: h * 0.31, r: 9, color: isNight ? '#A78BFA' : '#7a7a85' },
    { x: w * 0.16, y: h * 0.62, r: 6, color: isNight ? '#34D399' : '#65656f' },
    { x: w * 0.84, y: h * 0.63, r: 6, color: isNight ? '#60A5FA' : '#65656f' },
  ];

  const links = [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7],
    [0, 8], [8, 1], [6, 9], [9, 7], [2, 5],
  ];

  for (const [a, b] of links) {
    const na = nodes[a];
    const nb = nodes[b];
    ctx.strokeStyle = isNight ? 'rgba(196, 181, 253, 0.42)' : 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = isNight ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(na.x, na.y);
    ctx.lineTo(nb.x, nb.y);
    ctx.stroke();
  }

  for (const node of nodes) {
    if (isNight) {
      const halo = ctx.createRadialGradient(node.x, node.y, 1, node.x, node.y, node.r * 5.5);
      halo.addColorStop(0, node.color);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.r * 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = node.color;
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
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

function uploadCanvasTexture(
  gl: WebGL2RenderingContext,
  sourceCanvas: HTMLCanvasElement
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function createSliceGeometry(
  gl: WebGL2RenderingContext,
  u0: number,
  u1: number,
  addOuterMarginLeft: boolean,
  addOuterMarginRight: boolean
): { buffer: WebGLBuffer | null; vertexCount: number } {
  const cols = 48;
  const startU = addOuterMarginLeft ? u0 - 0.09 : u0;
  const endU = addOuterMarginRight ? u1 + 0.09 : u1;
  const data = new Float32Array((cols + 1) * 4);
  let ptr = 0;

  for (let i = 0; i <= cols; i++) {
    const u = startU + (endU - startU) * (i / cols);
    data[ptr++] = u;
    data[ptr++] = 0;
    data[ptr++] = u;
    data[ptr++] = 1;
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return { buffer, vertexCount: (cols + 1) * 2 };
}

export function MindoraWebGLBackdrop({
  motionRef,
  getPieceProgressFn,
  reducedMotion,
}: MindoraWebGLBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
    if (!gl) return undefined;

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

    const dayTex = uploadCanvasTexture(gl, buildPerspectiveTexture('day'));
    const nightTex = uploadCanvasTexture(gl, buildPerspectiveTexture('night'));
    if (!dayTex || !nightTex) return undefined;

    const aUvLoc = gl.getAttribLocation(program, 'a_uv');
    const uPx = gl.getUniformLocation(program, 'u_px');
    const uPw = gl.getUniformLocation(program, 'u_pw');
    const uPh = gl.getUniformLocation(program, 'u_ph');
    const uW = gl.getUniformLocation(program, 'u_W');
    const uH = gl.getUniformLocation(program, 'u_H');
    const uPieceOffset = gl.getUniformLocation(program, 'u_pieceOffset');
    const uPan = gl.getUniformLocation(program, 'u_pan');
    const uNight = gl.getUniformLocation(program, 'u_night');
    const uDayTex = gl.getUniformLocation(program, 'u_dayTex');
    const uNightTex = gl.getUniformLocation(program, 'u_nightTex');

    const sortedSlices = [...HERO_SLICES].sort((a, b) => a.order - b.order);
    const buffers = sortedSlices.map((slice) => ({
      slice,
      ...createSliceGeometry(gl, slice.u0, slice.u1, slice.id === 'A', slice.id === 'H'),
    }));

    let viewW = 1440;
    let viewH = 900;

    const resize = () => {
      const parent = canvas.parentElement;
      viewW = parent?.clientWidth || window.innerWidth;
      viewH = parent?.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(viewW * dpr));
      canvas.height = Math.max(1, Math.round(viewH * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 120);
    };
    window.addEventListener('resize', onResize, { passive: true });

    let raf = 0;
    let alive = true;
    let lastDrawKey = '';

    const render = () => {
      if (!alive) return;
      const { tAfterHold, nightAmount, panAmount } = motionRef.current;
      const clampedT = Math.min(2, Math.max(0, tAfterHold));
      const drawKey = `${viewW}x${viewH}:${clampedT.toFixed(4)}:${nightAmount.toFixed(4)}:${panAmount.toFixed(4)}`;

      if (drawKey !== lastDrawKey) {
        lastDrawKey = drawKey;
        const ph = Math.max(viewW / PLATE_ASPECT, 1.26 * viewH);
        const pw = PLATE_ASPECT * ph;
        const px = (viewW - pw) * 0.5;

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(program);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, dayTex);
        gl.uniform1i(uDayTex, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, nightTex);
        gl.uniform1i(uNightTex, 1);

        gl.uniform1f(uPx, px);
        gl.uniform1f(uPw, pw);
        gl.uniform1f(uPh, ph);
        gl.uniform1f(uW, viewW);
        gl.uniform1f(uH, viewH);
        gl.uniform1f(uPan, panAmount);
        gl.uniform1f(uNight, nightAmount);

        for (const item of buffers) {
          if (!item.buffer) continue;
          const layout = computePieceLayout(item.slice, viewW, px, pw);
          const progress = reducedMotion ? 1 : getPieceProgressFn(tAfterHold, layout.leadSeconds);
          const offset = layout.direction * (1 - progress) * layout.travel;

          gl.uniform1f(uPieceOffset, offset);
          gl.bindBuffer(gl.ARRAY_BUFFER, item.buffer);
          gl.enableVertexAttribArray(aUvLoc);
          gl.vertexAttribPointer(aUvLoc, 2, gl.FLOAT, false, 0, 0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, item.vertexCount);
        }
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      for (const item of buffers) {
        if (item.buffer) gl.deleteBuffer(item.buffer);
      }
      gl.deleteTexture(dayTex);
      gl.deleteTexture(nightTex);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [motionRef, getPieceProgressFn, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none h-full w-full block"
    />
  );
}
