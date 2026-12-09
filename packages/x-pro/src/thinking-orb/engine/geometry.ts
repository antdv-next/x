import type {
  OrbCircle,
  OrbDetail,
  OrbFrame,
  OrbGeometry,
  OrbNodeGeometry,
} from "./types";

// 低于这个 CSS 像素尺寸时使用 `compact` 几何。
export const COMPACT_THRESHOLD = 36;

// 节点上限（`full` 的二十面体顶点数）。
export const MAX_NODES = 12;

// 每帧线段 / 曲线容量，按所有 Activity 的最大需求预留。
const SEGMENT_CAPACITY = 24;
const CURVE_CAPACITY = 4;
export const SEGMENT_STRIDE = 7;
export const CURVE_STRIDE = 13;

export const TAU = Math.PI * 2;

const geometryCache = new Map<OrbDetail, OrbGeometry>();

export function resolveDetail(cssSize: number): OrbDetail {
  return cssSize < COMPACT_THRESHOLD ? "compact" : "full";
}

function node(lat: number, lon: number): OrbNodeGeometry {
  const r = Math.cos(lat);
  const x = r * Math.sin(lon);
  const z = r * Math.cos(lon);
  // 极点处 x、z 都是 0，经度没有意义：统一记为 0。
  return { x, y: Math.sin(lat), z, lon: r > 1e-6 ? Math.atan2(x, z) : 0 };
}

// 过两极、经度为 `lon` 的经线大圆。
function meridian(lon: number): OrbCircle {
  return { c: [0, 0, 0], u: [0, 1, 0], v: [Math.sin(lon), 0, Math.cos(lon)] };
}

const EQUATOR: OrbCircle = { c: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1] };

// `full`：正二十面体的 12 个顶点——南北极各一个，北纬、南纬 26.57° 各一圈 5 个，
// 两圈错开 36°。这是 12 个点在球面上最均匀的分布，两两角距不小于 63.4°。
//
// `compact`：正八面体的 6 个顶点——两极 + 赤道上 4 个（经度 45° 起，每 90° 一个），
// 两两角距不小于 90°，20px 下仍能各自分辨。
function buildNodes(detail: OrbDetail): OrbNodeGeometry[] {
  const nodes: OrbNodeGeometry[] = [node(Math.PI / 2, 0)];
  if (detail === "compact") {
    for (let k = 0; k < 4; k++) {
      nodes.push(node(0, Math.PI / 4 + (k * Math.PI) / 2));
    }
  } else {
    const lat = Math.atan(0.5);
    const step = TAU / 5;
    for (let k = 0; k < 5; k++) {
      nodes.push(node(lat, step / 2 + k * step));
    }
    for (let k = 0; k < 5; k++) {
      nodes.push(node(-lat, k * step));
    }
  }
  nodes.push(node(-Math.PI / 2, 0));
  return nodes;
}

// 基础结构「球面星格」：球面节点 + 中心核 + 极淡的骨架大圆。
//
// 所有 Activity 都在这同一套几何上运动，切换时身份保持连续。
export function getGeometry(detail: OrbDetail): OrbGeometry {
  const cached = geometryCache.get(detail);
  if (cached) {
    return cached;
  }

  const nodes = buildNodes(detail);
  const antipode = nodes.map((a, i) => {
    let best = i;
    let bestDot = 2;
    nodes.forEach((b, j) => {
      const dot = a.x * b.x + a.y * b.y + a.z * b.z;
      if (dot < bestDot) {
        bestDot = dot;
        best = j;
      }
    });
    return best;
  });
  const axes = antipode
    .map((j, i) => [i, j] as const)
    .filter(([i, j]) => i < j);

  const compact = detail === "compact";
  const geometry: OrbGeometry = {
    detail,
    nodes,
    antipode,
    axes,
    byLon: nodes
      .map((_, i) => i)
      .filter(i => Math.abs(nodes[i]!.y) < 0.99)
      .sort((a, b) => nodes[a]!.lon - nodes[b]!.lon),
    // compact：赤道上的 4 个节点；full：两圈节点之间的 10 条边组成的锯齿闭环。
    loop: compact ? [1, 2, 3, 4] : [6, 1, 7, 2, 8, 3, 9, 4, 10, 5],
    skeleton: compact
      ? [EQUATOR]
      : [EQUATOR, meridian(Math.PI / 4), meridian((Math.PI * 3) / 4)],
    rim: compact,
    nodeRadius: compact ? 0.17 : 0.105,
    coreRadius: compact ? 0.2 : 0.16,
    samples: compact ? 20 : 48,
  };
  geometryCache.set(detail, geometry);
  return geometry;
}

