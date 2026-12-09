import type { AliasToken } from "antdv-next/theme/internal";

export interface ComponentToken {
  /**
   * @desc 行内尺寸（`size="inline"`），单位 px。
   * @descEN Inline size (`size="inline"`), in px.
   */
  sizeInline: number;
  /**
   * @desc 头像尺寸（`size="avatar"`），单位 px。
   * @descEN Avatar size (`size="avatar"`), in px.
   */
  sizeAvatar: number;
  /**
   * @desc 基础节点与骨架颜色。
   * @descEN Color of the resting nodes and the skeleton ring.
   */
  dotColor: string;
  /**
   * @desc 活动信号颜色：被点亮的节点、扫描线、连线与波纹。
   * @descEN Color of the activity signal: lit nodes, the scan line, links and ripples.
   */
  activeColor: string;
  /**
   * @desc 默认动画速度倍率，可被 `speed` 属性覆盖。
   * @descEN Default animation speed multiplier, overridden by the `speed` prop.
   */
  motionSpeed: number;
  /**
   * @desc 状态切换的过渡时长，单位 ms。
   * @descEN Duration of the transition between activities, in ms.
   */
  motionDuration: number;
}

export const DEFAULT_SIZE_INLINE = 20;
export const DEFAULT_SIZE_AVATAR = 64;
export const DEFAULT_MOTION_DURATION = 220;

export function prepareComponentToken(
  token: AliasToken & Partial<ComponentToken>,
): ComponentToken {
  return {
    sizeInline: DEFAULT_SIZE_INLINE,
    sizeAvatar: DEFAULT_SIZE_AVATAR,
    dotColor: token.colorTextQuaternary,
    activeColor: token.colorPrimary,
    motionSpeed: 1,
    motionDuration: DEFAULT_MOTION_DURATION,
  };
}
