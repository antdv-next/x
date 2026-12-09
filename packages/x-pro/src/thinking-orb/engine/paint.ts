import type { OrbFrame, OrbGeometry, OrbPalette } from "./types";

import { TAU } from "./geometry";

/**
 * 单位空间到像素的缩放余量：波纹最远到 1.42，再留出线宽与抗锯齿的空间。
 */
const VIEW_EXTENT = 1.5;

/** 骨架圆的基础不透明度：只作为轮廓提示，不和节点争夺注意力。 */
const RING_BASE_ALPHA = 0.32;

export interface PaintSurface {
  /** CSS 像素尺寸（正方形边长）。 */
  size: number;
  /** 实际使用的像素比，已经被限制在 2 以内。 */
  dpr: number;
}

export interface PaintLayers {
  /** 节点、核与骨架圆：已经按过渡权重混合好的帧。 */
  base: OrbFrame;
  /** 过渡起点帧（只用它的覆盖层）。 */
  from: OrbFrame | null;
  /** 过渡终点帧（只用它的覆盖层）。 */
  to: OrbFrame;
  /** 过渡进度，0 = 完全是 from，1 = 完全是 to。 */
  progress: number;
}

function strokeOverlay(
  ctx: CanvasRenderingContext2D,
  frame: OrbFrame,
  unit: number,
  weight: number,
) {
  if (weight <= 0.001) {
    return;
  }
  for (let i = 0; i < frame.segmentCount; i++) {
    const o = i * 5;
    ctx.globalAlpha = frame.segments[o + 4]! * weight;
    ctx.beginPath();
    ctx.moveTo(frame.segments[o]! * unit, frame.segments[o + 1]! * unit);
    ctx.lineTo(frame.segments[o + 2]! * unit, frame.segments[o + 3]! * unit);
    ctx.stroke();
  }
  for (let i = 0; i < frame.ringCount; i++) {
    const o = i * 2;
    ctx.globalAlpha = frame.rings[o + 1]! * weight;
    ctx.beginPath();
    ctx.arc(0, 0, frame.rings[o]! * unit, 0, TAU);
    ctx.stroke();
  }
  for (let i = 0; i < frame.arcCount; i++) {
    const o = i * 4;
    ctx.globalAlpha = frame.arcs[o + 3]! * weight;
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      frame.arcs[o]! * unit,
      frame.arcs[o + 1]!,
      frame.arcs[o + 2]!,
    );
    ctx.stroke();
  }
}

function fillDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  active: number,
  palette: OrbPalette,
) {
  // 先画骨架色，再按活动强度叠一层活动色：不需要解析颜色字符串就能混色。
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette.dotColor;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
  if (active > 0.001) {
    ctx.globalAlpha = Math.min(1, active);
    ctx.fillStyle = palette.activeColor;
    ctx.fill();
  }
}

/**
 * 绘制一帧。函数只读取传入的帧，不分配新的帧对象，也不创建渐变。
 */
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

  const { base, from, to, progress } = layers;

  // 骨架圆。
  ctx.lineWidth = compact ? 0.75 : 1;
  ctx.strokeStyle = palette.dotColor;
  ctx.globalAlpha = RING_BASE_ALPHA * base.ringAlpha;
  ctx.beginPath();
  ctx.arc(0, 0, geometry.ringRadius * unit, 0, TAU);
  ctx.stroke();

  // 活动信号：线段、圆环、圆弧。
  ctx.strokeStyle = palette.activeColor;
  ctx.lineWidth = compact ? 1 : Math.max(1.25, size / 48);
  if (from) {
    strokeOverlay(ctx, from, unit, 1 - progress);
  }
  strokeOverlay(ctx, to, unit, from ? progress : 1);

  // 节点。
  const nodeRadius = geometry.nodeRadius * unit;
  for (let i = 0; i < base.nodeCount; i++) {
    fillDot(
      ctx,
      base.nodeX[i]! * unit,
      base.nodeY[i]! * unit,
      nodeRadius * base.nodeScale[i]!,
      base.nodeActive[i]!,
      palette,
    );
  }

  // 中心核。
  fillDot(
    ctx,
    0,
    0,
    geometry.coreRadius * unit * base.coreScale,
    base.coreActive,
    palette,
  );

  ctx.globalAlpha = 1;
}
