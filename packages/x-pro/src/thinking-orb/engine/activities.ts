import type {
  OrbActivity,
  OrbActivityDefinition,
  OrbFrame,
  OrbGeometry,
} from "./types";

import {
  bump,
  pulse,
  pushArc,
  pushRing,
  pushSegment,
  resetFrame,
  smoothstep,
  TAU,
  wrap,
} from "./geometry";

/**
 * 七种 Activity 的时间函数。
 *
 * 视觉概念「星格」（Lattice）：一圈等距节点、一个中心核、一条极淡的骨架圆。
 * 每种 Activity 只改变「信号在这套固定结构上怎样流动」，而不更换结构本身：
 *
 * - thinking：信号从中心核沿一对对称辐条向外试探，辐条成对轮转——内部在形成想法；
 * - searching：一条水平扫描线自上而下扫过，经过的节点被点亮——遍历资料；
 * - solving：节点离开原位、彼此牵连成乱序结构，再逐个归位并闪一下——方案逐渐成形；
 * - working：一段弧形信号沿骨架圆持续推进，经过的节点被点亮——沿固定路径执行；
 * - connecting：节点从外侧汇聚到环上，相邻节点依次连成闭环，最后接通中心——建立连接；
 * - listening：中心核收敛、骨架圆向外泛起波纹，节点随波纹轻微起伏——等待输入；
 * - responding：节点按书写方向从起始侧依次点亮并彼此相连，中心核向终止侧送出信号——流式展开。
 *
 * 区分依赖几何形态（辐条 / 横线 / 位移 / 弧 / 闭环 / 波纹 / 方向推进），颜色只用于强调信号。
 * 所有函数都是周期位置 `t` 的纯函数，不使用随机数，`t = 0` 与 `t = 1` 结果一致。
 */

const thinking: OrbActivityDefinition = {
  period: 3.2,
  // 一对辐条正处于最亮处。
  representative: 0.125,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const count = geometry.nodes.length;
    const pairs = count / 2;
    const step = t * pairs;
    const pair = Math.floor(step) % pairs;
    const local = step - Math.floor(step);
    const strength = Math.sin(Math.PI * local);
    const breath = Math.sin(TAU * t * pairs);

    frame.coreScale = 1 + 0.12 * breath;
    frame.coreActive = 0.45 + 0.45 * strength;

    for (let side = 0; side < 2; side++) {
      const index = pair + side * pairs;
      const node = geometry.nodes[index]!;
      // 辐条从核边缘长向节点，信号最强时节点被轻微吸向中心。
      const reach = 0.25 + 0.75 * smoothstep(0, 0.45, local);
      const pull = 1 - 0.1 * strength;
      frame.nodeX[index] = node.x * pull;
      frame.nodeY[index] = node.y * pull;
      frame.nodeActive[index] = strength;
      frame.nodeScale[index] = 1 + 0.2 * strength;
      const inner = geometry.coreRadius * 1.4;
      pushSegment(
        frame,
        node.x * inner,
        node.y * inner,
        node.x * pull * reach,
        node.y * pull * reach,
        strength * 0.9,
      );
    }
  },
};

const SCAN_SPAN = 1.3;

const searching: OrbActivityDefinition = {
  period: 2.8,
  // 扫描线位于上半部，已点亮最上方的节点。
  representative: 0.3,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const travel = smoothstep(0, 0.82, t);
    const y = -SCAN_SPAN + travel * SCAN_SPAN * 2;
    // 扫到底后淡出，下一周期从顶部淡入，保证循环无缝。
    const alpha = smoothstep(0, 0.08, t) * (1 - smoothstep(0.78, 0.92, t));
    const radius = 1.18;
    const half = Math.sqrt(Math.max(0, radius * radius - y * y));
    if (half > 0.05) {
      pushSegment(frame, -half, y, half, y, alpha * 0.9);
    }
    const width = geometry.detail === "compact" ? 0.55 : 0.4;
    for (let i = 0; i < frame.nodeCount; i++) {
      const hit = bump(frame.nodeY[i]!, y, width) * alpha;
      frame.nodeActive[i] = hit;
      frame.nodeScale[i] = 1 + 0.25 * hit;
    }
    frame.coreActive = 0.2 + 0.6 * bump(0, y, width) * alpha;
  },
};

