import type { OrbDetail, OrbFrame, OrbGeometry } from "./types";

import { blendRotation } from "./projection";

export const TAU = Math.PI * 2;

// 低于这个 CSS 像素尺寸时使用 `compact`（不画连线）。
export const COMPACT_THRESHOLD = 36;

// 点数：`clamp(round(size × 4 × density), 24, 320)`。
export const DOTS_PER_PX = 4;
export const MIN_DOTS = 24;
export const MAX_DOTS = 320;
export const MIN_DENSITY = 0.5;
export const MAX_DENSITY = 2;

// 任何点的投影半径都不小于 0.45 CSS px，更小的点会渲染成一层灰雾。
export const MIN_DOT_RADIUS = 0.45;

// 每帧连线容量，按所有 Activity 的最大需求预留。
const SEGMENT_CAPACITY = 48;
export const SEGMENT_STRIDE = 7;

// 黄金角（约 137.5°）：斐波那契点阵的经度步长。
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

// connecting 闭环所在小圆：中心方向与角半径。
export const LOOP_CENTER = normalize(0.25, 0.55, 0.8);
export const LOOP_RADIUS = 0.75;

const geometryCache = new Map<string, OrbGeometry>();
const CACHE_LIMIT = 16;

function normalize(x: number, y: number, z: number) {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as const;
}

export function resolveDetail(cssSize: number): OrbDetail {
  return cssSize < COMPACT_THRESHOLD ? "compact" : "full";
}

export function clampDensity(density: number | undefined) {
  if (typeof density !== "number" || !Number.isFinite(density)) {
    return 1;
  }
  return Math.min(MAX_DENSITY, Math.max(MIN_DENSITY, density));
}

export function resolveDotCount(cssSize: number, density = 1) {
  return Math.min(
    MAX_DOTS,
    Math.max(
      MIN_DOTS,
      Math.round(Math.max(0, cssSize) * DOTS_PER_PX * clampDensity(density)),
    ),
  );
}

/**
 * 点的基础半径（CSS px，不含深度缩放）：随尺寸次线性缩放，并随密度回落以保持覆盖率稳定。
 *
 * `rs = (size / 64) ** 0.6 × 0.72 × sqrt(4 / density)`，`density = count / size`
 * （此处的 `density` 是每像素点数，已包含密度倍率）。
 */
export function baseDotRadius(cssSize: number, count: number) {
  if (cssSize <= 0) {
    return MIN_DOT_RADIUS;
  }
  const density = count / cssSize;
  return (cssSize / 64) ** 0.6 * 0.72 * Math.sqrt(DOTS_PER_PX / density);
}

// 球面点阵：`y = 1 - 2(i + 0.5) / n`，`θ = i × 137.5°`。不是经纬网格，没有极点聚集。
function build(count: number, detail: OrbDetail): OrbGeometry {
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const z = new Float32Array(count);
  const lon = new Float32Array(count);
  const beat = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const yi = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - yi * yi);
    const theta = i * GOLDEN_ANGLE;
    x[i] = r * Math.sin(theta);
    y[i] = yi;
    z[i] = r * Math.cos(theta);
    lon[i] = Math.atan2(x[i]!, z[i]!);
    beat[i] = (i * Math.SQRT2) % 1;
  }

  const nearest = (px: number, py: number, pz: number, skip: number) => {
    let best = 0;
    let bestDot = -2;
    for (let j = 0; j < count; j++) {
      if (j === skip) {
        continue;
      }
      const d = px * x[j]! + py * y[j]! + pz * z[j]!;
      if (d > bestDot) {
        bestDot = d;
        best = j;
      }
    }
    return best;
  };

  const neighbor = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    neighbor[i] = nearest(x[i]!, y[i]!, z[i]!, i);
  }

  // 闭环：在小圆上等距取点，再吸附到最近的点阵点（相邻重复的去掉）。
  const loopSize = detail === "compact" ? 6 : 12;
  const [cx, cy, cz] = LOOP_CENTER;
  // 小圆的两条切向基：u ⟂ c，v = c × u。
  const [ux, uy, uz] = normalize(cz, 0, -cx);
  const vx = cy * uz - cz * uy;
  const vy = cz * ux - cx * uz;
  const vz = cx * uy - cy * ux;
  const cosR = Math.cos(LOOP_RADIUS);
  const sinR = Math.sin(LOOP_RADIUS);
  const picks: number[] = [];
  for (let k = 0; k < loopSize; k++) {
    const a = (k / loopSize) * TAU;
    const c = Math.cos(a) * sinR;
    const s = Math.sin(a) * sinR;
    const pick = nearest(
      cx * cosR + ux * c + vx * s,
      cy * cosR + uy * c + vy * s,
      cz * cosR + uz * c + vz * s,
      -1,
    );
    if (picks[picks.length - 1] !== pick && picks[0] !== pick) {
      picks.push(pick);
    }
  }

  return {
    detail,
    count,
    x,
    y,
    z,
    lon,
    beat,
    neighbor,
    // 斐波那契点阵相邻点的角距约为 sqrt(4π / n)。
    spacing: Math.sqrt((4 * Math.PI) / count),
    loop: Uint16Array.from(picks),
  };
}

