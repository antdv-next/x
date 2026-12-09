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
   * @desc 基础点阵颜色。点阵球的体积感全靠点本身的对比度：默认取 `colorTextTertiary`，暗色主题下取更亮的 `colorTextSecondary`。
   * @descEN Color of the resting dot lattice. The sphere's volume relies on the dots' own contrast, so it defaults to `colorTextTertiary`, and to the brighter `colorTextSecondary` in dark themes.
   */
  dotColor: string;
  /**
   * @desc 活动信号颜色：叠加在被点亮的点上的一层墨，以及少量活动连线。
   * @descEN Color of the activity signal: the ink layered over lit dots, and the few activity links.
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

// 判断背景色是否为暗色：只需要区分明暗两套算法的 `colorBgBase`（hex 或 rgb()）。
export function isDarkColor(color: string | undefined) {
  if (!color) {
    return false;
  }
  let channels: number[];
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim());
  if (hex) {
    const value =
      hex[1]!.length === 3 ? hex[1]!.replace(/./g, c => c + c) : hex[1]!;
    channels = [0, 2, 4].map(i => Number.parseInt(value.slice(i, i + 2), 16));
  } else {
    const rgb = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(color);
    if (!rgb) {
      return false;
    }
    channels = [rgb[1], rgb[2], rgb[3]].map(Number);
  }
  const [r, g, b] = channels as [number, number, number];
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

export function prepareComponentToken(
  token: AliasToken & Partial<ComponentToken>,
): ComponentToken {
  return {
    sizeInline: DEFAULT_SIZE_INLINE,
    sizeAvatar: DEFAULT_SIZE_AVATAR,
    // 点阵球全靠点本身的对比度撑起体积感，太淡会变成一张灰盘。
    dotColor: isDarkColor(token.colorBgBase)
      ? token.colorTextSecondary
      : token.colorTextTertiary,
    activeColor: token.colorPrimary,
    motionSpeed: 1,
    motionDuration: DEFAULT_MOTION_DURATION,
  };
}