const solving: OrbActivityDefinition = {
  period: 3.6,
  // 一半节点已经归位，一半仍处于乱序结构中。
  representative: 0.62,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const count = geometry.nodes.length;
    const scatter = smoothstep(0, 0.28, t);
    for (let i = 0; i < count; i++) {
      const node = geometry.nodes[i]!;
      // 每个节点在固定时刻依次归位：顺序由下标决定，可复现。
      const settleAt = 0.42 + (i / count) * 0.36;
      const settled = smoothstep(settleAt, settleAt + 0.1, t);
      const displaced = scatter * (1 - settled);
      // 偶数节点向内收、奇数节点向外推，并朝相反方向偏转，形成交错的「重组」形态。
      const sign = i % 2 === 0 ? 1 : -1;
      const radial = 1 - sign * 0.32 * displaced;
      const angle = node.angle + sign * 0.42 * displaced;
      frame.nodeX[i] = Math.sin(angle) * radial;
      frame.nodeY[i] = -Math.cos(angle) * radial;
      const lock = bump(t, settleAt + 0.1, 0.09);
      frame.nodeActive[i] = Math.max(lock, displaced * 0.35);
      frame.nodeScale[i] = 1 + 0.3 * lock;
    }
    // 乱序期间，相邻节点之间的牵连线显示出结构正在被重新排列。
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const settleI = smoothstep(
        0.42 + (i / count) * 0.36,
        0.52 + (i / count) * 0.36,
        t,
      );
      const tangled = scatter * (1 - settleI);
      pushSegment(
        frame,
        frame.nodeX[i]!,
        frame.nodeY[i]!,
        frame.nodeX[j]!,
        frame.nodeY[j]!,
        tangled * 0.55,
      );
    }
    frame.coreActive = 0.3 + 0.5 * scatter * (1 - smoothstep(0.75, 0.95, t));
    frame.ringAlpha = 1 - 0.6 * scatter * (1 - smoothstep(0.75, 0.95, t));
  },
};

const working: OrbActivityDefinition = {
  period: 2.4,
  // 信号头位于右上方，身后拖着一段弧。
  representative: 0.2,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const head = t;
    const trail = geometry.detail === "compact" ? 0.22 : 0.16;
    // 角度以 12 点为 0、顺时针；Canvas 的 0 弧度在 3 点方向，需要减去 π/2。
    const end = head * TAU - Math.PI / 2;
    pushArc(frame, 1, end - trail * TAU, end, 0.9);
    for (let i = 0; i < frame.nodeCount; i++) {
      const position = geometry.nodes[i]!.angle / TAU;
      // 只点亮信号头已经经过的一小段：behind ∈ [0, trail*2]。
      const behind = wrap(head - position);
      const lit = behind < trail * 2 ? 1 - behind / (trail * 2) : 0;
      const eased = lit * lit;
      frame.nodeActive[i] = eased;
      frame.nodeScale[i] = 1 + 0.2 * eased;
    }
    frame.coreActive = 0.35;
  },
};

const connecting: OrbActivityDefinition = {
  period: 3.4,
  // 节点已汇聚，闭环连到一大半。
  representative: 0.62,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const count = geometry.nodes.length;
    // 0–0.35 汇聚；0.35–0.72 依次连线；0.72–0.86 接通中心；0.86–1 解散回外侧。
    const gather = smoothstep(0, 0.35, t) * (1 - smoothstep(0.86, 1, t));
    for (let i = 0; i < count; i++) {
      const node = geometry.nodes[i]!;
      const sign = i % 2 === 0 ? 1 : -1;
      const spread = 1 - gather;
      const radial = 1 + 0.32 * spread;
      const angle = node.angle + sign * 0.3 * spread;
      frame.nodeX[i] = Math.sin(angle) * radial;
      frame.nodeY[i] = -Math.cos(angle) * radial;
      frame.nodeScale[i] = 0.75 + 0.25 * gather;
    }
    const fade = 1 - smoothstep(0.86, 0.96, t);
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const start = 0.35 + (i / count) * 0.37;
      const grow = smoothstep(start, start + 0.08, t) * fade;
      if (grow <= 0) {
        continue;
      }
      const x1 = frame.nodeX[i]!;
      const y1 = frame.nodeY[i]!;
      const x2 = x1 + (frame.nodeX[j]! - x1) * grow;
      const y2 = y1 + (frame.nodeY[j]! - y1) * grow;
      pushSegment(frame, x1, y1, x2, y2, 0.8 * fade);
      frame.nodeActive[i] = Math.max(frame.nodeActive[i]!, grow * 0.8);
      frame.nodeActive[j] = Math.max(frame.nodeActive[j]!, grow * grow * 0.8);
    }
    const link = smoothstep(0.72, 0.84, t) * fade;
    frame.coreActive = 0.2 + 0.7 * link;
    frame.coreScale = 0.85 + 0.25 * link;
    if (link > 0) {
      const inner = geometry.coreRadius * 1.4;
      for (let i = 0; i < count; i += 2) {
        pushSegment(
          frame,
          geometry.nodes[i]!.x * inner,
          geometry.nodes[i]!.y * inner,
          frame.nodeX[i]! * 0.82,
          frame.nodeY[i]! * 0.82,
          link * 0.55,
        );
      }
    }
    frame.ringAlpha = 0.4 + 0.6 * gather;
  },
};

