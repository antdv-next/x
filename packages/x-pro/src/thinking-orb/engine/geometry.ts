import type { OrbDetail, OrbFrame, OrbGeometry } from "./types";

/** 低于这个 CSS 像素尺寸时使用 `compact` 几何。 */
export const COMPACT_THRESHOLD = 36;

/** 每种档位的线段 / 圆环 / 圆弧容量，按所有 Activity 的最大需求预留。 */
const SEGMENT_CAPACITY = 16;
const RING_CAPACITY = 4;
const ARC_CAPACITY = 4;

export const TAU = Math.PI * 2;

const geometryCache = new Map<OrbDetail, OrbGeometry>();

export function resolveDetail(cssSize: number): OrbDetail {
  return cssSize < COMPACT_THRESHOLD ? "compact" : "full";
}

/**
 * 基础轮廓：一圈等距节点 + 中心核 + 一条极淡的骨架圆。
 *
 * `full` 用 8 个节点，`compact` 用 6 个：20px 下 8 个节点会挤成一圈灰边，6 个仍能各自分辨。
 * 第一个节点固定在 12 点方向，所有 Activity 都围绕这同一套几何运动，切换时身份保持连续。
 */
export function getGeometry(detail: OrbDetail): OrbGeometry {
  const cached = geometryCache.get(detail);
  if (cached) {
    return cached;
  }

  const count = detail === "compact" ? 6 : 8;
  const nodes = Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * TAU;
    return { angle, x: Math.sin(angle), y: -Math.cos(angle) };
  });

  const geometry: OrbGeometry = {
    detail,
    nodes,
    nodeRadius: detail === "compact" ? 0.2 : 0.13,
    coreRadius: detail === "compact" ? 0.26 : 0.18,
    ringRadius: 1,
  };
  geometryCache.set(detail, geometry);
  return geometry;
}

export function createFrame(nodeCount = 8): OrbFrame {
  return {
    nodeCount,
    nodeX: new Float32Array(nodeCount),
    nodeY: new Float32Array(nodeCount),
    nodeScale: new Float32Array(nodeCount),
    nodeActive: new Float32Array(nodeCount),
    coreScale: 1,
    coreActive: 0,
    ringAlpha: 1,
    segments: new Float32Array(SEGMENT_CAPACITY * 5),
    segmentCount: 0,
    rings: new Float32Array(RING_CAPACITY * 2),
    ringCount: 0,
    arcs: new Float32Array(ARC_CAPACITY * 4),
    arcCount: 0,
  };
}

/** 把帧重置为静止的基础轮廓。 */
export function resetFrame(frame: OrbFrame, geometry: OrbGeometry) {
  frame.nodeCount = geometry.nodes.length;
  for (let i = 0; i < frame.nodeCount; i++) {
    const node = geometry.nodes[i]!;
    frame.nodeX[i] = node.x;
    frame.nodeY[i] = node.y;
    frame.nodeScale[i] = 1;
    frame.nodeActive[i] = 0;
  }
  frame.coreScale = 1;
  frame.coreActive = 0;
  frame.ringAlpha = 1;
  frame.segmentCount = 0;
  frame.ringCount = 0;
  frame.arcCount = 0;
}

export function pushSegment(
  frame: OrbFrame,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  alpha: number,
) {
  if (alpha <= 0.001 || frame.segmentCount * 5 >= frame.segments.length) {
    return;
  }
  const offset = frame.segmentCount * 5;
  frame.segments[offset] = x1;
  frame.segments[offset + 1] = y1;
  frame.segments[offset + 2] = x2;
  frame.segments[offset + 3] = y2;
  frame.segments[offset + 4] = alpha;
  frame.segmentCount++;
}

export function pushRing(frame: OrbFrame, radius: number, alpha: number) {
  if (alpha <= 0.001 || frame.ringCount * 2 >= frame.rings.length) {
    return;
  }
  const offset = frame.ringCount * 2;
  frame.rings[offset] = radius;
  frame.rings[offset + 1] = alpha;
  frame.ringCount++;
}

export function pushArc(
  frame: OrbFrame,
  radius: number,
  start: number,
  end: number,
  alpha: number,
) {
  if (alpha <= 0.001 || frame.arcCount * 4 >= frame.arcs.length) {
    return;
  }
  const offset = frame.arcCount * 4;
  frame.arcs[offset] = radius;
  frame.arcs[offset + 1] = start;
  frame.arcs[offset + 2] = end;
  frame.arcs[offset + 3] = alpha;
  frame.arcCount++;
}

/**
 * 节点状态按权重混合；线段、圆环、圆弧不做插值，而是各自按权重淡入淡出，
 * 由绘制层分别叠加两帧的覆盖层。这样切换过程中基础轮廓始终在，不会出现空白帧。
 */
export function blendNodes(
  out: OrbFrame,
  from: OrbFrame,
  to: OrbFrame,
  k: number,
) {
  const count = Math.min(from.nodeCount, to.nodeCount);
  out.nodeCount = count;
  const j = 1 - k;
  for (let i = 0; i < count; i++) {
    out.nodeX[i] = from.nodeX[i]! * j + to.nodeX[i]! * k;
    out.nodeY[i] = from.nodeY[i]! * j + to.nodeY[i]! * k;
    out.nodeScale[i] = from.nodeScale[i]! * j + to.nodeScale[i]! * k;
    out.nodeActive[i] = from.nodeActive[i]! * j + to.nodeActive[i]! * k;
  }
  out.coreScale = from.coreScale * j + to.coreScale * k;
  out.coreActive = from.coreActive * j + to.coreActive * k;
  out.ringAlpha = from.ringAlpha * j + to.ringAlpha * k;
}

/** 平滑的 0→1→0 脉冲：`x` 与中心 `c` 的环形距离在 `width` 内时取值。 */
export function pulse(x: number, c: number, width: number) {
  let d = Math.abs(x - c);
  d = Math.min(d, 1 - d);
  if (d >= width) {
    return 0;
  }
  const v = 1 - d / width;
  return v * v * (3 - 2 * v);
}

/** 线性脉冲（不环绕）。 */
export function bump(x: number, c: number, width: number) {
  const d = Math.abs(x - c);
  if (d >= width) {
    return 0;
  }
  const v = 1 - d / width;
  return v * v * (3 - 2 * v);
}

export function smoothstep(edge0: number, edge1: number, x: number) {
  const v = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return v * v * (3 - 2 * v);
}

/** 环形周期位置，结果落在 [0, 1)。 */
export function wrap(t: number) {
  return t - Math.floor(t);
}
