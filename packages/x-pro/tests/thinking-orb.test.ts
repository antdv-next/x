import { mount } from "@vue/test-utils";
import { ConfigProvider } from "antdv-next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";

import * as XPro from "../src";
import { ThinkingOrb, XProProvider, zhCN } from "../src";
import {
  ORB_ACTIVITY_NAMES,
  ORB_ACTIVITIES,
  representativeTime,
  writeActivityFrame,
} from "../src/thinking-orb/engine/activities";
import { getClockListenerCount } from "../src/thinking-orb/engine/clock";
import {
  baseDotRadius,
  createFrame,
  getGeometry,
  resetFrame,
  resolveDotCount,
} from "../src/thinking-orb/engine/geometry";
import { paintOrb, VIEW_EXTENT } from "../src/thinking-orb/engine/paint";
import {
  depthAlpha,
  depthRadius,
  MAX_YAW,
  projectFrame,
  rotateToView,
  setCamera,
} from "../src/thinking-orb/engine/projection";

/**
 * jsdom 没有 Canvas 实现：这里用一个记录所有调用与属性写入的假 2D 上下文，
 * 「像素一致」就转化为「绘制指令序列一致」。
 */
function createRecordingContext(canvas: HTMLCanvasElement) {
  const log: string[] = [];
  const state: Record<string, unknown> = {};
  const target = { canvas } as Record<string | symbol, unknown>;
  const context = new Proxy(target, {
    get(_, key) {
      if (key === "canvas") {
        return canvas;
      }
      if (typeof key === "string" && key in state) {
        return state[key];
      }
      return (...args: unknown[]) => {
        log.push(
          `${String(key)}(${args.map(arg => (typeof arg === "number" ? arg.toFixed(3) : String(arg))).join(",")})`,
        );
      };
    },
    set(_, key, value) {
      state[key as string] = value;
      log.push(
        `${String(key)}=${typeof value === "number" ? value.toFixed(3) : String(value)}`,
      );
      return true;
    },
  });
  return { context, log };
}

const contexts = new Map<HTMLCanvasElement, string[]>();

function logOf(canvas: HTMLCanvasElement) {
  const log = contexts.get(canvas);
  if (!log) {
    throw new Error("canvas has no recorded context");
  }
  return log;
}

/** 取最后一次 `clearRect` 之后的指令，即最近完整绘制的一帧。 */
function lastFrame(canvas: HTMLCanvasElement) {
  const log = logOf(canvas);
  const start = log
    .map(entry => entry.startsWith("clearRect"))
    .lastIndexOf(true);
  return log.slice(start).join("\n");
}

let rafCallbacks = new Map<number, FrameRequestCallback>();
let rafId = 0;
let now = 0;

function advance(ms: number, step = 16) {
  for (let elapsed = 0; elapsed < ms; elapsed += step) {
    now += step;
    const callbacks = [...rafCallbacks.values()];
    rafCallbacks = new Map();
    for (const callback of callbacks) {
      callback(now);
    }
  }
}

let reducedMotion = false;
const intersectionCallbacks: IntersectionObserverCallback[] = [];
const observerDisconnect = vi.fn();
let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
  rafCallbacks = new Map();
  rafId = 0;
  now = 0;
  reducedMotion = false;
  visibility = "visible";
  intersectionCallbacks.length = 0;
  observerDisconnect.mockClear();
  contexts.clear();

  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      const { context, log } = createRecordingContext(this);
      contexts.set(this, log);
      return context as unknown as CanvasRenderingContext2D;
    } as any,
  );
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    rafId += 1;
    rafCallbacks.set(rafId, callback);
    return rafId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    rafCallbacks.delete(id);
  });
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("reduce") ? reducedMotion : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        intersectionCallbacks.push(callback);
      }
      observe() {}
      disconnect = observerDisconnect;
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect = observerDisconnect;
    },
  );
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
  window.devicePixelRatio = 1;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function canvasOf(wrapper: ReturnType<typeof mount>) {
  return wrapper.find("canvas").element as HTMLCanvasElement;
}

