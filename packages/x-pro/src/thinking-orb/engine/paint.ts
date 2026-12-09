import type { OrbCamera } from "./projection";
import type { OrbFrame, OrbGeometry, OrbPalette } from "./types";

import { CURVE_STRIDE, SEGMENT_STRIDE, TAU } from "./geometry";
import {
  depthAlpha,
  depthScale,
  projectFrame,
  rotateToView,
} from "./projection";

// 单位空间到像素的缩放余量：球半径为 1，汇聚前的节点与波纹最远到约 1.42，
// 再留出线宽与抗锯齿的空间。
export const VIEW_EXTENT = 1.5;

// 骨架大圆的基础不透明度：只作为球体结构提示，不和节点争夺注意力。
const SKELETON_ALPHA = 0.3;
// compact 外轮廓的不透明度。
const RIM_ALPHA = 0.2;
// 直线段的采样段数：足够让跨越前后半球的线段分段衰减。
const LINE_SAMPLES = 6;
// 曲线采样上限（`full` 一整圈 48 段）。
const MAX_SAMPLES = 64;

export interface PaintSurface {
  // CSS 像素尺寸（正方形边长）。
  size: number;
  // 实际使用的像素比，已经被限制在 2 以内。
  dpr: number;
}

export interface PaintLayers {
  // 节点、核与骨架：已经按过渡权重混合好的帧。绘制前会被投影（写入投影字段）。
  base: OrbFrame;
  // 过渡起点帧（只用它的覆盖层）。
  from: OrbFrame | null;
  // 过渡终点帧（只用它的覆盖层）。
  to: OrbFrame;
  // 过渡进度，0 = 完全是 from，1 = 完全是 to。
  progress: number;
}

// 采样点缓冲区：每点 3 个数（屏幕 x、屏幕 y、视深）。
const points = new Float32Array((MAX_SAMPLES + 1) * 3);

// 线条按视深分 4 档：0、1 在后半球，2、3 在前半球。每档一条路径、一个不透明度，
// 后半球线条在节点之前画，前半球线条在中心核之后画。
function depthLevel(z: number) {
  return z < -0.5 ? 0 : z < 0 ? 1 : z < 0.5 ? 2 : 3;
}

function sampleCircle(
  camera: OrbCamera,
  data: Float32Array | readonly number[],
  o: number,
  radius: number,
  start: number,
  end: number,
  samples: number,
) {
  const n = Math.min(
    MAX_SAMPLES,
    Math.max(2, Math.ceil((samples * Math.abs(end - start)) / TAU)),
  );
  for (let k = 0; k <= n; k++) {
    const a = start + ((end - start) * k) / n;
    const c = Math.cos(a) * radius;
    const s = Math.sin(a) * radius;
    rotateToView(
      camera,
      data[o]! + data[o + 3]! * c + data[o + 6]! * s,
      data[o + 1]! + data[o + 4]! * c + data[o + 7]! * s,
      data[o + 2]! + data[o + 5]! * c + data[o + 8]! * s,
      points,
      k * 3,
    );
  }
  return n;
}

function sampleLine(camera: OrbCamera, data: Float32Array, o: number) {
  for (let k = 0; k <= LINE_SAMPLES; k++) {
    const f = k / LINE_SAMPLES;
    rotateToView(
      camera,
      data[o]! + (data[o + 3]! - data[o]!) * f,
      data[o + 1]! + (data[o + 4]! - data[o + 1]!) * f,
      data[o + 2]! + (data[o + 5]! - data[o + 2]!) * f,
      points,
      k * 3,
    );
  }
  return LINE_SAMPLES;
}

// 把采样好的折线按视深分档描边，只画 `front` 指定的半球。
function strokeSamples(
  ctx: CanvasRenderingContext2D,
  n: number,
  front: boolean,
  alpha: number,
  unit: number,
) {
  if (alpha <= 0.001) {
    return;
  }
  const first = front ? 2 : 0;
  for (let level = first; level < first + 2; level++) {
    let drawn = false;
    let pen = false;
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const o = k * 3;
      if (depthLevel((points[o + 2]! + points[o + 5]!) / 2) !== level) {
        pen = false;
        continue;
      }
      if (!pen) {
        ctx.moveTo(points[o]! * unit, points[o + 1]! * unit);
        pen = true;
      }
      ctx.lineTo(points[o + 3]! * unit, points[o + 4]! * unit);
      drawn = true;
    }
    if (drawn) {
      ctx.globalAlpha = alpha * depthAlpha(-0.75 + level * 0.5);
      ctx.stroke();
    }
  }
}

