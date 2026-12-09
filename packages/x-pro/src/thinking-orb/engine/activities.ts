import type {
  OrbActivity,
  OrbActivityDefinition,
  OrbCircle,
  OrbFrame,
  OrbGeometry,
} from "./types";

import {
  bump,
  placeNode,
  pulse,
  pushCurve,
  pushNodeSegment,
  pushSegment,
  resetFrame,
  smoothstep,
  TAU,
  wrap,
} from "./geometry";
import { MAX_YAW } from "./projection";

// 七种 Activity 的时间函数。
//
// 视觉概念「球面星格」：球面上均匀分布的节点、球心的中心核、几条极淡的骨架大圆。
// 整颗球只在 ±30° 内缓慢往复偏航（不整圈自转），每种 Activity 改变的是
// 「信号在球面上怎样流动」：
//
// - thinking：中心核沿一对对径轴同时向两侧试探，信号到达球面处点亮节点及其近邻，轴成对轮转；
// - searching：一条纬度带自北向南扫过球面（投影为一圈移动的椭圆），带内节点点亮；
// - solving：节点沿径向离开球面、绕极轴错位并互相牵连，再逐个归位并闪一下；
// - working：一段弧信号沿一条倾斜的大圆轨道推进，靠近轨道的节点依次点亮；
// - connecting：节点从球外沿径向汇聚到球面，沿相邻边连成闭环，最后接通中心；
// - listening：径向波纹从球面沿赤道面向外扩散，节点随之沿径向轻微起伏；
// - responding：一条经线按书写方向扫过前半球，节点依次点亮并连成折线，中心核向终止侧送出信号。
//
// 区分依赖几何形态（对径轴 / 纬度带 / 径向位移 / 倾斜轨道 / 闭环 / 波纹 / 经线），
// 颜色只用于强调信号。所有函数都是周期位置 `t` 的纯函数，不使用随机数。

function dot3(frame: OrbFrame, i: number, v: readonly number[]) {
  return (
    frame.nodeX[i]! * v[0]! + frame.nodeY[i]! * v[1]! + frame.nodeZ[i]! * v[2]!
  );
}

const THINKING_PROBES = 6;

const thinking: OrbActivityDefinition = {
  period: 3.2,
  // 第一条试探轴正处于最亮处。
  representative: 0.5 / THINKING_PROBES,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const { axes, nodes } = geometry;
    // 每周期固定 6 次试探：full 的 6 条轴各一次，compact 的 3 条轴各两次，节奏一致。
    const step = t * THINKING_PROBES;
    const [a, b] = axes[Math.floor(step) % axes.length]!;
    const local = step - Math.floor(step);
    const strength = Math.sin(Math.PI * local);
    const reach = 0.2 + 0.8 * smoothstep(0, 0.45, local);
    const arrived = smoothstep(0.3, 0.5, local) * strength;

    frame.coreScale = 1 + 0.12 * Math.sin(TAU * step);
    frame.coreActive = 0.4 + 0.5 * strength;

    const axis = nodes[a]!;
    for (let i = 0; i < frame.nodeCount; i++) {
      const n = nodes[i]!;
      const d = Math.abs(n.x * axis.x + n.y * axis.y + n.z * axis.z);
      if (i === a || i === b) {
        // 信号穿出球面，把轴端节点轻轻推出。
        placeNode(frame, geometry, i, 1 + 0.08 * arrived);
        frame.nodeActive[i] = arrived;
        frame.nodeScale[i] = 1 + 0.25 * arrived;
      } else if (d > 0.4) {
        frame.nodeActive[i] = 0.35 * arrived;
      }
    }
    const inner = geometry.coreRadius * 1.3;
    const outer = reach * (1 + 0.08 * arrived);
    for (let sign = 1; sign >= -1; sign -= 2) {
      pushSegment(
        frame,
        axis.x * inner * sign,
        axis.y * inner * sign,
        axis.z * inner * sign,
        axis.x * outer * sign,
        axis.y * outer * sign,
        axis.z * outer * sign,
        strength * 0.9,
      );
    }
  },
};

