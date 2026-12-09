import type {
  OrbActivity,
  OrbActivityDefinition,
  OrbFrame,
  OrbGeometry,
} from "./types";

import {
  bump,
  LOOP_CENTER,
  LOOP_RADIUS,
  placeDot,
  pushDotSegment,
  resetFrame,
  smoothstep,
  TAU,
  wrap,
} from "./geometry";
import { MAX_YAW } from "./projection";

// 七种 Activity 的时间函数。
//
// 视觉概念「点阵球」：整颗球只有沿斐波那契球面均匀分布的点，没有核心、骨架或轮廓。
// 球只在 ±30° 内缓慢往复偏航（不整圈自转），每种 Activity 改变的是「点阵内部的亮区
// 怎样迁移、点怎样离开或回到球面」：
//
// - thinking：一对对径亮区交替亮起，从一点扩开成一片再收拢，试探轴成对轮转；
// - searching：一条纬度带自北向南扫过球面（投影为一圈移动的椭圆），带内的点被点亮；
// - solving：点沿径向离开球面、错位并与近邻牵连，再按固定节拍逐个归位并闪一下；
// - working：一段弧信号沿一条倾斜大圆推进，经过的点依次点亮并拖出尾迹；
// - connecting：点从球外沿径向汇聚到球面，一圈点按最近邻依次相连成闭环，环内随之亮起；
// - listening：径向波纹从正面向四周扩散（投影为同心圆，随视深衰减），点沿径向轻微起伏；
// - responding：一条经线扫过前半球，线上的点由北向南相连，身后留下亮带（RTL 下翻转方向）。
//
// 区分依赖几何形态（对径亮区 / 纬度带 / 径向位移 / 倾斜大圆 / 闭环 / 同心波纹 / 经线），
// 颜色只用于强调信号。所有函数都是周期位置 `t` 的纯函数，不使用随机数。

// 角距 → 余弦：`dot(p, a) > cos(angle)` 判断点在不在以 `a` 为中心的球冠内。
function capWeight(dot: number, angle: number) {
  const a = Math.acos(dot > 1 ? 1 : dot < -1 ? -1 : dot);
  return smoothstep(angle, angle * 0.35, a);
}

function dotWith(
  geometry: OrbGeometry,
  i: number,
  v: readonly [number, number, number],
) {
  return geometry.x[i]! * v[0] + geometry.y[i]! * v[1] + geometry.z[i]! * v[2];
}

// thinking 的 6 条试探轴：正二十面体的 6 条对径轴，均匀分布，相邻两次试探方向差异明显。
const PHI = (1 + Math.sqrt(5)) / 2;
const AXES = (
  [
    [0, 1, PHI],
    [PHI, 0, 1],
    [1, PHI, 0],
    [0, 1, -PHI],
    [-PHI, 0, 1],
    [1, -PHI, 0],
  ] as const
).map(([x, y, z]) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as const;
});

const thinking: OrbActivityDefinition = {
  period: 3.2,
  // 第一条轴的正端亮区正扩到最大。
  representative: 0.35 / AXES.length,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const step = t * AXES.length;
    const index = Math.floor(step);
    const axis = AXES[index % AXES.length]!;
    const u = step - index;
    // 正端先亮、对端后亮，交替出现；两端在每次试探的首尾都为 0，轴切换处无缝。
    const plus = bump(u, 0.35, 0.34);
    const minus = bump(u, 0.65, 0.34);
    // 亮区角半径：从一点扩开再收拢。
    const reach = geometry.spacing * 1.2 + 0.55 * Math.sin(Math.PI * u);
    for (let i = 0; i < frame.count; i++) {
      const d = dotWith(geometry, i, axis);
      const lit = Math.max(
        plus * capWeight(d, reach),
        minus * capWeight(-d, reach),
      );
      if (lit <= 0) {
        continue;
      }
      placeDot(frame, geometry, i, 1 + 0.05 * lit);
      frame.active[i] = lit;
      frame.scale[i] = 1 + 0.35 * lit;
    }
  },
};

