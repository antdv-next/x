import type {
  OrbActivity,
  OrbActivityDefinition,
  OrbFrame,
  OrbGeometry,
} from "./types";

import {
  bump,
  placeDot,
  pulse,
  pushDotSegment,
  resetFrame,
  smoothstep,
  TAU,
  wrap,
} from "./geometry";
import { cameraRotation, MAX_YAW, rotationAxis } from "./projection";

// 七种 Activity 的时间函数。
//
// 视觉概念「点阵球」：整颗球只有沿斐波那契球面均匀分布的点，没有核心、骨架或轮廓。
// 每种 Activity 改变的是「点阵内部的亮区怎样迁移、点怎样离开或回到球面」，并自带一个
// 整体刚性旋转（匀速自转 / ±30° 往复偏航 / 绕进动轴翻滚）——旋转都是纯旋转，球体不会畸变：
//
// - thinking：三组不同方向的球面波叠加，亮斑自己浮现、分裂、消失，没有头也没有方向；
// - searching：环心绕着球面大幅游走，同心环一圈圈向它收拢；
// - solving：三条纬带整圈常亮，相邻两条的亮头反向流动，另有一条跨纬度的亮弧逆向扫过；
// - working：点沿径向离开球面、错位并与近邻牵连，再按固定节拍逐个归位并闪一下；
// - connecting：两条反向推进的螺旋亮带同时绕球；
// - listening：径向波纹从正面向四周扩散（投影为同心圆，随视深衰减），点沿径向轻微起伏；
// - responding：亮带沿经度持续流动（RTL 下反向）。
//
// 区分依赖几何形态（球面波 / 同心环 / 纬带 / 径向位移 / 双螺旋 / 同心波纹 / 经向流），
// 颜色只用于强调信号。所有函数都是本地时间 `time` 的纯函数，不使用随机数。

// 周期性的平滑亮斑：`th` 是相位（弧度），`w` 越大亮斑越宽。
function crest(th: number, w: number) {
  return Math.exp(-(1 - Math.cos(th)) / (2 * w));
}

function clampUnit(v: number) {
  return v > 1 ? 1 : v < -1 ? -1 : v;
}

function normalize(x: number, y: number, z: number) {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as const;
}

// ───────── 整体旋转 ─────────

// 匀速自转（弧度/秒），叠加固定仰角。
const spin = (rate: number) => (time: number) => cameraRotation(rate * time);

// ±30° 往复偏航，每个周期一次，首尾相接。
const sway = (period: number) => (time: number) =>
  cameraRotation(MAX_YAW * Math.sin((TAU * time) / period));

// 绕一条缓慢进动的轴匀速翻滚：球面每一处都会转到正面，没有「背面永远看不到」的问题。
const tumble = (time: number) =>
  rotationAxis(
    normalize(0.5 * Math.cos(time * 0.27), Math.sin(time * 0.19), 0.8),
    time * 0.38,
  );

// ───────── thinking：三波 ─────────

const thinking: OrbActivityDefinition = {
  representative: 3,
  rotation: tumble,
  write(frame, geometry, time) {
    resetFrame(frame, geometry);
    for (let i = 0; i < frame.count; i++) {
      const x = geometry.x[i]!;
      const y = geometry.y[i]!;
      const z = geometry.z[i]!;
      const s =
        Math.sin(2.6 * x + 2.2 * y - 0.9 * z - time * 1.9) +
        Math.sin(-1.9 * x + 1.4 * y + 2.7 * z + time * 1.6) +
        Math.sin(0.6 * x - 3.1 * y - 1.7 * z - time * 2.4);
      const lit = Math.pow(Math.abs(s) / 3, 2.4);
      frame.active[i] = lit;
      frame.scale[i] = 1 + 0.35 * lit;
    }
  },
};

// ───────── searching：游心 ─────────

const searching: OrbActivityDefinition = {
  representative: 0.6,
  rotation: spin(0.9),
  write(frame, geometry, time) {
    resetFrame(frame, geometry);
    const [ax, ay, az] = normalize(
      0.95 * Math.sin(time * 0.5),
      1,
      0.95 * Math.cos(time * 0.5),
    );
    for (let i = 0; i < frame.count; i++) {
      const d = geometry.x[i]! * ax + geometry.y[i]! * ay + geometry.z[i]! * az;
      const angle = Math.acos(clampUnit(d));
      const lit = crest(6 * angle + time * 2.6, 0.05);
      frame.active[i] = lit;
      frame.scale[i] = 1 + 0.4 * lit;
    }
  },
};

// ───────── solving：环流 ─────────
//
// 三条纬带按 y 等分（球面上面积均匀），带内整圈留底光、带间快速淡到 0，方向切换不会露缝。
// 五条带在这个点密度下读不出来（每条带只剩一行点），三条带才成条纹。

const solving: OrbActivityDefinition = {
  representative: 0.2,
  rotation: spin(0.3),
  write(frame, geometry, time) {
    resetFrame(frame, geometry);
    for (let i = 0; i < frame.count; i++) {
      const u = (geometry.y[i]! + 1) * 1.5;
      const band = Math.floor(u);
      const f = u - band;
      const dir = band % 2 === 0 ? 1 : -1;
      const mask = smoothstep(0.24, 0.33, f) * (1 - smoothstep(0.67, 0.76, f));
      const lon = geometry.lon[i]!;
      // 每条带上的亮头沿经度流动，相邻两条方向相反。
      const head = crest(lon - dir * time * 2.4, 0.5);
      // 跨纬度的亮弧，以另一种速度逆向扫过。
      const arc = crest(lon + time * 1.2, 0.03);
      frame.active[i] = Math.max(mask * (0.5 + 0.5 * head), 0.95 * arc);
      // 带间点压暗压小，让条纹从点阵里跳出来。
      frame.scale[i] = (0.75 + 0.35 * mask) * (1 + 0.6 * head);
      frame.alpha[i] = 0.5 + 0.5 * mask;
    }
  },
};

