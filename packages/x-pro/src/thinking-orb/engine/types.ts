/**
 * ThinkingOrb 绘制引擎的纯数据类型。
 *
 * 引擎只描述「某一时刻画什么」，不依赖 Vue、DOM 或 Canvas 之外的任何运行时。
 * 所有坐标都在单位空间里：圆心为 (0, 0)，节点环半径为 1，y 轴向下（与 Canvas 一致）。
 */

export type OrbActivity =
  | "thinking"
  | "searching"
  | "solving"
  | "working"
  | "connecting"
  | "listening"
  | "responding";

/**
 * 几何细节档位。
 *
 * `compact` 用于 20px 这类行内尺寸：节点更少、更大，线条更少，但保留每种 Activity 的
 * 辨识特征；`full` 用于头像及更大尺寸。
 */
export type OrbDetail = "compact" | "full";

/** 一个环上节点的静态几何。 */
export interface OrbNodeGeometry {
  /** 节点在环上的角度（弧度），0 指向 12 点方向，顺时针递增。 */
  angle: number;
  /** 节点的静态 x 坐标。 */
  x: number;
  /** 节点的静态 y 坐标。 */
  y: number;
}

export interface OrbGeometry {
  detail: OrbDetail;
  /** 环上节点。 */
  nodes: readonly OrbNodeGeometry[];
  /** 环上节点的基础半径（单位空间）。 */
  nodeRadius: number;
  /** 中心核的基础半径（单位空间）。 */
  coreRadius: number;
  /** 节点环外框（骨架圆）所在半径。 */
  ringRadius: number;
}

/**
 * 每帧写入的可复用缓冲区。
 *
 * 为避免每帧分配对象，节点状态放在定长 `Float32Array` 中，线段与圆环用「容量 + 计数」的方式复用。
 */
export interface OrbFrame {
  /** 节点数量。 */
  nodeCount: number;
  /** 节点 x 坐标。 */
  nodeX: Float32Array;
  /** 节点 y 坐标。 */
  nodeY: Float32Array;
  /** 节点半径缩放（相对 `geometry.nodeRadius`）。 */
  nodeScale: Float32Array;
  /** 节点的活动强度，0 = 骨架色，1 = 活动色。 */
  nodeActive: Float32Array;
  /** 中心核半径缩放。 */
  coreScale: number;
  /** 中心核活动强度。 */
  coreActive: number;
  /** 骨架圆的不透明度倍率。 */
  ringAlpha: number;
  /** 活动色线段：每段 5 个数（x1, y1, x2, y2, alpha）。 */
  segments: Float32Array;
  segmentCount: number;
  /** 活动色圆环：每个 2 个数（radius, alpha）。 */
  rings: Float32Array;
  ringCount: number;
  /** 活动色圆弧：每段 4 个数（radius, startAngle, endAngle, alpha），角度为 Canvas 弧度。 */
  arcs: Float32Array;
  arcCount: number;
}

/** 生成某个 Activity 在某一周期位置的帧。 */
export interface OrbActivityDefinition {
  /** 一个完整周期的时长（秒，speed = 1 时）。 */
  period: number;
  /**
   * 代表帧所在的周期位置（0–1）。暂停与减少动态效果时都绘制这一帧，
   * 它必须单独就能辨认出 Activity。
   */
  representative: number;
  /**
   * 写入帧。`t` 为周期位置（0–1），实现必须是 `t` 的纯函数，且 `t = 0` 与 `t = 1`
   * 的结果一致，以保证无缝循环。
   */
  write: (
    frame: OrbFrame,
    geometry: OrbGeometry,
    t: number,
    direction: 1 | -1,
  ) => void;
}

/** 绘制时使用的已解析颜色。 */
export interface OrbPalette {
  /** 节点与骨架颜色。 */
  dotColor: string;
  /** 活动信号颜色。 */
  activeColor: string;
}