const searching: OrbActivityDefinition = {
  period: 2.8,
  // 纬度带刚越过北半球中部。
  representative: 0.34,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    // 带中心从北极外侧扫到南极外侧，两端各留一点余量用于淡入淡出。
    const center = 1.25 - smoothstep(0.02, 0.84, t) * 2.5;
    const alpha = smoothstep(0, 0.08, t) * (1 - smoothstep(0.8, 0.94, t));
    const width = geometry.detail === "compact" ? 0.36 : 0.22;
    for (let i = 0; i < frame.count; i++) {
      const hit = bump(geometry.y[i]!, center, width) * alpha;
      if (hit <= 0) {
        continue;
      }
      placeDot(frame, geometry, i, 1 + 0.04 * hit);
      frame.active[i] = hit;
      frame.scale[i] = 1 + 0.3 * hit;
    }
  },
};

// 牵连线最多画这么多条（每隔若干个点取一个）。
const TETHERS = 24;

const solving: OrbActivityDefinition = {
  period: 3.6,
  // 约一半的点已经归位。
  representative: 0.58,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const { count } = frame;
    const scatter = smoothstep(0, 0.25, t);
    for (let i = 0; i < count; i++) {
      // 归位时刻由固定节拍决定（√2 低差异序列）：分散在球面各处，而不是自北向南。
      const settleAt = 0.36 + 0.42 * geometry.beat[i]!;
      const displaced =
        scatter * (1 - smoothstep(settleAt, settleAt + 0.08, t));
      // 一半的点浮出球外、一半沉入球内，并绕极轴朝相反方向错位。
      const sign = i % 2 === 0 ? 1 : -1;
      const radial = 1 + sign * 0.18 * displaced;
      const twist = sign * 0.3 * displaced;
      const c = Math.cos(twist);
      const s = Math.sin(twist);
      const x = geometry.x[i]!;
      const z = geometry.z[i]!;
      frame.x[i] = (x * c + z * s) * radial;
      frame.y[i] = geometry.y[i]! * radial;
      frame.z[i] = (z * c - x * s) * radial;
      const lock = bump(t, settleAt + 0.09, 0.05);
      frame.active[i] = Math.max(lock, 0.25 * displaced);
      frame.scale[i] = 1 + 0.45 * lock;
    }
    if (geometry.detail === "full") {
      // 乱序期间，部分点与最近邻之间的牵连线显示结构正在被重新排列。
      const stride = Math.max(1, Math.floor(count / TETHERS));
      for (let i = 0; i < count; i += stride) {
        const j = geometry.neighbor[i]!;
        const settle = Math.max(
          smoothstep(
            0.36 + 0.42 * geometry.beat[i]!,
            0.44 + 0.42 * geometry.beat[i]!,
            t,
          ),
          smoothstep(
            0.36 + 0.42 * geometry.beat[j]!,
            0.44 + 0.42 * geometry.beat[j]!,
            t,
          ),
        );
        pushDotSegment(frame, i, j, 0.55 * scatter * (1 - settle));
      }
    }
  },
};

// working 的轨道：与赤道成 30°、前高后低的倾斜大圆（u、v 为轨道平面基，n 为法向）。
// 配合相机仰角，轨道正面经过球面上半部，投影为一个张开的椭圆。
const ORBIT_U = [1, 0, 0] as const;
const ORBIT_V = [0, 0.5, Math.sqrt(3) / 2] as const;
const ORBIT_N = [0, Math.sqrt(3) / 2, -0.5] as const;

const working: OrbActivityDefinition = {
  period: 2.4,
  // 信号头刚越过正前方，身后拖着一段弧。
  representative: 0.3,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const half = geometry.detail === "compact" ? 0.42 : 0.3;
    const trail = 0.38;
    for (let i = 0; i < frame.count; i++) {
      const off = Math.abs(dotWith(geometry, i, ORBIT_N));
      const near = smoothstep(half, half * 0.3, off);
      if (near <= 0) {
        continue;
      }
      const phase = wrap(
        Math.atan2(
          dotWith(geometry, i, ORBIT_V),
          dotWith(geometry, i, ORBIT_U),
        ) / TAU,
      );
      // 信号头刚经过的一段：behind ∈ [0, trail)，越靠近信号头越亮。
      const behind = wrap(t - phase);
      const lit = behind < trail ? (1 - behind / trail) ** 1.5 : 0;
      frame.active[i] = near * Math.max(0.1, lit);
      frame.scale[i] = 1 + 0.35 * lit * near;
      placeDot(frame, geometry, i, 1 + 0.04 * lit * near);
    }
  },
};