export function getGeometry(cssSize: number, density = 1): OrbGeometry {
  const count = resolveDotCount(cssSize, density);
  const detail = resolveDetail(cssSize);
  const key = `${detail}:${count}`;
  const cached = geometryCache.get(key);
  if (cached) {
    return cached;
  }
  if (geometryCache.size >= CACHE_LIMIT) {
    geometryCache.clear();
  }
  const geometry = build(count, detail);
  geometryCache.set(key, geometry);
  return geometry;
}

export function createFrame(capacity = MAX_DOTS): OrbFrame {
  return {
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    z: new Float32Array(capacity),
    scale: new Float32Array(capacity),
    active: new Float32Array(capacity),
    alpha: new Float32Array(capacity),
    rotation: new Float32Array(9),
    screenX: new Float32Array(capacity),
    screenY: new Float32Array(capacity),
    depth: new Float32Array(capacity),
    segments: new Float32Array(SEGMENT_CAPACITY * SEGMENT_STRIDE),
    segmentCount: 0,
  };
}

// 把帧重置为静止的点阵球。
export function resetFrame(frame: OrbFrame, geometry: OrbGeometry) {
  const count = Math.min(geometry.count, frame.x.length);
  frame.count = count;
  frame.x.set(geometry.x.subarray(0, count));
  frame.y.set(geometry.y.subarray(0, count));
  frame.z.set(geometry.z.subarray(0, count));
  frame.scale.fill(1, 0, count);
  frame.active.fill(0, 0, count);
  frame.alpha.fill(1, 0, count);
  frame.rotation.fill(0);
  frame.rotation[0] = 1;
  frame.rotation[4] = 1;
  frame.rotation[8] = 1;
  frame.segmentCount = 0;
}

// 把点 `i` 放到它的球面方向上、距球心 `radial` 的位置。
export function placeDot(
  frame: OrbFrame,
  geometry: OrbGeometry,
  i: number,
  radial: number,
) {
  frame.x[i] = geometry.x[i]! * radial;
  frame.y[i] = geometry.y[i]! * radial;
  frame.z[i] = geometry.z[i]! * radial;
}

export function pushSegment(
  frame: OrbFrame,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  alpha: number,
) {
  const o = frame.segmentCount * SEGMENT_STRIDE;
  if (alpha <= 0.001 || o >= frame.segments.length) {
    return;
  }
  const s = frame.segments;
  s[o] = x1;
  s[o + 1] = y1;
  s[o + 2] = z1;
  s[o + 3] = x2;
  s[o + 4] = y2;
  s[o + 5] = z2;
  s[o + 6] = alpha;
  frame.segmentCount++;
}

// 两点之间的连线；`grow` < 1 时只画出从 `i` 出发的一段。
export function pushDotSegment(
  frame: OrbFrame,
  i: number,
  j: number,
  alpha: number,
  grow = 1,
) {
  const x = frame.x[i]!;
  const y = frame.y[i]!;
  const z = frame.z[i]!;
  pushSegment(
    frame,
    x,
    y,
    z,
    x + (frame.x[j]! - x) * grow,
    y + (frame.y[j]! - y) * grow,
    z + (frame.z[j]! - z) * grow,
    alpha,
  );
}

// 点状态（世界坐标、缩放、活动强度、不透明度）与整体旋转按权重混合；旋转走四元数插值，
// 混合结果仍是纯旋转，所以切换过程中球体不会被拉扁。连线不做插值，而是由绘制层
// 按权重分别淡入淡出两帧的连线。这样切换过程中点阵始终在，不会出现空白帧。
export function blendFrames(
  out: OrbFrame,
  from: OrbFrame,
  to: OrbFrame,
  k: number,
) {
  const count = Math.min(from.count, to.count);
  out.count = count;
  const j = 1 - k;
  for (let i = 0; i < count; i++) {
    out.x[i] = from.x[i]! * j + to.x[i]! * k;
    out.y[i] = from.y[i]! * j + to.y[i]! * k;
    out.z[i] = from.z[i]! * j + to.z[i]! * k;
    out.scale[i] = from.scale[i]! * j + to.scale[i]! * k;
    out.active[i] = from.active[i]! * j + to.active[i]! * k;
    out.alpha[i] = from.alpha[i]! * j + to.alpha[i]! * k;
  }
  blendRotation(out.rotation, from.rotation, to.rotation, k);
  out.segmentCount = 0;
}

// 平滑的 0→1→0 脉冲（环形）：`x` 与中心 `c` 的环形距离在 `width` 内时取值。
export function pulse(x: number, c: number, width: number) {
  let d = Math.abs(x - c);
  d = Math.min(d, 1 - d);
  return bump(d, 0, width);
}

// 平滑的 0→1→0 脉冲（不环绕）。
export function bump(x: number, c: number, width: number) {
  const d = Math.abs(x - c);
  if (d >= width) {
    return 0;
  }
  const v = 1 - d / width;
  return v * v * (3 - 2 * v);
}

// `edge0 > edge1` 时为递减的平滑阶跃。
export function smoothstep(edge0: number, edge1: number, x: number) {
  const v = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return v * v * (3 - 2 * v);
}

// 环形周期位置，结果落在 [0, 1)。
export function wrap(t: number) {
  return t - Math.floor(t);
}