const SIZES = [20, 64] as const;

/** 一帧在世界空间里的完整签名：点、偏航与连线。 */
function signature(frame: ReturnType<typeof createFrame>) {
  const parts: number[] = [frame.yaw];
  for (let i = 0; i < frame.count; i++) {
    parts.push(frame.x[i]!, frame.y[i]!, frame.z[i]!, frame.active[i]!);
  }
  parts.push(...frame.segments.subarray(0, frame.segmentCount * 7));
  return parts.map(value => value.toFixed(3)).join(",");
}

/** 记录 paintOrb 的绘制指令（同 createRecordingContext，但不依赖组件）。 */
function paintLog(size: number, activity: (typeof ORB_ACTIVITY_NAMES)[number]) {
  const canvas = document.createElement("canvas");
  const { context, log } = createRecordingContext(canvas);
  const geometry = getGeometry(size);
  const frame = createFrame();
  writeActivityFrame(frame, geometry, activity, representativeTime(activity));
  paintOrb(
    context as unknown as CanvasRenderingContext2D,
    { size, dpr: 1 },
    geometry,
    { dotColor: "#dot", activeColor: "#act" },
    { base: frame, from: null, to: frame, progress: 1 },
  );
  return { log, frame, geometry };
}

describe("ThinkingOrb engine", () => {
  it("loops seamlessly and deterministically for every activity", () => {
    for (const size of SIZES) {
      const geometry = getGeometry(size);
      for (const activity of ORB_ACTIVITY_NAMES) {
        const { period } = ORB_ACTIVITIES[activity];
        expect(period).toBeGreaterThanOrEqual(2.4);
        expect(period).toBeLessThanOrEqual(3.6);
        const start = createFrame();
        const end = createFrame();
        const again = createFrame();
        writeActivityFrame(start, geometry, activity, 0);
        writeActivityFrame(end, geometry, activity, period * 3);
        writeActivityFrame(again, geometry, activity, 0);
        expect(signature(again)).toBe(signature(start));
        for (let i = 0; i < start.count; i++) {
          expect(end.x[i]).toBeCloseTo(start.x[i]!, 4);
          expect(end.y[i]).toBeCloseTo(start.y[i]!, 4);
          expect(end.z[i]).toBeCloseTo(start.z[i]!, 4);
          expect(end.active[i]).toBeCloseTo(start.active[i]!, 4);
        }
        expect(end.yaw).toBeCloseTo(start.yaw, 4);
        expect(end.segmentCount).toBe(start.segmentCount);
      }
    }
  });

  it("sizes the dot lattice by clamp(round(size × 4), 24, 320)", () => {
    expect(resolveDotCount(20)).toBe(80);
    expect(resolveDotCount(64)).toBe(256);
    expect(resolveDotCount(2)).toBe(24);
    expect(resolveDotCount(0)).toBe(24);
    expect(resolveDotCount(200)).toBe(320);
    for (const size of [6, 12, 20, 32, 48, 64, 96, 160]) {
      const geometry = getGeometry(size);
      expect(geometry.count).toBe(
        Math.min(320, Math.max(24, Math.round(size * 4))),
      );
      expect(geometry.count).toBeGreaterThanOrEqual(24);
    }
    expect(getGeometry(20).detail).toBe("compact");
    expect(getGeometry(64).detail).toBe("full");
  });

  it("spreads the dots evenly on a Fibonacci sphere", () => {
    const geometry = getGeometry(64);
    const { count, x, y, z } = geometry;
    let minAngle = Infinity;
    for (let i = 0; i < count; i++) {
      expect(Math.hypot(x[i]!, y[i]!, z[i]!)).toBeCloseTo(1, 5);
      // y = 1 - 2(i + 0.5) / n：由北向南单调。
      expect(y[i]).toBeCloseTo(1 - (2 * (i + 0.5)) / count, 5);
      const j = geometry.neighbor[i]!;
      minAngle = Math.min(
        minAngle,
        Math.acos(Math.min(1, x[i]! * x[j]! + y[i]! * y[j]! + z[i]! * z[j]!)),
      );
    }
    // 最近邻角距不低于典型间距的一半：没有极点聚集或重叠。
    expect(minAngle).toBeGreaterThan(geometry.spacing * 0.5);
    // 四个卦限（按 x、z 正负）里的点数大致相等：不是经纬网格那样聚在某处。
    const quadrants = [0, 0, 0, 0];
    for (let i = 0; i < count; i++) {
      quadrants[(x[i]! >= 0 ? 1 : 0) + (z[i]! >= 0 ? 2 : 0)]!++;
    }
    for (const n of quadrants) {
      expect(Math.abs(n - count / 4)).toBeLessThan(count * 0.04);
    }
  });

  it("scales the dot radius sub-linearly and keeps it above 0.45px", () => {
    expect(baseDotRadius(64, 256)).toBeCloseTo(0.72, 6);
    // 点数翻倍（密度翻倍）时半径按 sqrt(4 / density) 回落：覆盖率 n·r² 不变。
    const sparse = baseDotRadius(64, 128);
    const dense = baseDotRadius(64, 256);
    expect(sparse / dense).toBeCloseTo(Math.SQRT2, 6);
    expect(128 * sparse ** 2).toBeCloseTo(256 * dense ** 2, 6);
    // 次线性：尺寸翻倍，半径增长不到一倍。
    expect(baseDotRadius(128, 512) / baseDotRadius(64, 256)).toBeLessThan(2);
    // 绘制出的每个点半径都不小于 0.45px（包括正后方、缩到最小的点）。
    for (const size of [8, 20, 64]) {
      for (const activity of ORB_ACTIVITY_NAMES) {
        const { log } = paintLog(size, activity);
        for (const entry of log) {
          if (entry.startsWith("arc(")) {
            const radius = Number(entry.slice(4, -1).split(",")[2]);
            expect(radius).toBeGreaterThanOrEqual(0.45);
          }
        }
      }
    }
  });

  it("builds depth from radius scaling and fading", () => {
    // z = +1 与 z = -1 时的半径倍率：0.5 + 1.4d。
    expect(depthRadius(1)).toBeCloseTo(1.9, 6);
    expect(depthRadius(-1)).toBeCloseTo(0.5, 6);
    expect(depthRadius(0)).toBeCloseTo(1.2, 6);
    // 深度明度：后方 30% 深度以内完全透明，正前方为 1。
    expect(depthAlpha(1)).toBeCloseTo(1, 6);
    expect(depthAlpha(-1)).toBe(0);
    expect(depthAlpha(-0.4)).toBeCloseTo(0, 6);
    expect(depthAlpha(-0.41)).toBe(0);
    expect(depthAlpha(0)).toBeCloseTo(0.2 / 0.7, 6);
    // 离开球面的点不会继续放大或变得比 1 更亮。
    expect(depthRadius(1.3)).toBe(depthRadius(1));
    expect(depthAlpha(1.3)).toBe(depthAlpha(1));
  });

  it("draws the back bucket first and lets the front bucket cover it", () => {
    const { log, frame } = paintLog(64, "working");
    const erase = log.indexOf("globalCompositeOperation=destination-out");
    expect(erase).toBeGreaterThan(0);
    const before = log.slice(0, erase);
    const after = log.slice(erase);
    // 后半球（视深 < 0）的点都在擦除之前画完，前半球的点都在之后。
    const arcsBefore = before.filter(entry => entry.startsWith("arc(")).length;
    const arcsAfter = after.filter(entry => entry.startsWith("arc(")).length;
    expect(arcsBefore).toBeGreaterThan(0);
    expect(arcsAfter).toBeGreaterThan(0);
    // 后半球可见的点（视深 < 0 且不透明度不为 0）都在擦除之前画完。
    let visibleBack = 0;
    for (let i = 0; i < frame.count; i++) {
      if (
        frame.depth[i]! < 0 &&
        Math.round(depthAlpha(frame.depth[i]!) * 12) > 0
      ) {
        visibleBack++;
      }
    }
    expect(arcsBefore).toBeGreaterThanOrEqual(visibleBack);
    // 前半球先擦再上色：擦除之后才有 dotColor。
    expect(after.indexOf("fillStyle=#dot")).toBeGreaterThan(0);
    expect(after.indexOf("globalCompositeOperation=source-over")).toBeLessThan(
      after.indexOf("fillStyle=#dot"),
    );
    // 每个桶里先铺 dotColor，再叠 activeColor。
    for (const part of [before, after]) {
      const dot = part.indexOf("fillStyle=#dot");
      const act = part.lastIndexOf("fillStyle=#act");
      expect(dot).toBeGreaterThanOrEqual(0);
      expect(act).toBeGreaterThan(dot);
    }
  });

  it("draws only dots: no core, rings, outlines or glow", () => {
    for (const size of SIZES) {
      for (const activity of ORB_ACTIVITY_NAMES) {
        const { log, geometry } = paintLog(size, activity);
        const text = log.join("\n");
        expect(text).not.toMatch(/ellipse\(|createRadialGradient|shadowBlur/);
        // 每个 arc 都是一个点（半径远小于球半径），没有画在球心的实心圆。
        const unit = size / 2 / VIEW_EXTENT;
        for (const entry of log) {
          if (entry.startsWith("arc(")) {
            const [x, y, r] = entry.slice(4, -1).split(",").map(Number);
            expect(r!).toBeLessThan(Math.max(unit * 0.1, 1.2));
            expect(Math.hypot(x!, y!) + r!).toBeLessThan(size / 2);
          }
        }
        // 20px 不画任何连线。
        if (geometry.detail === "compact") {
          expect(text).not.toContain("lineTo(");
        }
      }
    }
  });

  it("keeps spherical distances under the orthographic projection", () => {
    const geometry = getGeometry(20);
    const camera = { cosYaw: 1, sinYaw: 0 };
    const a = new Float32Array(3);
    const b = new Float32Array(3);
    for (const yaw of [-MAX_YAW, -0.2, 0, 0.31, MAX_YAW]) {
      setCamera(camera, yaw);
      for (let i = 0; i < geometry.count; i += 3) {
        for (let j = i + 1; j < geometry.count; j += 7) {
          const p = [geometry.x[i]!, geometry.y[i]!, geometry.z[i]!] as const;
          const q = [geometry.x[j]!, geometry.y[j]!, geometry.z[j]!] as const;
          rotateToView(camera, ...p, a);
          rotateToView(camera, ...q, b);
          expect(
            Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!),
          ).toBeCloseTo(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), 5);
        }
      }
    }
    // 固定仰角约 18°：赤道上正前方的点落在球心下方。
    setCamera(camera, 0);
    rotateToView(camera, 0, 0, 1, a);
    expect(a[1]).toBeGreaterThan(Math.sin((15 * Math.PI) / 180));
    expect(a[1]).toBeLessThan(Math.sin((20 * Math.PI) / 180));
  });

  it("sways within ±30° instead of spinning", () => {
    for (const activity of ORB_ACTIVITY_NAMES) {
      const { period } = ORB_ACTIVITIES[activity];
      const frame = createFrame();
      let min = Infinity;
      let max = -Infinity;
      for (let step = 0; step <= 48; step++) {
        writeActivityFrame(
          frame,
          getGeometry(64),
          activity,
          (period * step) / 48,
        );
        min = Math.min(min, frame.yaw);
        max = Math.max(max, frame.yaw);
      }
      expect(max).toBeCloseTo(MAX_YAW, 2);
      expect(min).toBeCloseTo(-MAX_YAW, 2);
    }
    expect(MAX_YAW).toBeCloseTo(Math.PI / 6, 6);
  });

  it("moves differently on the sphere for each activity", () => {
    for (const size of SIZES) {
      const geometry = getGeometry(size);
      const yawFree = (activity: (typeof ORB_ACTIVITY_NAMES)[number]) => {
        const { period } = ORB_ACTIVITIES[activity];
        const frame = createFrame();
        const samples: string[] = [];
        for (let step = 0; step < 8; step++) {
          writeActivityFrame(frame, geometry, activity, (period * step) / 8);
          // 去掉偏航：比较的是球面上的运动本身，而不是「球在转」。
          frame.yaw = 0;
          samples.push(signature(frame));
        }
        return samples;
      };
      const motions = ORB_ACTIVITY_NAMES.map(yawFree);
      expect(new Set(motions.map(m => m.join("|"))).size).toBe(
        ORB_ACTIVITY_NAMES.length,
      );
      for (const [k, samples] of motions.entries()) {
        expect(new Set(samples).size, ORB_ACTIVITY_NAMES[k]).toBeGreaterThan(1);
      }
    }
  });

  it("gives every activity a representative frame with a visible signal", () => {
    for (const size of SIZES) {
      const geometry = getGeometry(size);
      for (const activity of ORB_ACTIVITY_NAMES) {
        const frame = createFrame();
        writeActivityFrame(
          frame,
          geometry,
          activity,
          representativeTime(activity),
        );
        projectFrame(frame);
        // 前半球至少有几个被明显点亮的点。
        let lit = 0;
        for (let i = 0; i < frame.count; i++) {
          if (frame.active[i]! > 0.5 && frame.depth[i]! > 0) {
            lit++;
          }
        }
        expect(lit, `${size}/${activity}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("keeps the 20px orb free of overlap and overflow", () => {
    const geometry = getGeometry(20);
    const frame = createFrame();
    const unit = 10 / VIEW_EXTENT;
    const rs = baseDotRadius(20, geometry.count);
    // 静止点阵在整个偏航范围内：任意两点在空间中不相交（点是球面上的小圆片）。
    resetFrame(frame, geometry);
    for (let i = 0; i < frame.count; i++) {
      const j = geometry.neighbor[i]!;
      const gap =
        Math.hypot(
          frame.x[i]! - frame.x[j]!,
          frame.y[i]! - frame.y[j]!,
          frame.z[i]! - frame.z[j]!,
        ) * unit;
      expect(gap).toBeGreaterThan(2 * Math.max(0.45, rs * depthRadius(1)));
    }
    // 正面（视深 > 0.5）的点投影后也两两不重叠。
    for (let step = -6; step <= 6; step++) {
      resetFrame(frame, geometry);
      frame.yaw = (MAX_YAW * step) / 6;
      projectFrame(frame);
      for (let i = 0; i < frame.count; i++) {
        if (frame.depth[i]! <= 0.5) {
          continue;
        }
        for (let j = i + 1; j < frame.count; j++) {
          if (frame.depth[j]! <= 0.5) {
            continue;
          }
          const gap =
            Math.hypot(
              frame.screenX[i]! - frame.screenX[j]!,
              frame.screenY[i]! - frame.screenY[j]!,
            ) * unit;
          const radii =
            Math.max(0.45, rs * depthRadius(frame.depth[i]!)) +
            Math.max(0.45, rs * depthRadius(frame.depth[j]!));
          expect(gap).toBeGreaterThan(radii);
        }
      }
    }
    // 所有 Activity 的整个周期都不溢出画布。
    for (const size of SIZES) {
      const g = getGeometry(size);
      const u = size / 2 / VIEW_EXTENT;
      const r = baseDotRadius(size, g.count);
      for (const activity of ORB_ACTIVITY_NAMES) {
        const { period } = ORB_ACTIVITIES[activity];
        for (let step = 0; step < 32; step++) {
          writeActivityFrame(frame, g, activity, (period * step) / 32);
          projectFrame(frame);
          for (let i = 0; i < frame.count; i++) {
            const reach =
              Math.hypot(frame.screenX[i]!, frame.screenY[i]!) * u +
              Math.max(
                0.45,
                r * depthRadius(frame.depth[i]!) * frame.scale[i]!,
              );
            expect(reach, `${size}/${activity}`).toBeLessThan(size / 2);
          }
        }
      }
    }
  });
});

describe("ThinkingOrb", () => {
  it("is exported from the package root", () => {
    expect(XPro.ThinkingOrb).toBe(ThinkingOrb);
  });

  it("defaults to the thinking activity with a localized label", () => {
    const wrapper = mount(ThinkingOrb);
    const canvas = wrapper.find("canvas");
    expect(canvas.attributes("data-activity")).toBe("thinking");
    expect(canvas.attributes("role")).toBe("img");
    expect(canvas.attributes("aria-label")).toBe("Thinking");
    wrapper.unmount();
  });

  it("uses the provider locale and lets ariaLabel override it", async () => {
    const label = ref<string | undefined>(undefined);
    const wrapper = mount({
      render: () =>
        h(XProProvider, { locale: zhCN }, () =>
          h(ThinkingOrb, { activity: "searching", ariaLabel: label.value }),
        ),
    });
    expect(wrapper.find("canvas").attributes("aria-label")).toBe("正在搜索");
    label.value = "检索知识库";
    await nextTick();
    expect(wrapper.find("canvas").attributes("aria-label")).toBe("检索知识库");
    wrapper.unmount();
  });

  it("can be marked as decorative", () => {
    const wrapper = mount(ThinkingOrb, { attrs: { "aria-hidden": "true" } });
    const canvas = wrapper.find("canvas");
    expect(canvas.attributes("role")).toBe("presentation");
    expect(canvas.attributes("aria-label")).toBeUndefined();
    wrapper.unmount();
  });

  it("sizes the canvas for the presets and custom pixels", () => {
    const inline = mount(ThinkingOrb, { props: { size: "inline" } });
    const avatar = mount(ThinkingOrb, { props: { size: "avatar" } });
    const custom = mount(ThinkingOrb, { props: { size: 40 } });
    expect(canvasOf(inline).width).toBe(20);
    expect(inline.find("canvas").classes()).toContain(
      "ant-thinking-orb-inline",
    );
    expect(canvasOf(avatar).width).toBe(64);
    expect(canvasOf(avatar).height).toBe(64);
    expect(canvasOf(custom).width).toBe(40);
    expect(canvasOf(custom).style.width).toBe("40px");
    inline.unmount();
    avatar.unmount();
    custom.unmount();
  });

  it("caps the device pixel ratio at 2", () => {
    window.devicePixelRatio = 3;
    const wrapper = mount(ThinkingOrb, { props: { size: "avatar" } });
    expect(canvasOf(wrapper).width).toBe(128);
    wrapper.unmount();
  });

  it("draws a distinct representative frame for each activity", () => {
    const frames = ORB_ACTIVITY_NAMES.map(activity => {
      const wrapper = mount(ThinkingOrb, { props: { activity, paused: true } });
      const frame = lastFrame(canvasOf(wrapper));
      wrapper.unmount();
      return frame;
    });
    expect(new Set(frames).size).toBe(ORB_ACTIVITY_NAMES.length);
  });

  it("keeps identical frames while paused and stops the clock", async () => {
    const wrapper = mount(ThinkingOrb, {
      props: { activity: "working", paused: true },
    });
    const canvas = canvasOf(wrapper);
    const first = lastFrame(canvas);
    expect(getClockListenerCount()).toBe(0);
    advance(500);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(lastFrame(canvas)).toBe(first);
    wrapper.unmount();
  });

  it("follows theme token changes", async () => {
    const color = ref("#ff0000");
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(
            ConfigProvider,
            {
              theme: {
                components: { ThinkingOrb: { activeColor: color.value } },
              },
            },
            () => h(ThinkingOrb, { paused: true }),
          ),
      }),
    );
    const canvas = canvasOf(wrapper);
    expect(lastFrame(canvas)).toContain("#ff0000");
    color.value = "#00ff00";
    await nextTick();
    await nextTick();
    expect(lastFrame(canvas)).toContain("#00ff00");
    expect(lastFrame(canvas)).not.toContain("#ff0000");
    wrapper.unmount();
  });

  it("animates while visible and pauses when hidden or off-screen", () => {
    const wrapper = mount(ThinkingOrb, { props: { activity: "working" } });
    const canvas = canvasOf(wrapper);
    expect(getClockListenerCount()).toBe(1);
    advance(100);
    const running = lastFrame(canvas);
    advance(300);
    expect(lastFrame(canvas)).not.toBe(running);

    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(getClockListenerCount()).toBe(0);
    const hidden = lastFrame(canvas);
    advance(500);
    expect(lastFrame(canvas)).toBe(hidden);

    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    // 恢复后从暂停时的相位继续：第一帧与隐藏前完全一致（dt 为 0）。
    advance(16);
    expect(lastFrame(canvas)).toBe(hidden);
    expect(getClockListenerCount()).toBe(1);

    intersectionCallbacks[0]!(
      [{ isIntersecting: false } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(getClockListenerCount()).toBe(0);
    wrapper.unmount();
  });

  it("draws a static representative frame under reduced motion", () => {
    const paused = mount(ThinkingOrb, {
      props: { activity: "listening", paused: true },
    });
    const pausedFrame = lastFrame(canvasOf(paused));
    paused.unmount();

    reducedMotion = true;
    const reduced = mount(ThinkingOrb, { props: { activity: "listening" } });
    expect(getClockListenerCount()).toBe(0);
    expect(lastFrame(canvasOf(reduced))).toBe(pausedFrame);
    reduced.unmount();
  });

  it("transitions between activities without a blank frame", async () => {
    const activity = ref<"thinking" | "searching">("thinking");
    const wrapper = mount({
      render: () => h(ThinkingOrb, { activity: activity.value, paused: true }),
    });
    const canvas = canvasOf(wrapper);
    activity.value = "searching";
    await nextTick();
    // 暂停时切换仍然走过渡，需要时钟推进过渡本身。
    expect(getClockListenerCount()).toBe(1);
    advance(96);
    const middle = lastFrame(canvas);
    // 过渡中点阵仍在完整绘制（默认 avatar 尺寸 64px，256 个点）。
    expect(middle.match(/^arc\(/gm)?.length ?? 0).toBeGreaterThanOrEqual(200);
    advance(400);
    expect(getClockListenerCount()).toBe(0);
    expect(wrapper.find("canvas").attributes("data-activity")).toBe(
      "searching",
    );
    wrapper.unmount();
  });

  it("cleans up observers, listeners and the animation loop on unmount", () => {
    const removeListener = vi.spyOn(document, "removeEventListener");
    const wrapper = mount(ThinkingOrb);
    expect(getClockListenerCount()).toBe(1);
    wrapper.unmount();
    expect(getClockListenerCount()).toBe(0);
    expect(rafCallbacks.size).toBe(0);
    expect(observerDisconnect).toHaveBeenCalledTimes(2);
    expect(removeListener).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function),
    );
  });

  it("clamps the speed multiplier", async () => {
    const slow = mount(ThinkingOrb, {
      props: { activity: "working", speed: 0 },
    });
    const fast = mount(ThinkingOrb, {
      props: { activity: "working", speed: 100 },
    });
    // 速度限制在 [0.25, 4]，两者都应继续推进，不会冻结或失控。
    advance(32);
    const slowFrame = lastFrame(canvasOf(slow));
    const fastFrame = lastFrame(canvasOf(fast));
    advance(64);
    expect(lastFrame(canvasOf(slow))).not.toBe(slowFrame);
    expect(lastFrame(canvasOf(fast))).not.toBe(fastFrame);
    slow.unmount();
    fast.unmount();
  });
});
