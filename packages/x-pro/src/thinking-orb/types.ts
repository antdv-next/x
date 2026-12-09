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
   * 是否暂停。暂停时冻结在当前 Activity 的代表帧，不改变状态语义。
   *
   * @default false
   */
  paused?: boolean;
  /** 覆盖默认的无障碍文本。 */
  ariaLabel?: string;
}

export interface ThinkingOrbRef {
  /** 绘制用的 Canvas 根元素。 */
  nativeElement: HTMLCanvasElement | null;
}

export type ThinkingOrbEmits = Record<string, never>;

export type ThinkingOrbSlots = Record<string, never>;