export function createFrame(nodeCount = MAX_NODES): OrbFrame {
  return {
    nodeCount,
    nodeX: new Float32Array(nodeCount),
    nodeY: new Float32Array(nodeCount),
    nodeZ: new Float32Array(nodeCount),
    nodeScale: new Float32Array(nodeCount),
    nodeActive: new Float32Array(nodeCount),
    coreScale: 1,
    coreActive: 0,
    skeletonAlpha: 1,
    yaw: 0,
    screenX: new Float32Array(nodeCount),
    screenY: new Float32Array(nodeCount),
    depth: new Float32Array(nodeCount),
    order: new Uint8Array(nodeCount),
    segments: new Float32Array(SEGMENT_CAPACITY * SEGMENT_STRIDE),
    segmentCount: 0,
    curves: new Float32Array(CURVE_CAPACITY * CURVE_STRIDE),
    curveCount: 0,
  };
}

// 把帧重置为静止的基础轮廓。
export function resetFrame(frame: OrbFrame, geometry: OrbGeometry) {
  frame.nodeCount = geometry.nodes.length;
  for (let i = 0; i < frame.nodeCount; i++) {
    const n = geometry.nodes[i]!;
    frame.nodeX[i] = n.x;
    frame.nodeY[i] = n.y;
    frame.nodeZ[i] = n.z;
    frame.nodeScale[i] = 1;
    frame.nodeActive[i] = 0;
  }
  frame.coreScale = 1;
  frame.coreActive = 0;
  frame.skeletonAlpha = 1;
  frame.yaw = 0;
  frame.segmentCount = 0;
  frame.curveCount = 0;
}

// 把节点 `i` 放到 `geometry.nodes[i]` 方向、距球心 `radial` 的位置。
export function placeNode(
  frame: OrbFrame,
  geometry: OrbGeometry,
  i: number,
  radial: number,
) {
  const n = geometry.nodes[i]!;
  frame.nodeX[i] = n.x * radial;
  frame.nodeY[i] = n.y * radial;
  frame.nodeZ[i] = n.z * radial;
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

// 两个节点之间的弦。
export function pushNodeSegment(
  frame: OrbFrame,
  i: number,
  j: number,
  alpha: number,
  grow = 1,
) {
  const x = frame.nodeX[i]!;
  const y = frame.nodeY[i]!;
  const z = frame.nodeZ[i]!;
  pushSegment(
    frame,
    x,
    y,
    z,
    x + (frame.nodeX[j]! - x) * grow,
    y + (frame.nodeY[j]! - y) * grow,
    z + (frame.nodeZ[j]! - z) * grow,
    alpha,
  );
}

export function pushCurve(
  frame: OrbFrame,
  circle: OrbCircle,
  radius: number,
  start: number,
  end: number,
  alpha: number,
) {
  const o = frame.curveCount * CURVE_STRIDE;
  if (alpha <= 0.001 || radius <= 0.001 || o >= frame.curves.length) {
    return;
  }
  const s = frame.curves;
  s[o] = circle.c[0];
  s[o + 1] = circle.c[1];
  s[o + 2] = circle.c[2];
  s[o + 3] = circle.u[0];
  s[o + 4] = circle.u[1];
  s[o + 5] = circle.u[2];
  s[o + 6] = circle.v[0];
  s[o + 7] = circle.v[1];
  s[o + 8] = circle.v[2];
  s[o + 9] = radius;
  s[o + 10] = start;
  s[o + 11] = end;
  s[o + 12] = alpha;
  frame.curveCount++;
}

// 节点状态（世界坐标、缩放、活动强度）与偏航角按权重混合；线段与曲线不做插值，
// 而是各自按权重淡入淡出，由绘制层分别叠加两帧的覆盖层。这样切换过程中基础轮廓始终在，
// 不会出现空白帧。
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
    out.nodeZ[i] = from.nodeZ[i]! * j + to.nodeZ[i]! * k;
    out.nodeScale[i] = from.nodeScale[i]! * j + to.nodeScale[i]! * k;
    out.nodeActive[i] = from.nodeActive[i]! * j + to.nodeActive[i]! * k;
  }
  out.coreScale = from.coreScale * j + to.coreScale * k;
  out.coreActive = from.coreActive * j + to.coreActive * k;
  out.skeletonAlpha = from.skeletonAlpha * j + to.skeletonAlpha * k;
  out.yaw = from.yaw * j + to.yaw * k;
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

export function smoothstep(edge0: number, edge1: number, x: number) {
  const v = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return v * v * (3 - 2 * v);
}

// 环形周期位置，结果落在 [0, 1)。
export function wrap(t: number) {
  return t - Math.floor(t);
}