const LATITUDE: OrbCircle = { c: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1] };
const band: {
  c: [number, number, number];
  u: OrbCircle["u"];
  v: OrbCircle["v"];
} = {
  c: [0, 0, 0],
  u: LATITUDE.u,
  v: LATITUDE.v,
};

const searching: OrbActivityDefinition = {
  period: 2.8,
  // 纬度带刚越过北纬上圈、接近赤道，带内节点正被点亮。
  representative: 0.38,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    // 极角从北极（0）扫到南极（π），两端各留一点余量用于淡入淡出。
    const polar = Math.min(
      Math.PI,
      Math.max(0, -0.2 + smoothstep(0, 0.84, t) * (Math.PI + 0.4)),
    );
    const y = Math.cos(polar);
    const alpha = smoothstep(0, 0.08, t) * (1 - smoothstep(0.8, 0.94, t));
    band.c[1] = y;
    pushCurve(frame, band, Math.sin(polar) * 1.04, 0, TAU, alpha * 0.9);
    const width = geometry.detail === "compact" ? 0.55 : 0.34;
    for (let i = 0; i < frame.nodeCount; i++) {
      const hit = bump(frame.nodeY[i]!, y, width) * alpha;
      frame.nodeActive[i] = hit;
      frame.nodeScale[i] = 1 + 0.25 * hit;
    }
    frame.coreActive = 0.2 + 0.5 * bump(0, y, width) * alpha;
  },
};

const solving: OrbActivityDefinition = {
  period: 3.6,
  // 一半节点已经归位，一半仍离开球面。
  representative: 0.6,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const count = frame.nodeCount;
    const scatter = smoothstep(0, 0.28, t);
    const settleOf = (i: number) => 0.4 + (i / count) * 0.38;
    for (let i = 0; i < count; i++) {
      const n = geometry.nodes[i]!;
      // 每个节点在固定时刻依次归位：顺序由下标决定，可复现。
      const settleAt = settleOf(i);
      const displaced = scatter * (1 - smoothstep(settleAt, settleAt + 0.1, t));
      // 偶数节点沉入球内、奇数节点浮出球外，并绕极轴朝相反方向错位。
      const sign = i % 2 === 0 ? 1 : -1;
      const radial = 1 - sign * 0.3 * displaced;
      const twist = sign * 0.5 * displaced;
      const c = Math.cos(twist);
      const s = Math.sin(twist);
      frame.nodeX[i] = (n.x * c + n.z * s) * radial;
      frame.nodeY[i] = n.y * radial;
      frame.nodeZ[i] = (n.z * c - n.x * s) * radial;
      const lock = bump(t, settleAt + 0.1, 0.08);
      frame.nodeActive[i] = Math.max(lock, displaced * 0.35);
      frame.nodeScale[i] = 1 + 0.3 * lock;
    }
    // 乱序期间，节点之间的牵连线显示结构正在被重新排列。
    for (let i = 0; i < count; i++) {
      const settle = smoothstep(settleOf(i), settleOf(i) + 0.1, t);
      pushNodeSegment(frame, i, (i + 1) % count, scatter * (1 - settle) * 0.5);
    }
    const open = scatter * (1 - smoothstep(0.76, 0.95, t));
    frame.coreActive = 0.3 + 0.5 * open;
    frame.skeletonAlpha = 1 - 0.6 * open;
  },
};

// working 的轨道：与赤道成 30°、前低后高的倾斜大圆。
const ORBIT: OrbCircle = {
  c: [0, 0, 0],
  u: [1, 0, 0],
  v: [0, -0.5, Math.sqrt(3) / 2],
};
const ORBIT_NORMAL = [0, -Math.sqrt(3) / 2, -0.5] as const;

