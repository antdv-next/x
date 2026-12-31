import type { Ref } from "vue";

import { onBeforeUnmount, onMounted, watch } from "vue";

import type { OrbActivity, OrbFrame, OrbPalette } from "../engine/types";

import { representativeTime, writeActivityFrame } from "../engine/activities";
import { subscribeClock } from "../engine/clock";
import { blendFrames, createFrame, getGeometry } from "../engine/geometry";
import { paintOrb } from "../engine/paint";

// Canvas 像素比上限：更高的 DPR 对这种尺寸的图形没有可见收益，只增加填充成本。
export const MAX_DPR = 2;
// `speed` 的取值范围。
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function clampSpeed(speed: number | undefined) {
  if (typeof speed !== "number" || !Number.isFinite(speed)) {
    return 1;
  }
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));
}

export function resolveDpr() {
  const ratio =
    typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  return Math.min(MAX_DPR, Math.max(1, ratio));
}

// 状态切换的缓动：两端平缓，中段推进。
function easeInOut(x: number) {
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

export interface OrbRendererOptions {
  activity: Ref<OrbActivity>;
  // 已经限制在合理范围内的速度倍率。
  speed: Ref<number>;
  // 已经限制在合理范围内的密度倍率。
  density: Ref<number>;
  paused: Ref<boolean>;
  // 期望的 CSS 尺寸（px）；实际像素尺寸以 ResizeObserver 观察到的为准。
  size: Ref<number>;
  palette: Ref<OrbPalette>;
  // 书写方向，只影响有方向性的 Activity（responding）。
  direction: Ref<1 | -1>;
  // 状态切换过渡时长（ms）。
  transitionDuration: Ref<number>;
}

interface TransitionSource {
  activity: OrbActivity;
  time: number;
}

// 管理一个 Canvas 的绘制生命周期：共享时钟、尺寸与 DPR、状态过渡、离屏 / 页面隐藏暂停、
// 减少动态效果与卸载清理。
//
// 每帧只操作 Canvas 与本闭包里的普通变量，不写 Vue 响应式状态。
export function useOrbRenderer(
  canvasRef: Ref<HTMLCanvasElement | null | undefined>,
  options: OrbRendererOptions,
) {
  let ctx: CanvasRenderingContext2D | null = null;
  let cssSize = options.size.value;
  let dpr = 1;
  let time = 0;
  let mounted = false;
  let inViewport = true;
  let pageVisible = true;
  let reducedMotion = false;
  let transitionFrom: TransitionSource | null = null;
  let transitionElapsed = 0;
  let unsubscribe: (() => void) | null = null;
  const cleanups: (() => void)[] = [];

  const fromFrame: OrbFrame = createFrame();
  const toFrame: OrbFrame = createFrame();
  const baseFrame: OrbFrame = createFrame();

  const isStatic = () => options.paused.value || reducedMotion;
  const isShown = () => inViewport && pageVisible && cssSize > 0;
  const isRunning = () => !isStatic() && isShown();

  function draw() {
    if (!ctx) {
      return;
    }
    const geometry = getGeometry(cssSize, options.density.value);
    const direction = options.direction.value;
    writeActivityFrame(
      toFrame,
      geometry,
      options.activity.value,
      time,
      direction,
    );
    const duration = options.transitionDuration.value / 1000;
    if (transitionFrom && duration > 0) {
      writeActivityFrame(
        fromFrame,
        geometry,
        transitionFrom.activity,
        transitionFrom.time,
        direction,
      );
      const progress = easeInOut(Math.min(1, transitionElapsed / duration));
      blendFrames(baseFrame, fromFrame, toFrame, progress);
      paintOrb(ctx, { size: cssSize, dpr }, geometry, options.palette.value, {
        base: baseFrame,
        from: fromFrame,
        to: toFrame,
        progress,
      });
      return;
    }
    paintOrb(ctx, { size: cssSize, dpr }, geometry, options.palette.value, {
      base: toFrame,
      from: null,
      to: toFrame,
      progress: 1,
    });
  }

  function tick(dt: number) {
    if (isRunning()) {
      time += dt * options.speed.value;
    }
    if (transitionFrom) {
      transitionElapsed += dt;
      if (transitionElapsed * 1000 >= options.transitionDuration.value) {
        transitionFrom = null;
      }
    }
    draw();
    schedule();
  }

  // 只在确实需要逐帧推进时订阅时钟；静止状态只按需绘制一次。
  function schedule() {
    const needsFrames =
      mounted && isShown() && (isRunning() || transitionFrom !== null);
    if (needsFrames && !unsubscribe) {
      unsubscribe = subscribeClock(tick);
    } else if (!needsFrames && unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  }

  function startTransition(source: TransitionSource) {
    if (reducedMotion || options.transitionDuration.value <= 0 || !isShown()) {
      transitionFrom = null;
      return;
    }
    transitionFrom = source;
    transitionElapsed = 0;
  }

  function resizeCanvas(nextSize: number) {
    const canvas = canvasRef.value;
    cssSize = Math.max(0, nextSize);
    dpr = resolveDpr();
    if (canvas) {
      const pixels = Math.round(cssSize * dpr);
      if (canvas.width !== pixels) {
        canvas.width = pixels;
      }
      if (canvas.height !== pixels) {
        canvas.height = pixels;
      }
    }
  }

  function refresh() {
    if (isShown()) {
      draw();
    }
    schedule();
  }

  watch(options.activity, (next, prev) => {
    if (!mounted || next === prev) {
      return;
    }
    startTransition({ activity: prev, time });
    // 本地时间连续推进，整体旋转不会在切换时跳回去；静止时直接落在新状态的代表帧上。
    if (isStatic()) {
      time = representativeTime(next);
    }
    refresh();
  });

  watch(options.paused, paused => {
    if (!mounted) {
      return;
    }
    if (paused && !reducedMotion) {
      startTransition({ activity: options.activity.value, time });
      time = representativeTime(options.activity.value);
    }
    refresh();
  });

  watch(options.size, size => {
    if (!mounted) {
      return;
    }
    resizeCanvas(size);
    refresh();
  });

  watch([options.palette, options.direction, options.density], () => {
    if (mounted) {
      refresh();
    }
  });

  onMounted(() => {
    const canvas = canvasRef.value;
    if (!canvas) {
      return;
    }
    mounted = true;
    ctx = canvas.getContext("2d");
    resizeCanvas(options.size.value);

    if (typeof window.matchMedia === "function") {
      const query = window.matchMedia(REDUCED_MOTION_QUERY);
      reducedMotion = query.matches;
      const onChange = (event: MediaQueryListEvent) => {
        reducedMotion = event.matches;
        if (reducedMotion) {
          transitionFrom = null;
          time = representativeTime(options.activity.value);
        }
        refresh();
      };
      query.addEventListener?.("change", onChange);
      cleanups.push(() => query.removeEventListener?.("change", onChange));
    }

    if (isStatic()) {
      time = representativeTime(options.activity.value);
    }

    if (typeof document !== "undefined") {
      pageVisible = document.visibilityState !== "hidden";
      const onVisibility = () => {
        pageVisible = document.visibilityState !== "hidden";
        refresh();
      };
      document.addEventListener("visibilitychange", onVisibility);
      cleanups.push(() =>
        document.removeEventListener("visibilitychange", onVisibility),
      );
    }

    if (typeof IntersectionObserver === "function") {
      const observer = new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1];
        if (entry) {
          inViewport = entry.isIntersecting;
          refresh();
        }
      });
      observer.observe(canvas);
      cleanups.push(() => observer.disconnect());
    }

    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(entries => {
        const entry = entries[entries.length - 1];
        if (!entry) {
          return;
        }
        const width = entry.contentRect.width;
        if (width > 0 && Math.abs(width - cssSize) > 0.5) {
          resizeCanvas(width);
          refresh();
        }
      });
      observer.observe(canvas);
      cleanups.push(() => observer.disconnect());
    }

    refresh();
  });

  onBeforeUnmount(() => {
    mounted = false;
    unsubscribe?.();
    unsubscribe = null;
    for (const cleanup of cleanups.splice(0)) {
      cleanup();
    }
    ctx = null;
  });
}
