import type { CSSObject } from "@antdv-next/cssinjs";
import type { FullToken, GenerateStyle } from "antdv-next/theme/internal";

import { unit } from "@antdv-next/cssinjs";

import { genStyleHooks } from "../../theme/genStyleUtils";
import { prepareComponentToken } from "./token";

export type { ComponentToken } from "./token";

interface ThinkingOrbToken extends FullToken<"ThinkingOrb"> {
  sizeInline: number;
  sizeAvatar: number;
}

/**
 * 只处理布局：Canvas 的显示方式与两档预设尺寸。图形本身由 Canvas 绘制，
 * 绘制所需的颜色由组件读取解析后的真实 token 值，不经过 CSS。
 */
const genThinkingOrbStyle: GenerateStyle<
  ThinkingOrbToken,
  CSSObject
> = token => {
  const { componentCls } = token;

  return {
    [componentCls]: {
      display: "inline-block",
      flex: "none",
      verticalAlign: "middle",
      boxSizing: "content-box",
      maxWidth: "100%",

      [`&${componentCls}-inline`]: {
        width: unit(token.sizeInline),
        height: unit(token.sizeInline),
        // 与文字基线对齐时略微下沉，避免图形看起来浮在行上方。
        verticalAlign: "-0.25em",
      },

      [`&${componentCls}-avatar`]: {
        width: unit(token.sizeAvatar),
        height: unit(token.sizeAvatar),
      },
    },
  };
};

export default genStyleHooks(
  "ThinkingOrb",
  genThinkingOrbStyle,
  prepareComponentToken,
  {
    // 这两个是纯数字（倍率、毫秒），只给 Canvas 绘制使用，生成 CSS 变量时不能补 px。
    unitless: { motionSpeed: true, motionDuration: true },
  },
);