const working: OrbActivityDefinition = {
  period: 2.4,
  // 信号头刚越过正前方的节点，身后拖着一段弧。
  representative: 0.27,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const trail = geometry.detail === "compact" ? 0.2 : 0.15;
    const head = t * TAU;
    pushCurve(frame, ORBIT, 1, 0, TAU, 0.18);
    pushCurve(frame, ORBIT, 1, head - trail * TAU, head, 0.95);
    for (let i = 0; i < frame.nodeCount; i++) {
      const near = smoothstep(
        0.8,
        0.15,
        Math.abs(dot3(frame, i, ORBIT_NORMAL)),
      );
      if (near <= 0) {
        continue;
      }
      const phase = wrap(
        Math.atan2(dot3(frame, i, ORBIT.v), dot3(frame, i, ORBIT.u)) / TAU,
      );
      // 只点亮信号头刚经过的一小段：behind ∈ [0, trail*2]。
      const behind = wrap(t - phase);
      const lit = behind < trail * 2 ? 1 - behind / (trail * 2) : 0;
      frame.nodeActive[i] = lit * near;
      frame.nodeScale[i] = 1 + 0.2 * lit * near;
    }
    frame.coreActive = 0.35;
  },
};

const connecting: OrbActivityDefinition = {
  period: 3.4,
  // 节点已汇聚到球面，闭环连到一大半。
  representative: 0.6,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const { loop } = geometry;
    // 0–0.35 汇聚；0.35–0.72 依次连线；0.72–0.86 接通中心；0.86–1 解散回球外。
    const gather = smoothstep(0, 0.35, t) * (1 - smoothstep(0.86, 1, t));
    const spread = 1 - gather;
    for (let i = 0; i < frame.nodeCount; i++) {
      placeNode(frame, geometry, i, 1 + 0.3 * spread);
      frame.nodeScale[i] = 0.75 + 0.25 * gather;
    }
    const fade = 1 - smoothstep(0.86, 0.96, t);
    for (let k = 0; k < loop.length; k++) {
      const i = loop[k]!;
      const j = loop[(k + 1) % loop.length]!;
      const start = 0.35 + (k / loop.length) * 0.37;
      const grow = smoothstep(start, start + 0.08, t) * fade;
      if (grow <= 0) {
        continue;
      }
      pushNodeSegment(frame, i, j, 0.8 * fade, grow);
      frame.nodeActive[i] = Math.max(frame.nodeActive[i]!, grow * 0.8);
      frame.nodeActive[j] = Math.max(frame.nodeActive[j]!, grow * grow * 0.8);
    }
    const link = smoothstep(0.72, 0.84, t) * fade;
    frame.coreActive = 0.2 + 0.7 * link;
    frame.coreScale = 0.85 + 0.25 * link;
    if (link > 0) {
      // 接通中心：两极与闭环上每隔一个节点各连一条辐条。
      const inner = geometry.coreRadius * 1.3;
      for (let i = 0; i < frame.nodeCount; i++) {
        if (loop.indexOf(i) % 2 === 1) {
          continue;
        }
        const n = geometry.nodes[i]!;
        pushSegment(
          frame,
          n.x * inner,
          n.y * inner,
          n.z * inner,
          frame.nodeX[i]! * 0.88,
          frame.nodeY[i]! * 0.88,
          frame.nodeZ[i]! * 0.88,
          link * 0.5,
        );
        frame.nodeActive[i] = Math.max(frame.nodeActive[i]!, link * 0.8);
      }
    }
    frame.skeletonAlpha = 0.35 + 0.65 * gather;
  },
};

const listening: OrbActivityDefinition = {
  period: 2.6,
  // 一圈波纹刚离开球面，节点正随之外扩。
  representative: 0.15,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const waves = geometry.detail === "compact" ? 1 : 2;
    for (let w = 0; w < waves; w++) {
      const u = wrap(t + w / waves);
      pushCurve(
        frame,
        LATITUDE,
        1.04 + 0.38 * u,
        0,
        TAU,
        Math.sin(Math.PI * u) * 0.7,
      );
    }
    // 波纹离开球面时节点沿径向轻微外扩：上下两半球错开一点相位，读得出是一个球在起伏。
    for (let i = 0; i < frame.nodeCount; i++) {
      const lift = pulse(t, 0.1 + 0.04 * geometry.nodes[i]!.y, 0.2);
      placeNode(frame, geometry, i, 1 + 0.09 * lift);
      frame.nodeActive[i] = 0.2 + 0.5 * lift;
    }
    frame.coreScale = 0.8 + 0.1 * Math.cos(TAU * t);
    frame.coreActive = 0.35;
  },
};