const listening: OrbActivityDefinition = {
  period: 2.6,
  // 一圈波纹刚离开骨架圆。
  representative: 0.3,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const waves = geometry.detail === "compact" ? 1 : 2;
    for (let w = 0; w < waves; w++) {
      const u = wrap(t + w / waves);
      const radius = 1.02 + 0.4 * u;
      pushRing(frame, radius, Math.sin(Math.PI * u) * 0.7);
    }
    // 节点随波纹离开骨架圆的时刻轻微外扩，形成「对声音作出反应」的起伏。
    const lift = pulse(t, 0.12, 0.2);
    for (let i = 0; i < frame.nodeCount; i++) {
      const node = geometry.nodes[i]!;
      const radial = 1 + 0.08 * lift;
      frame.nodeX[i] = node.x * radial;
      frame.nodeY[i] = node.y * radial;
      frame.nodeActive[i] = 0.25 + 0.5 * lift;
    }
    frame.coreScale = 0.8 + 0.1 * Math.cos(TAU * t);
    frame.coreActive = 0.35;
  },
};

const responding: OrbActivityDefinition = {
  period: 2.2,
  // 起始侧一半节点已点亮并连成折线，信号正向终止侧推进。
  representative: 0.45,
  write(frame, geometry, t, direction) {
    resetFrame(frame, geometry);
    const count = geometry.nodes.length;
    const travel = smoothstep(0, 0.78, t);
    // 推进前沿沿书写方向移动：LTR 自左向右，RTL 自右向左。
    const front = -1.35 + travel * 2.7;
    const fade = 1 - smoothstep(0.8, 0.96, t);
    for (let i = 0; i < count; i++) {
      const x = geometry.nodes[i]!.x * direction;
      const lit = smoothstep(x - 0.15, x + 0.35, front) * fade;
      frame.nodeActive[i] = lit;
      frame.nodeScale[i] = 1 + 0.15 * bump(x, front, 0.4) * fade;
    }
    // 已点亮的相邻节点依次连成上下两条折线，形成从起始侧展开的形态。
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const alpha = Math.min(frame.nodeActive[i]!, frame.nodeActive[j]!);
      pushSegment(
        frame,
        frame.nodeX[i]!,
        frame.nodeY[i]!,
        frame.nodeX[j]!,
        frame.nodeY[j]!,
        alpha * 0.6,
      );
    }
    // 中心核向终止侧连续送出短信号。
    const dashes = geometry.detail === "compact" ? 1 : 2;
    for (let d = 0; d < dashes; d++) {
      const u = wrap(t * 3 + d / dashes);
      const x1 = (geometry.coreRadius + 0.05 + 0.55 * u) * direction;
      const x2 = x1 + 0.22 * direction;
      pushSegment(frame, x1, 0, x2, 0, Math.sin(Math.PI * u) * 0.8 * fade);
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

/**
 * 写入某个 Activity 在本地时间 `time`（秒）处的帧。
 */
export function writeActivityFrame(
  frame: OrbFrame,
  geometry: OrbGeometry,
  activity: OrbActivity,
  time: number,
  direction: 1 | -1 = 1,
) {
  const definition = ORB_ACTIVITIES[activity];
  definition.write(frame, geometry, wrap(time / definition.period), direction);
}

/** 某个 Activity 代表帧对应的本地时间（秒）。 */
export function representativeTime(activity: OrbActivity) {
  const definition = ORB_ACTIVITIES[activity];
  return definition.representative * definition.period;
}
