import type { CSSProperties } from "vue";

import type {
  SemanticClassNamesType,
  SemanticStylesType,
} from "../_util/semantic";
import type { OrbActivity } from "./engine/types";

/**
 * Agent 正在进行的持续活动。
 *
 * 只表达「进行中」，不包含成功、失败、取消等终态。
 */
export type ThinkingOrbActivity = OrbActivity;

/** 预设尺寸：`inline` 默认 20px，`avatar` 默认 64px；也可直接传像素数。 */
export type ThinkingOrbSize = "inline" | "avatar" | number;

export interface ThinkingOrbProps {
  /** 组件样式前缀。 */
  prefixCls?: string;
  /** 根元素 class。 */
  rootClass?: string;
  /**
   * 当前持续活动。
   *
   * @default 'thinking'
   */
  activity?: ThinkingOrbActivity;
  /**
   * 尺寸。
   *
   * @default 'avatar'
   */
  size?: ThinkingOrbSize;
  /**
   * 动画速度倍率，限制在 0.25–4 之间。缺省取组件 token `motionSpeed`。
   */
  speed?: number;
  /**
   * 点阵密度倍率，限制在 0.5–2 之间。提高密度会增幅点数、缩小点半径以保持覆盖率；
   * 点数仍受 `24–320` 的上限约束，所以大尺寸下可增加的空间更小。
   *
   * @default 1
   */
  density?: number;
  /** 基础点阵颜色，覆盖组件 token `dotColor`。 */
  dotColor?: string;
  /** 活动信号颜色，覆盖组件 token `activeColor`。 */
  activeColor?: string;
  /**
   * 是否暂停。暂停时冻结在当前 Activity 的代表帧，不改变状态语义。
   *
   * @default false
   */
  paused?: boolean;
  /** 覆盖默认的无障碍文本。 */
  ariaLabel?: string;
  /** 语义化结构 className；Canvas 只有一个根节点，目前仅 `root`。 */
  classes?: ThinkingOrbClassNamesType;
  /** 语义化结构 style；Canvas 只有一个根节点，目前仅 `root`。 */
  styles?: ThinkingOrbStylesType;
}

export interface ThinkingOrbSemanticClassNames {
  root?: string;
}

export interface ThinkingOrbSemanticStyles {
  root?: CSSProperties;
}

export type ThinkingOrbClassNamesType = SemanticClassNamesType<
  ThinkingOrbProps,
  ThinkingOrbSemanticClassNames
>;

export type ThinkingOrbStylesType = SemanticStylesType<
  ThinkingOrbProps,
  ThinkingOrbSemanticStyles
>;

export interface ThinkingOrbRef {
  /** 绘制用的 Canvas 根元素。 */
  nativeElement: HTMLCanvasElement | null;
}

export type ThinkingOrbEmits = Record<string, never>;

export type ThinkingOrbSlots = Record<string, never>;
