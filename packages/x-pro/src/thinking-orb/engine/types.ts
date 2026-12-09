/**
 * ThinkingOrb 绘制引擎的纯数据类型。
 *
 * 引擎只描述「某一时刻画什么」，不依赖 Vue、DOM 或 Canvas 之外的任何运行时。
 *
 * 坐标系分两层：
 * - **世界空间**：单位球面，球心在原点。x 向右，y 向上（北极），z 指向观察者；
 *   经度 `atan2(x, z)`，0 正对观察者。Activity 只在世界空间里写点与信号。
 * - **屏幕空间**：世界空间经过 Activity 的整体旋转（自转 / 往复偏航 / 绕进动轴翻滚）后做正交投影，
 *   x 向右、y 向下（与 Canvas 一致），`depth` 是旋转后的 z，越大越靠近观察者。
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
 * 细节档位。
 *
 * `compact` 用于 20px 这类行内尺寸：只画点，不画任何连线，只承诺球体轮廓与运动方向可辨；
 * `full` 用于头像及更大尺寸：允许少量活动连线。两档的点阵规则相同。
 */
export type OrbDetail = "compact" | "full";

/**
 * 球面点阵的静态几何：`count` 个点沿斐波那契球面均匀分布。
 *
 * 下标按纬度从北到南排列（斐波那契点阵的天然顺序），Activity 依赖这一点。
 */
export interface OrbGeometry {
  detail: OrbDetail;
  /** 点数。 */
  count: number;
  /** 点的世界坐标（单位向量）。 */
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** 经度（弧度），`atan2(x, z)`。 */
  lon: Float32Array;
  /** 每个点的固定节拍（0–1，√2 低差异序列，与经度、纬度都不相关），用于「逐个」类动作的先后顺序。 */
  beat: Float32Array;
  /** 每个点的最近邻下标。 */
  neighbor: Uint16Array;
  /** 相邻两点的典型角距（弧度）。 */
  spacing: number;
  /** connecting 的闭环：沿一圈小圆依次取的最近点。 */
  loop: Uint16Array;
}

/**
 * 每帧写入的可复用缓冲区。
 *
 * 点状态放在定长 `Float32Array` 中（容量为点数上限），连线用「容量 + 计数」的方式复用：
 * 每帧不分配数组。
 */
export interface OrbFrame {
  /** 当前点数。 */
  count: number;
  /** 点的世界坐标（Activity 可以让点离开球面）。 */
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** 点半径缩放（不含深度缩放）。 */
  scale: Float32Array;
  /**
   * 活动强度（0–1）：`activeColor` 叠加层的不透明度倍率。
   * 不做两种颜色的逐点插值，见 `paint.ts`。
   */
  active: Float32Array;
  /** 点的不透明度倍率（0–1），默认 1。 */
  alpha: Float32Array;
  /** 视图旋转（世界→视图，行主序 3×3），由 `writeActivityFrame` 写入。 */
  rotation: Float32Array;

  /** 投影结果（由 `projectFrame` 写入）：屏幕坐标（单位空间）。 */
  screenX: Float32Array;
  screenY: Float32Array;
  /** 投影结果：视深，+1 最靠近观察者，-1 在球的正后方。 */
  depth: Float32Array;

  /** 活动色连线（世界空间）：每段 7 个数（x1, y1, z1, x2, y2, z2, alpha）。 */
  segments: Float32Array;
  segmentCount: number;
}

/** 生成某个 Activity 在某一时刻的帧。 */
export interface OrbActivityDefinition {
  /** 代表帧所在的本地时间（秒）。暂停与减少动态效果时都绘制这一帧，它必须单独就能辨认出 Activity。 */
  representative: number;
  /** 整体视图旋转：本地时间（秒）→ 世界→视图的 3×3 旋转（行主序）。必须是纯旋转，球体不能畸变。 */
  rotation: (time: number) => number[];
  /**
   * 写入帧（世界空间）。`time` 是该 Activity 的本地时间（秒），实现必须是 `time` 的纯函数：
   * 同一时刻总是写出同一帧，不使用随机数，也不依赖上一帧。
   */
  write: (
    frame: OrbFrame,
    geometry: OrbGeometry,
    time: number,
    direction: 1 | -1,
  ) => void;
}

/** 绘制时使用的已解析颜色。 */
export interface OrbPalette {
  /** 基础点阵颜色。 */
  dotColor: string;
  /** 活动信号颜色。 */
  activeColor: string;
}
