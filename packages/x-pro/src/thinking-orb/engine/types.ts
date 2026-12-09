/**
 * ThinkingOrb 绘制引擎的纯数据类型。
 *
 * 引擎只描述「某一时刻画什么」，不依赖 Vue、DOM 或 Canvas 之外的任何运行时。
 *
 * 坐标系分两层：
 * - **世界空间**：单位球面，球心（中心核）在原点。x 向右，y 向上（北极），z 指向观察者；
 *   经度 `atan2(x, z)`，0 正对观察者。Activity 只在世界空间里写节点与信号。
 * - **屏幕空间**：世界空间经过「偏航 → 固定仰角」旋转后做正交投影，x 向右、y 向下
 *   （与 Canvas 一致），`depth` 是旋转后的 z，越大越靠近观察者。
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
 * `compact` 用于 20px 这类行内尺寸：6 个节点（正八面体顶点）、线条最少，只承诺
 * 球体轮廓与运动方向可辨；`full` 用于头像及更大尺寸：12 个节点（正二十面体顶点）。
 */
export type OrbDetail = "compact" | "full";

/** 球面上一个节点的静态几何（世界空间单位向量）。 */
export interface OrbNodeGeometry {
  x: number;
  y: number;
  z: number;
  /** 经度（弧度），`atan2(x, z)`。 */
  lon: number;
}

/**
 * 一条圆形曲线：`c + r · (u·cosθ + v·sinθ)`，`u`、`v` 为正交单位向量。
 * 骨架大圆、纬度带、信号弧都用它表示。
 */
export interface OrbCircle {
  c: readonly [number, number, number];
  u: readonly [number, number, number];
  v: readonly [number, number, number];
}

export interface OrbGeometry {
  detail: OrbDetail;
  /** 球面节点。 */
  nodes: readonly OrbNodeGeometry[];
  /** 每个节点的对径节点下标。 */
  antipode: readonly number[];
  /** 不重复的对径节点对（thinking 的试探轴）。 */
  axes: readonly (readonly [number, number])[];
  /** 非极点节点按经度从小到大排列的下标（responding 的推进顺序）。 */
  byLon: readonly number[];
  /** 一条由相邻边组成的闭环（connecting）。 */
  loop: readonly number[];
  /** 骨架大圆（赤道 + 经线）。 */
  skeleton: readonly OrbCircle[];
  /** 是否额外绘制球体外轮廓（compact 用它补足轮廓）。 */
  rim: boolean;
  /** 节点的基础半径（单位空间）。 */
  nodeRadius: number;
  /** 中心核的基础半径（单位空间）。 */
  coreRadius: number;
  /** 一整圈曲线的采样段数。 */
  samples: number;
}

/**
 * 每帧写入的可复用缓冲区。
 *
 * 节点状态放在定长 `Float32Array` 中，覆盖层用「容量 + 计数」的方式复用，绘制顺序用
 * 定长 `Uint8Array`：每帧不分配数组。
 */
export interface OrbFrame {
  /** 节点数量。 */
  nodeCount: number;
  /** 节点的世界坐标。 */
  nodeX: Float32Array;
  nodeY: Float32Array;
  nodeZ: Float32Array;
  /** 节点半径缩放（相对 `geometry.nodeRadius`，不含深度缩放）。 */
  nodeScale: Float32Array;
  /** 节点的活动强度，0 = 骨架色，1 = 活动色。 */
  nodeActive: Float32Array;
  /** 中心核半径缩放。 */
  coreScale: number;
  /** 中心核活动强度。 */
  coreActive: number;
  /** 骨架大圆的不透明度倍率。 */
  skeletonAlpha: number;
  /** 偏航角（弧度），在 ±`MAX_YAW` 之间往复。 */
  yaw: number;

  /** 投影结果（由 `projectFrame` 写入）：屏幕坐标。 */
  screenX: Float32Array;
  screenY: Float32Array;
  /** 投影结果：视深，+1 最靠近观察者，-1 在球的正后方。 */
  depth: Float32Array;
  /** 投影结果：按视深从后到前排列的节点下标（画家算法的绘制顺序）。 */
  order: Uint8Array;

  /** 活动色线段（世界空间）：每段 7 个数（x1, y1, z1, x2, y2, z2, alpha）。 */
  segments: Float32Array;
  segmentCount: number;
  /**
   * 活动色圆弧（世界空间）：每段 13 个数
   * （cx, cy, cz, ux, uy, uz, vx, vy, vz, radius, start, end, alpha）。
   */
  curves: Float32Array;
  curveCount: number;
}

/** 生成某个 Activity 在某一周期位置的帧。 */
export interface OrbActivityDefinition {
  /** 一个完整周期的时长（秒，speed = 1 时），取值 2.4–3.6。 */
  period: number;
  /**
   * 代表帧所在的周期位置（0–1）。暂停与减少动态效果时都绘制这一帧，
   * 它必须单独就能辨认出 Activity。
   */
  representative: number;
  /**
   * 写入帧（世界空间与偏航角）。`t` 为周期位置（0–1），实现必须是 `t` 的纯函数，
   * 且 `t = 0` 与 `t = 1` 的结果一致，以保证无缝循环。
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