const meridianCurve: {
  c: OrbCircle["c"];
  u: OrbCircle["u"];
  v: [number, number, number];
} = {
  c: [0, 0, 0],
  u: [0, 1, 0],
  v: [0, 0, 1],
};

// 经线扫过的经度范围：前半球再各向外多 0.5 rad。
const SWEEP = Math.PI / 2 + 0.5;

const responding: OrbActivityDefinition = {
  period: 2.4,
  // 经线扫到正面，起始侧节点已点亮并连成折线。
  representative: 0.42,
  write(frame, geometry, t, direction) {
    resetFrame(frame, geometry);
    const travel = smoothstep(0, 0.78, t);
    const fade = smoothstep(0, 0.06, t) * (1 - smoothstep(0.8, 0.96, t));
    // 扫描经线沿书写方向推进：LTR 自左向右，RTL 自右向左。
    const sweep = -SWEEP + travel * SWEEP * 2;
    const lon = sweep * direction;
    meridianCurve.v[0] = Math.sin(lon);
    meridianCurve.v[2] = Math.cos(lon);
    pushCurve(frame, meridianCurve, 1.04, 0, Math.PI, 0.75 * fade);

    const { byLon } = geometry;
    for (let i = 0; i < frame.nodeCount; i++) {
      const n = geometry.nodes[i]!;
      if (Math.abs(n.y) >= 0.99) {
        // 极点是每条经线的端点，随扫描整体亮起。
        frame.nodeActive[i] = 0.45 * fade;
        continue;
      }
      const x = n.lon * direction;
      if (Math.abs(x) > SWEEP) {
        continue;
      }
      frame.nodeActive[i] = smoothstep(x - 0.1, x + 0.4, sweep) * fade;
      frame.nodeScale[i] = 1 + 0.2 * bump(x, sweep, 0.5) * fade;
    }
    // 已点亮的节点按推进顺序连成折线。
    const last = byLon.length - 1;
    for (let k = 0; k < last; k++) {
      const i = byLon[direction === 1 ? k : last - k]!;
      const j = byLon[direction === 1 ? k + 1 : last - k - 1]!;
      const alpha = Math.min(frame.nodeActive[i]!, frame.nodeActive[j]!);
      pushNodeSegment(frame, i, j, alpha * 0.6);
    }
    // 中心核向终止侧连续送出短信号。
    const dashes = geometry.detail === "compact" ? 1 : 2;
    for (let d = 0; d < dashes; d++) {
      const u = wrap(t * 3 + d / dashes);
      const x1 = (geometry.coreRadius + 0.05 + 0.5 * u) * direction;
      pushSegment(
        frame,
        x1,
        0,
        0,
        x1 + 0.22 * direction,
        0,
        0,
        Math.sin(Math.PI * u) * 0.8 * fade,
      );
    }
    frame.coreActive = 0.4 + 0.4 * fade;
  },
};

export const ORB_ACTIVITIES: Record<OrbActivity, OrbActivityDefinition> = {
  thinking,
  searching,
  solving,
  working,
  connecting,
  listening,
  responding,
};

export const ORB_ACTIVITY_NAMES = Object.keys(ORB_ACTIVITIES) as OrbActivity[];

export function isOrbActivity(value: unknown): value is OrbActivity {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(ORB_ACTIVITIES, value)
  );
}

// 偏航角：在 ±`MAX_YAW` 之间按 Activity 周期往复一次，首尾相接。
export function yawAt(t: number) {
  return MAX_YAW * Math.sin(TAU * t);
}

// 写入某个 Activity 在本地时间 `time`（秒）处的帧（世界空间 + 偏航角）。
export function writeActivityFrame(
  frame: OrbFrame,
  geometry: OrbGeometry,
  activity: OrbActivity,
  time: number,
  direction: 1 | -1 = 1,
) {
  const definition = ORB_ACTIVITIES[activity];
  const t = wrap(time / definition.period);
  definition.write(frame, geometry, t, direction);
  frame.yaw = yawAt(t);
}

// 某个 Activity 代表帧对应的本地时间（秒）。
export function representativeTime(activity: OrbActivity) {
  const definition = ORB_ACTIVITIES[activity];
  return definition.representative * definition.period;
}
