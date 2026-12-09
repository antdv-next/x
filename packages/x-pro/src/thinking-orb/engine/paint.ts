import type { OrbCamera } from "./projection";
import type { OrbFrame, OrbGeometry, OrbPalette } from "./types";

import {
  baseDotRadius,
  MAX_DOTS,
  MIN_DOT_RADIUS,
  SEGMENT_STRIDE,
  TAU,
} from "./geometry";
import {
  depthAlpha,
  depthRadius,
  projectFrame,
  rotateToView,
} from "./projection";

// 单位空间到像素的缩放余量：球半径为 1，汇聚前的点最远到约 1.22，再留出点半径与抗锯齿。
export const VIEW_EXTENT = 1.32;

// 不透明度量化档数。同一档、同一种墨的点合并成一条路径一次填充：同色墨的 source-over
// 混合与先后顺序无关，所以桶内既不需要排序，也不需要逐点 fill。
export const ALPHA_LEVELS = 12;

export interface PaintSurface {
  // CSS 像素尺寸（正方形边长）。
  size: number;
  // 实际使用的像素比，已经被限制在 2 以内。
  dpr: number;
}

export interface PaintLayers {
  // 点阵：已经按过渡权重混合好的帧。绘制前会被投影（写入投影字段）。
  base: OrbFrame;
  // 过渡起点帧（只用它的连线）。
  from: OrbFrame | null;
  // 过渡终点帧（只用它的连线）。
  to: OrbFrame;
  // 过渡进度，0 = 完全是 from，1 = 完全是 to。
  progress: number;
}

// 每帧复用的缓冲区。
const radius = new Float32Array(MAX_DOTS);
const inkLevel = new Uint8Array(MAX_DOTS);
const activeLevel = new Uint8Array(MAX_DOTS);
const ends = new Float32Array(6);

function quantize(alpha: number) {
  return Math.round(Math.min(1, Math.max(0, alpha)) * ALPHA_LEVELS);
}

// 按不透明度档位填充一个桶里的一层墨。
function fillLayer(
  ctx: CanvasRenderingContext2D,
  frame: OrbFrame,
  levels: Uint8Array,
  front: boolean,
  unit: number,
) {
  for (let level = 1; level <= ALPHA_LEVELS; level++) {
    let any = false;
    ctx.beginPath();
    for (let i = 0; i < frame.count; i++) {
      if (levels[i] !== level || frame.depth[i]! >= 0 !== front) {
        continue;
      }
      const x = frame.screenX[i]! * unit;
      const y = frame.screenY[i]! * unit;
      const r = radius[i]!;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
      any = true;
    }
    if (any) {
      ctx.globalAlpha = level / ALPHA_LEVELS;
      ctx.fill();
    }
  }
}

// 连线按中点视深归入前后桶，不透明度随视深衰减。
function strokeSegments(
  ctx: CanvasRenderingContext2D,
  camera: OrbCamera,
  frame: OrbFrame,
  front: boolean,
  unit: number,
  weight: number,
) {
  if (weight <= 0.001) {
    return;
  }
  const s = frame.segments;
  for (let k = 0; k < frame.segmentCount; k++) {
    const o = k * SEGMENT_STRIDE;
    rotateToView(camera, s[o]!, s[o + 1]!, s[o + 2]!, ends, 0);
    rotateToView(camera, s[o + 3]!, s[o + 4]!, s[o + 5]!, ends, 3);
    const mid = (ends[2]! + ends[5]!) / 2;
    if (mid >= 0 !== front) {
      continue;
    }
    const alpha = s[o + 6]! * weight * depthAlpha(mid);
    if (alpha <= 0.001) {
      continue;
    }
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(ends[0]! * unit, ends[1]! * unit);
    ctx.lineTo(ends[3]! * unit, ends[4]! * unit);
    ctx.stroke();
  }
}

// 绘制一帧。整颗球只有点：不画中心核、骨架大圆、轮廓线或光晕。
//
// 立体感由三条深度线索共同建立：
// - 深度缩放：点的投影半径 × `0.5 + 1.4d`；
// - 深度明度：不透明度 `max(0, (d - 0.3) / 0.7)`；
// - 前后遮挡：点按视深正负分成后、前两桶，先画后半球再画前半球；前半球的点先擦掉
//   自己身后的内容再上色，`dotColor` 是半透明色时遮挡也成立。
//
// 每个桶内先铺 `dotColor` 层，再叠 `activeColor` 层。信号强度只用活动色叠加层的
// 不透明度表达，不做两种颜色的逐点插值——同一层是同一种墨，混合与顺序无关，
// 所以不需要逐点排序，整帧是 O(n)。函数不分配对象，也不创建渐变。
export function paintOrb(
  ctx: CanvasRenderingContext2D,
  surface: PaintSurface,
  geometry: OrbGeometry,
  palette: OrbPalette,
  layers: PaintLayers,
) {
  const { size, dpr } = surface;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (size <= 0) {
    return;
  }

  const half = size / 2;
  const unit = half / VIEW_EXTENT;
  ctx.setTransform(dpr, 0, 0, dpr, half * dpr, half * dpr);
  ctx.lineCap = "round";

  const { base, from, to, progress } = layers;
  const camera = projectFrame(base);
  const rs = baseDotRadius(size, geometry.count);
  for (let i = 0; i < base.count; i++) {
    const z = base.depth[i]!;
    const a = depthAlpha(z) * base.alpha[i]!;
    radius[i] = Math.max(MIN_DOT_RADIUS, rs * depthRadius(z) * base.scale[i]!);
    inkLevel[i] = quantize(a);
    activeLevel[i] = quantize(a * base.active[i]!);
  }
  ctx.lineWidth = Math.max(0.5, rs * 0.8);

  for (const front of [false, true]) {
    if (front) {
      // 前半球的点先按自身不透明度擦掉身后已画的内容。
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "#000";
      fillLayer(ctx, base, inkLevel, true, unit);
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.fillStyle = palette.dotColor;
    fillLayer(ctx, base, inkLevel, front, unit);
    ctx.strokeStyle = palette.activeColor;
    if (from) {
      strokeSegments(ctx, camera, from, front, unit, 1 - progress);
    }
    strokeSegments(ctx, camera, to, front, unit, from ? progress : 1);
    ctx.fillStyle = palette.activeColor;
    fillLayer(ctx, base, activeLevel, front, unit);
  }

  ctx.globalAlpha = 1;
}