function strokeOverlay(
  ctx: CanvasRenderingContext2D,
  camera: OrbCamera,
  geometry: OrbGeometry,
  frame: OrbFrame,
  front: boolean,
  unit: number,
  weight: number,
) {
  if (weight <= 0.001) {
    return;
  }
  for (let i = 0; i < frame.curveCount; i++) {
    const o = i * CURVE_STRIDE;
    const c = frame.curves;
    const n = sampleCircle(
      camera,
      c,
      o,
      c[o + 9]!,
      c[o + 10]!,
      c[o + 11]!,
      geometry.samples,
    );
    strokeSamples(ctx, n, front, c[o + 12]! * weight, unit);
  }
  for (let i = 0; i < frame.segmentCount; i++) {
    const o = i * SEGMENT_STRIDE;
    const n = sampleLine(camera, frame.segments, o);
    strokeSamples(ctx, n, front, frame.segments[o + 6]! * weight, unit);
  }
}

const skeletonData = new Float32Array(9);

function strokeLines(
  ctx: CanvasRenderingContext2D,
  camera: OrbCamera,
  geometry: OrbGeometry,
  palette: OrbPalette,
  layers: PaintLayers,
  front: boolean,
  unit: number,
  widths: readonly [number, number],
) {
  const { base, from, to, progress } = layers;
  ctx.strokeStyle = palette.dotColor;
  ctx.lineWidth = widths[0];
  for (const circle of geometry.skeleton) {
    skeletonData.set(circle.c, 0);
    skeletonData.set(circle.u, 3);
    skeletonData.set(circle.v, 6);
    const n = sampleCircle(
      camera,
      skeletonData,
      0,
      1,
      0,
      TAU,
      geometry.samples,
    );
    strokeSamples(ctx, n, front, SKELETON_ALPHA * base.skeletonAlpha, unit);
  }
  ctx.strokeStyle = palette.activeColor;
  ctx.lineWidth = widths[1];
  if (from) {
    strokeOverlay(ctx, camera, geometry, from, front, unit, 1 - progress);
  }
  strokeOverlay(ctx, camera, geometry, to, front, unit, from ? progress : 1);
}

function fillDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  active: number,
  palette: OrbPalette,
) {
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  // 骨架色通常是半透明的（colorTextQuaternary）：先按自身不透明度擦掉身后已画的内容，
  // 遮挡才成立，否则中心核与前半球节点会透出身后的节点和线条。
  ctx.globalCompositeOperation = "destination-out";
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  // 再画骨架色，按活动强度叠一层活动色：不需要解析颜色字符串就能混色。
  ctx.fillStyle = palette.dotColor;
  ctx.fill();
  if (active > 0.001) {
    ctx.globalAlpha = alpha * Math.min(1, active);
    ctx.fillStyle = palette.activeColor;
    ctx.fill();
  }
}

// 绘制一帧（画家算法）：
//
// 1. 后半球的骨架与信号线；
// 2. 后半球节点（从远到近）；
// 3. 中心核——不透明，遮挡它身后的一切；
// 4. 前半球的骨架与信号线；
// 5. 前半球节点（从远到近）。
//
// 节点投影半径与不透明度随视深变化。函数不分配帧对象，也不创建渐变。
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
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (size <= 0) {
    return;
  }

  const half = size / 2;
  const unit = half / VIEW_EXTENT;
  const compact = geometry.detail === "compact";
  ctx.setTransform(dpr, 0, 0, dpr, half * dpr, half * dpr);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const { base } = layers;
  const camera = projectFrame(base);
  const widths = [
    compact ? 0.75 : Math.max(0.8, size / 72),
    compact ? 1 : Math.max(1.25, size / 48),
  ] as const;

  if (geometry.rim) {
    ctx.strokeStyle = palette.dotColor;
    ctx.lineWidth = widths[0];
    ctx.globalAlpha = RIM_ALPHA * base.skeletonAlpha;
    ctx.beginPath();
    ctx.arc(0, 0, unit, 0, TAU);
    ctx.stroke();
  }

  strokeLines(ctx, camera, geometry, palette, layers, false, unit, widths);

  const nodeRadius = geometry.nodeRadius * unit;
  const drawNode = (i: number) => {
    const z = base.depth[i]!;
    fillDot(
      ctx,
      base.screenX[i]! * unit,
      base.screenY[i]! * unit,
      nodeRadius * base.nodeScale[i]! * depthScale(z),
      depthAlpha(z),
      base.nodeActive[i]!,
      palette,
    );
  };

  let k = 0;
  for (; k < base.nodeCount && base.depth[base.order[k]!]! < 0; k++) {
    drawNode(base.order[k]!);
  }

  fillDot(
    ctx,
    0,
    0,
    geometry.coreRadius * unit * base.coreScale,
    1,
    base.coreActive,
    palette,
  );

  strokeLines(ctx, camera, geometry, palette, layers, true, unit, widths);

  for (; k < base.nodeCount; k++) {
    drawNode(base.order[k]!);
  }

  ctx.globalAlpha = 1;
}
