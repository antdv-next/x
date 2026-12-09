import type { App, SlotsType } from "vue";

import { clsx } from "@v-c/util";
import { useBaseConfig } from "antdv-next/config-provider/context";
import useCSSVarCls from "antdv-next/config-provider/hooks/useCSSVarCls";
import { useLocaleContext } from "antdv-next/locale/index";
import { computed, defineComponent, shallowRef } from "vue";

import type { ThinkingOrbLocale, XProLocale } from "../locale/types";
import type { OrbPalette } from "./engine/types";
import type { ComponentToken } from "./style/token";
import type {
  ThinkingOrbActivity,
  ThinkingOrbEmits,
  ThinkingOrbProps,
  ThinkingOrbRef,
  ThinkingOrbSlots,
} from "./types";

import {
  omitClassAndStyle,
  resolveAttrClass,
  resolveAttrStyle,
} from "../_util/attrs";
import { useMergeSemantic } from "../_util/semantic";
import { useXProComponentConfig } from "../config-provider";
import enUSLocale from "../locale/en_US";
import { useInternalToken } from "../theme/useToken";
import { isOrbActivity } from "./engine/activities";
import { clampDensity } from "./engine/geometry";
import { clampSpeed, useOrbRenderer } from "./hooks/useOrbRenderer";
import useStyle from "./style";
import { prepareComponentToken } from "./style/token";

const DEFAULT_ACTIVITY: ThinkingOrbActivity = "thinking";

const LOCALE_KEYS: Record<ThinkingOrbActivity, keyof ThinkingOrbLocale> = {
  thinking: "thinking",
  searching: "searching",
  solving: "solving",
  working: "working",
  connecting: "connecting",
  listening: "listening",
  responding: "responding",
};

function isAriaHidden(value: unknown) {
  return value === true || value === "true" || value === "";
}

const ThinkingOrb = defineComponent<
  ThinkingOrbProps,
  ThinkingOrbEmits,
  string,
  SlotsType<ThinkingOrbSlots>
>(
  (props, { attrs, expose }) => {
    const { prefixCls, direction } = useBaseConfig("thinking-orb", props);
    const xProConfig = useXProComponentConfig("thinkingOrb");
    const localeContext = useLocaleContext();
    const canvasRef = shallowRef<HTMLCanvasElement | null>(null);
    const rootCls = useCSSVarCls(prefixCls);
    const [hashId, cssVarCls] = useStyle(prefixCls, rootCls);
    const [, realToken] = useInternalToken();

    /**
     * Canvas 需要真实的颜色与数值，不能用 `var(--ant-*)`：这里按与样式注册相同的规则
     * 合并「默认 token ← 宿主 `theme.components.ThinkingOrb`」。
     */
    const componentToken = computed<ComponentToken>(() => {
      const token = realToken.value as typeof realToken.value & {
        ThinkingOrb?: Partial<ComponentToken>;
      };
      return {
        ...prepareComponentToken(token),
        ...token.ThinkingOrb,
      };
    });

    const localeText = computed<ThinkingOrbLocale>(() => ({
      ...enUSLocale.ThinkingOrb,
      ...(localeContext.locale.value as XProLocale | undefined)?.ThinkingOrb,
    }));

    const mergedActivity = computed<ThinkingOrbActivity>(() =>
      isOrbActivity(props.activity) ? props.activity : DEFAULT_ACTIVITY,
    );
    const mergedSize = computed(
      () => props.size ?? xProConfig.value.size ?? "avatar",
    );
    const pixelSize = computed(() => {
      const size = mergedSize.value;
      if (typeof size === "number" && Number.isFinite(size)) {
        return Math.max(0, size);
      }
      return size === "inline"
        ? componentToken.value.sizeInline
        : componentToken.value.sizeAvatar;
    });
    const mergedSpeed = computed(() =>
      clampSpeed(
        props.speed ??
          xProConfig.value.speed ??
          componentToken.value.motionSpeed,
      ),
    );
    const mergedDensity = computed(() =>
      clampDensity(props.density ?? xProConfig.value.density),
    );
    const mergedPaused = computed(() => props.paused === true);
    const palette = computed<OrbPalette>(() => ({
      dotColor: props.dotColor || componentToken.value.dotColor,
      activeColor: props.activeColor || componentToken.value.activeColor,
    }));
    const [classes, styles] = useMergeSemantic(
      computed(() => [xProConfig.value.classes, props.classes]),
      computed(() => [xProConfig.value.styles, props.styles]),
      computed(() => ({ props })),
    );
    const orbDirection = computed<1 | -1>(() =>
      direction.value === "rtl" ? -1 : 1,
    );
    const transitionDuration = computed(() =>
      Math.max(0, Number(componentToken.value.motionDuration) || 0),
    );

    useOrbRenderer(canvasRef, {
      activity: mergedActivity,
      speed: mergedSpeed,
      density: mergedDensity,
      paused: mergedPaused,
      size: pixelSize,
      palette,
      direction: orbDirection,
      transitionDuration,
    });

    const label = computed(
      () =>
        props.ariaLabel ?? localeText.value[LOCALE_KEYS[mergedActivity.value]],
    );

    const api: ThinkingOrbRef = {
      get nativeElement() {
        return canvasRef.value;
      },
    };
    expose(api);

    return () => {
      const size = mergedSize.value;
      const preset = size === "inline" || size === "avatar" ? size : null;
      const decorative = isAriaHidden(attrs["aria-hidden"]);
      const restAttrs = omitClassAndStyle(attrs);

      return (
        <canvas
          {...restAttrs}
          ref={canvasRef}
          role={decorative ? "presentation" : "img"}
          aria-label={decorative ? undefined : label.value}
          aria-hidden={decorative ? "true" : undefined}
          data-activity={mergedActivity.value}
          class={clsx(
            prefixCls.value,
            preset && `${prefixCls.value}-${preset}`,
            {
              [`${prefixCls.value}-paused`]: mergedPaused.value,
              [`${prefixCls.value}-rtl`]: direction.value === "rtl",
            },
            hashId.value,
            cssVarCls.value,
            rootCls.value,
            props.rootClass,
            xProConfig.value.class,
            classes.value.root,
            resolveAttrClass(attrs.class),
          )}
          style={[
            xProConfig.value.style,
            preset
              ? undefined
              : {
                  width: `${pixelSize.value}px`,
                  height: `${pixelSize.value}px`,
                },
            styles.value.root,
            resolveAttrStyle(attrs.style),
          ]}
        >
          {decorative ? null : label.value}
        </canvas>
      );
    };
  },
  {
    name: "AThinkingOrb",
    inheritAttrs: false,
  },
);

(ThinkingOrb as typeof ThinkingOrb & { install?: (app: App) => void }).install =
  (app: App) => {
    app.component(ThinkingOrb.name ?? "AThinkingOrb", ThinkingOrb);
  };

export type {
  ThinkingOrbActivity,
  ThinkingOrbClassNamesType,
  ThinkingOrbEmits,
  ThinkingOrbProps,
  ThinkingOrbRef,
  ThinkingOrbSemanticClassNames,
  ThinkingOrbSemanticStyles,
  ThinkingOrbSize,
  ThinkingOrbSlots,
  ThinkingOrbStylesType,
} from "./types";
export default ThinkingOrb;
export { ThinkingOrb };