// ───────── working：散开再归位 ─────────
//
// 时间表收紧过：归位节拍排到周期末尾并跨过接缝，散开提前起步，周期首尾不再有整球无信号的空窗。

// 牵连线最多画这么多条（每隔若干个点取一个）。
const TETHERS = 24;
const WORKING_PERIOD = 3.6;

// 归位进度：节拍 `beat` 的点在 `0.3 + 0.65 × beat` 开始归位；窗口跨过接缝时，下一圈的那一项才参与。
function settleRamp(beat: number, u: number) {
  const start = 0.3 + 0.65 * beat;
  const end = start + 0.08;
  const ramp = smoothstep(start, end, u);
  return end > 1 ? Math.max(ramp, smoothstep(start, end, u + 1)) : ramp;
}

const working: OrbActivityDefinition = {
  representative: 2.4,
  rotation: sway(WORKING_PERIOD),
  write(frame, geometry, time) {
    resetFrame(frame, geometry);
    const { count } = frame;
    const u = wrap(time / WORKING_PERIOD);
    const scatter = smoothstep(0, 0.12, u);
    for (let i = 0; i < count; i++) {
      const beat = geometry.beat[i]!;
      const displaced = scatter * (1 - settleRamp(beat, u));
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
      const lock = pulse(u, wrap(0.39 + 0.65 * beat), 0.05);
      frame.active[i] = Math.max(lock, 0.25 * displaced);
      frame.scale[i] = 1 + 0.45 * lock;
    }
    if (geometry.detail === "full") {
      // 乱序期间，部分点与最近邻之间的牵连线显示结构正在被重新排列。
      const stride = Math.max(1, Math.floor(count / TETHERS));
      for (let i = 0; i < count; i += stride) {
        const j = geometry.neighbor[i]!;
        const settle = Math.max(
          settleRamp(geometry.beat[i]!, u),
          settleRamp(geometry.beat[j]!, u),
        );
        pushDotSegment(frame, i, j, 0.55 * scatter * (1 - settle));
      }
    }
  },
};

// ───────── connecting：双螺旋 ─────────

const connecting: OrbActivityDefinition = {
  representative: 1,
  rotation: spin(0.5),
  write(frame, geometry, time) {
    resetFrame(frame, geometry);
    for (let i = 0; i < frame.count; i++) {
      const lon = geometry.lon[i]!;
      const lat = Math.asin(clampUnit(geometry.y[i]!));
      const a = crest(2 * lon + 4 * lat - time * 2.4, 0.05);
      const b = crest(2 * lon - 4 * lat + time * 2.4, 0.05);
      const lit = Math.max(a, b);
      frame.active[i] = lit;
      frame.scale[i] = 1 + 0.4 * lit;
    }
  },
};

// ───────── listening：正面波纹 ─────────

// 波纹的发源方向：世界空间正前方。
const FRONT = [0, 0, 1] as const;
const LISTENING_PERIOD = 2.6;

const listening: OrbActivityDefinition = {
  representative: 1,
  rotation: sway(LISTENING_PERIOD),
  write(frame, geometry, time) {
    resetFrame(frame, geometry);
    const u0 = wrap(time / LISTENING_PERIOD);
    const waves = geometry.detail === "compact" ? 1 : 2;
    for (let i = 0; i < frame.count; i++) {
      // 点与正前方的角距（0–1）。
      const angle =
        Math.acos(
          clampUnit(
            geometry.x[i]! * FRONT[0] +
              geometry.y[i]! * FRONT[1] +
              geometry.z[i]! * FRONT[2],
          ),
        ) / Math.PI;
      let lift = 0;
      for (let w = 0; w < waves; w++) {
        const u = wrap(u0 + w / waves);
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

// ───────── responding：流向 ─────────

const responding: OrbActivityDefinition = {
  representative: 1.2,
  rotation: spin(0.9),
  write(frame, geometry, time, direction) {
    resetFrame(frame, geometry);
    for (let i = 0; i < frame.count; i++) {
      // 亮带沿经度流动；RTL 下流向相反。
      const th = 2 * geometry.lon[i]! - direction * time * 2.6;
      const lit = crest(th - 0.8 * Math.sin(th), 0.04);
      frame.active[i] = lit;
      frame.scale[i] = 1 + 0.4 * lit;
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

// 写入某个 Activity 在本地时间 `time`（秒）处的帧（世界空间 + 整体旋转）。
export function writeActivityFrame(
  frame: OrbFrame,
  geometry: OrbGeometry,
  activity: OrbActivity,
  time: number,
  direction: 1 | -1 = 1,
) {
  const definition = ORB_ACTIVITIES[activity];
  definition.write(frame, geometry, time, direction);
  const rotation = definition.rotation(time);
  for (let i = 0; i < 9; i++) {
    frame.rotation[i] = rotation[i]!;
  }
}

// 某个 Activity 代表帧对应的本地时间（秒）。
export function representativeTime(activity: OrbActivity) {
  return ORB_ACTIVITIES[activity].representative;
}