const connecting: OrbActivityDefinition = {
  period: 3.4,
  // 点已汇聚到球面，闭环连到一大半。
  representative: 0.62,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const { loop } = geometry;
    // 0–0.35 汇聚；0.35–0.72 依次连线；0.72–0.86 环内亮起；0.86–1 解散回球外。
    const gather = smoothstep(0, 0.35, t) * (1 - smoothstep(0.86, 1, t));
    for (let i = 0; i < frame.count; i++) {
      placeDot(frame, geometry, i, 1 + 0.22 * (1 - gather));
      frame.scale[i] = 0.7 + 0.3 * gather;
    }
    const fade = 1 - smoothstep(0.86, 0.96, t);
    const lines = geometry.detail === "full";
    for (let k = 0; k < loop.length; k++) {
      const i = loop[k]!;
      const j = loop[(k + 1) % loop.length]!;
      const start = 0.35 + (k / loop.length) * 0.37;
      const grow = smoothstep(start, start + 0.06, t) * fade;
      if (grow <= 0) {
        continue;
      }
      if (lines) {
        pushDotSegment(frame, i, j, 0.75 * fade, grow);
      }
      frame.active[i] = Math.max(frame.active[i]!, grow);
      frame.scale[i] = Math.max(frame.scale[i]!, 1 + 0.3 * grow);
      frame.active[j] = Math.max(frame.active[j]!, grow * grow * 0.8);
    }
    // 闭环接通后，环内的点一起亮起：表示连接已经建立。
    const inside = smoothstep(0.72, 0.82, t) * fade;
    if (inside > 0) {
      for (let i = 0; i < frame.count; i++) {
        const d = dotWith(geometry, i, LOOP_CENTER);
        frame.active[i] = Math.max(
          frame.active[i]!,
          0.55 * inside * capWeight(d, LOOP_RADIUS),
        );
      }
    }
  },
};

// listening 波纹的发源方向：世界空间正前方。
const FRONT = [0, 0, 1] as const;

const listening: OrbActivityDefinition = {
  period: 2.6,
  // 一圈波纹已从正面扩散到球面中部。
  representative: 0.3,
  write(frame, geometry, t) {
    resetFrame(frame, geometry);
    const waves = geometry.detail === "compact" ? 1 : 2;
    for (let i = 0; i < frame.count; i++) {
      // 点与正前方的角距（0–1）。
      const angle =
        Math.acos(Math.min(1, Math.max(-1, dotWith(geometry, i, FRONT)))) /
        Math.PI;
      let lift = 0;
      for (let w = 0; w < waves; w++) {
        const u = wrap(t + w / waves);
        lift = Math.max(
          lift,
          bump(angle, -0.1 + u * 1.15, 0.12) * Math.sin(Math.PI * u),
        );
      }
      placeDot(frame, geometry, i, 1 + 0.07 * lift);
      frame.active[i] = 0.08 + 0.8 * lift;
      frame.scale[i] = 1 + 0.25 * lift;
    }
  },
};

// 经线扫过的经度范围：前半球再各向外多 0.4 rad。
const SWEEP = Math.PI / 2 + 0.4;

const responding: OrbActivityDefinition = {
  period: 2.4,
  // 经线扫到正面偏起始侧，身后已留下亮带。
  representative: 0.4,
  write(frame, geometry, t, direction) {
    resetFrame(frame, geometry);
    const travel = smoothstep(0, 0.78, t);
    const fade = smoothstep(0, 0.06, t) * (1 - smoothstep(0.8, 0.96, t));
    // 扫描经线沿书写方向推进：LTR 自左向右，RTL 自右向左。
    const sweep = -SWEEP + travel * SWEEP * 2;
    const width = geometry.detail === "compact" ? 0.45 : 0.28;
    const lines = geometry.detail === "full";
    let previous = -1;
    for (let i = 0; i < frame.count; i++) {
      const x = geometry.lon[i]! * direction;
      if (Math.abs(x) > SWEEP) {
        continue;
      }
      const near = bump(x, sweep, width) * fade;
      const passed = smoothstep(x - 0.05, x + 0.4, sweep) * fade;
      frame.active[i] = Math.max(near, 0.22 * passed);
      frame.scale[i] = 1 + 0.3 * near;
      // 线上的点按下标（由北向南）依次相连。
      if (lines && near > 0.45) {
        if (previous >= 0) {
          pushDotSegment(
            frame,
            previous,
            i,
            0.55 * Math.min(near, frame.active[previous]!),
          );
        }
        previous = i;
      }
    }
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
