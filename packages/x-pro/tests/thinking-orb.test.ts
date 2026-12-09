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
  createFrame,
  getGeometry,
  resetFrame,
} from "../src/thinking-orb/engine/geometry";
import { VIEW_EXTENT } from "../src/thinking-orb/engine/paint";
import {
  depthAlpha,
  depthScale,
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

const DETAILS = ["compact", "full"] as const;

/** 一帧在世界空间里的完整签名：节点、偏航与覆盖层。 */
function signature(frame: ReturnType<typeof createFrame>) {
  const parts: number[] = [frame.yaw, frame.coreScale, frame.coreActive];
  for (let i = 0; i < frame.nodeCount; i++) {
    parts.push(
      frame.nodeX[i]!,
      frame.nodeY[i]!,
      frame.nodeZ[i]!,
      frame.nodeActive[i]!,
    );
  }
  parts.push(
    ...frame.segments.subarray(0, frame.segmentCount * 7),
    ...frame.curves.subarray(0, frame.curveCount * 13),
  );
  return parts.map(value => value.toFixed(3)).join(",");
}

describe("ThinkingOrb engine", () => {
  it("loops seamlessly and deterministically for every activity", () => {
    for (const detail of DETAILS) {
      const geometry = getGeometry(detail);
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
        for (let i = 0; i < start.nodeCount; i++) {
          expect(end.nodeX[i]).toBeCloseTo(start.nodeX[i]!, 4);
          expect(end.nodeY[i]).toBeCloseTo(start.nodeY[i]!, 4);
          expect(end.nodeZ[i]).toBeCloseTo(start.nodeZ[i]!, 4);
          expect(end.nodeActive[i]).toBeCloseTo(start.nodeActive[i]!, 4);
        }
        expect(end.yaw).toBeCloseTo(start.yaw, 4);
        expect(end.segmentCount).toBe(start.segmentCount);
        expect(end.curveCount).toBe(start.curveCount);
      }
    }
  });

  it("places nodes evenly on the unit sphere", () => {
    const full = getGeometry("full");
    const compact = getGeometry("compact");
    expect(full.nodes).toHaveLength(12);
    expect(compact.nodes).toHaveLength(6);
    for (const [geometry, minAngle] of [
      [full, 63],
      [compact, 89],
    ] as const) {
      const { nodes } = geometry;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]!;
        expect(Math.hypot(a.x, a.y, a.z)).toBeCloseTo(1, 6);
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]!;
          const angle =
            (Math.acos(
              Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y + a.z * b.z)),
            ) *
              180) /
            Math.PI;
          expect(angle).toBeGreaterThan(minAngle);
        }
      }
      // 每个节点都有对径节点：thinking 的试探轴成立。
      expect(geometry.axes).toHaveLength(nodes.length / 2);
    }
    // 骨架：full 为赤道 + 两条正交经线，compact 只留赤道并补外轮廓。
    expect(full.skeleton).toHaveLength(3);
    const [, m1, m2] = full.skeleton;
    expect(
      m1!.v[0] * m2!.v[0] + m1!.v[1] * m2!.v[1] + m1!.v[2] * m2!.v[2],
    ).toBeCloseTo(0, 6);
    expect(compact.skeleton).toHaveLength(1);
    expect(compact.rim).toBe(true);
  });

  it("sorts nodes back to front within every frame", () => {
    for (const detail of DETAILS) {
      const geometry = getGeometry(detail);
      for (const activity of ORB_ACTIVITY_NAMES) {
        const { period } = ORB_ACTIVITIES[activity];
        const frame = createFrame();
        for (let step = 0; step < 24; step++) {
          writeActivityFrame(frame, geometry, activity, (period * step) / 24);
          projectFrame(frame);
          const seen = new Set<number>();
          for (let k = 0; k < frame.nodeCount; k++) {
            seen.add(frame.order[k]!);
            if (k > 0) {
              expect(frame.depth[frame.order[k]!]).toBeGreaterThanOrEqual(
                frame.depth[frame.order[k - 1]!]!,
              );
            }
          }
          expect(seen.size).toBe(frame.nodeCount);
        }
      }
    }
  });

  it("scales and fades nodes with depth", () => {
    expect(depthScale(1) / depthScale(-1)).toBeGreaterThanOrEqual(1.6);
    expect(depthAlpha(1)).toBe(1);
    expect(depthAlpha(1) - depthAlpha(-1)).toBeGreaterThan(0.5);
    // 超出球面（汇聚前、波纹）的点不会继续放大或变得比 1 更亮。
    expect(depthScale(1.4)).toBe(depthScale(1));
    expect(depthAlpha(-1.4)).toBe(depthAlpha(-1));
  });

  it("keeps spherical distances under the orthographic projection", () => {
    const { nodes } = getGeometry("full");
    const camera = { cosYaw: 1, sinYaw: 0 };
    const a = new Float32Array(3);
    const b = new Float32Array(3);
    for (const yaw of [-MAX_YAW, -0.2, 0, 0.31, MAX_YAW]) {
      setCamera(camera, yaw);
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const p = nodes[i]!;
          const q = nodes[j]!;
          rotateToView(camera, p.x, p.y, p.z, a);
          rotateToView(camera, q.x, q.y, q.z, b);
          expect(
            Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!),
          ).toBeCloseTo(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), 5);
        }
      }
    }
    // 固定仰角让赤道投影为椭圆：赤道上正前方的点落在球心下方。
    setCamera(camera, 0);
    rotateToView(camera, 0, 0, 1, a);
    expect(a[1]).toBeGreaterThan(0.25);
    expect(a[1]).toBeLessThan(0.4);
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
          getGeometry("full"),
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
    const geometry = getGeometry("full");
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
      return samples.join("|");
    };
    const motions = ORB_ACTIVITY_NAMES.map(yawFree);
    expect(new Set(motions).size).toBe(ORB_ACTIVITY_NAMES.length);
    // 每种 Activity 在一个周期内都真的有球面上的变化。
    for (const activity of ORB_ACTIVITY_NAMES) {
      const samples = yawFree(activity).split("|");
      expect(new Set(samples).size, activity).toBeGreaterThan(1);
    }
  });

  it("gives every activity a representative frame with a visible signal", () => {
    for (const detail of DETAILS) {
      const geometry = getGeometry(detail);
      for (const activity of ORB_ACTIVITY_NAMES) {
        const frame = createFrame();
        writeActivityFrame(
          frame,
          geometry,
          activity,
          representativeTime(activity),
        );
        const overlays = frame.segmentCount + frame.curveCount;
        const lit = [...frame.nodeActive].some(value => value > 0.3);
        expect(overlays > 0 && lit, `${detail}/${activity}`).toBe(true);
      }
    }
  });

  it("keeps the compact orb readable at 20px", () => {
    const geometry = getGeometry("compact");
    const frame = createFrame();
    // 静止轮廓在整个偏航范围内节点两两不重叠。
    for (let step = -6; step <= 6; step++) {
      resetFrame(frame, geometry);
      frame.yaw = (MAX_YAW * step) / 6;
      projectFrame(frame);
      for (let i = 0; i < frame.nodeCount; i++) {
        for (let j = i + 1; j < frame.nodeCount; j++) {
          const gap = Math.hypot(
            frame.screenX[i]! - frame.screenX[j]!,
            frame.screenY[i]! - frame.screenY[j]!,
          );
          const radii =
            geometry.nodeRadius *
            (depthScale(frame.depth[i]!) + depthScale(frame.depth[j]!));
          expect(gap).toBeGreaterThan(radii);
        }
      }
    }
    // 所有 Activity 的整个周期都不溢出画布。
    for (const detail of DETAILS) {
      const g = getGeometry(detail);
      for (const activity of ORB_ACTIVITY_NAMES) {
        const { period } = ORB_ACTIVITIES[activity];
        for (let step = 0; step < 32; step++) {
          writeActivityFrame(frame, g, activity, (period * step) / 32);
          projectFrame(frame);
          for (let i = 0; i < frame.nodeCount; i++) {
            const reach =
              Math.hypot(frame.screenX[i]!, frame.screenY[i]!) +
              g.nodeRadius * frame.nodeScale[i]! * depthScale(frame.depth[i]!);
            expect(reach, `${detail}/${activity}`).toBeLessThan(VIEW_EXTENT);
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
    // 12 个节点 + 中心核都仍在绘制。
    expect(middle.match(/^fill\(\)$/gm)?.length ?? 0).toBeGreaterThanOrEqual(
      13,
    );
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
