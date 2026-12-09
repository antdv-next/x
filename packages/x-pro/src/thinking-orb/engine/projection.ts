import type { OrbFrame } from "./types";

// 3D 管线：旋转、正交投影与深度线索。
//
// 相机固定仰角 `PITCH`（从略高于赤道的位置俯视），Activity 再叠加自己的整体旋转
// （匀速自转、往复偏航或绕进动轴翻滚）。投影是正交的：屏幕上的位置只做旋转、不做透视缩放，
// 所以球面距离在旋转后保持不变；「近大远小」与「远处变淡」由 `depthRadius` / `depthAlpha`
// 单独作用在点上。
//
// 不做逐点深度排序：绘制层只按视深正负把点分成前后两桶（见 `paint.ts`）。

// 相机仰角：约 18°。
export const PITCH = (18 * Math.PI) / 180;
// 往复偏航的幅度：±30°。
export const MAX_YAW = Math.PI / 6;

export interface OrbCamera {
  /** 世界→视图的 3×3 旋转（行主序，y 向上）。 */
  m: Float32Array;
}

export function createCamera(): OrbCamera {
  return { m: new Float32Array(9) };
}

export function setCamera(camera: OrbCamera, rotation: ArrayLike<number>) {
  const m = camera.m;
  for (let i = 0; i < 9; i++) {
    m[i] = rotation[i]!;
  }
  return camera;
}

// 把世界坐标旋转到视图空间，写入 `out[offset..offset+2]`（x 向右、y 向下、z 朝向观察者）。
// 只有旋转，没有缩放，所以它保距。
export function rotateToView(
  camera: OrbCamera,
  x: number,
  y: number,
  z: number,
  out: Float32Array | number[],
  offset = 0,
) {
  const m = camera.m;
  out[offset] = m[0]! * x + m[1]! * y + m[2]! * z;
  out[offset + 1] = -(m[3]! * x + m[4]! * y + m[5]! * z);
  out[offset + 2] = m[6]! * x + m[7]! * y + m[8]! * z;
}

// 归一化视深：0 = 球的正后方，1 = 正前方。离开球面的点按球面处理。
export function depthLevel(z: number) {
  return ((z > 1 ? 1 : z < -1 ? -1 : z) + 1) / 2;
}

// 深度缩放：投影半径倍率 `0.5 + 1.4d`，正前方 1.9，正后方 0.5。
export function depthRadius(z: number) {
  return 0.5 + 1.4 * depthLevel(z);
}

// 深度明度：`max(0, (d - 0.3) / 0.7)`，后方 30% 深度处已完全透明，后半球不会糊成灰边。
export function depthAlpha(z: number) {
  return Math.max(0, (depthLevel(z) - 0.3) / 0.7);
}

const frameCamera = createCamera();
const scratch = new Float32Array(3);

// 投影帧里的所有点：O(n)，不分配数组。
export function projectFrame(frame: OrbFrame) {
  setCamera(frameCamera, frame.rotation);
  for (let i = 0; i < frame.count; i++) {
    rotateToView(frameCamera, frame.x[i]!, frame.y[i]!, frame.z[i]!, scratch);
    frame.screenX[i] = scratch[0]!;
    frame.screenY[i] = scratch[1]!;
    frame.depth[i] = scratch[2]!;
  }
  return frameCamera;
}

// ───────── 旋转矩阵（行主序 3×3） ─────────

export function rotationX(angle: number) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}

export function rotationY(angle: number) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}

// 绕单位轴 `axis` 旋转 `angle`（罗德里格斯公式）。
export function rotationAxis(
  axis: readonly [number, number, number],
  angle: number,
) {
  const [x, y, z] = axis;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = 1 - c;
  return [
    c + x * x * k,
    -s * z + x * y * k,
    s * y + x * z * k,
    s * z + y * x * k,
    c + y * y * k,
    -s * x + y * z * k,
    -s * y + z * x * k,
    s * x + z * y * k,
    c + z * z * k,
  ];
}

export function multiplyRotation(a: number[], b: number[]) {
  const out = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] =
        a[r * 3]! * b[c]! +
        a[r * 3 + 1]! * b[3 + c]! +
        a[r * 3 + 2]! * b[6 + c]!;
    }
  }
  return out;
}

// 相机默认朝向：先绕 y 轴偏航 `yaw`，再叠加固定仰角。
export function cameraRotation(yaw: number) {
  return multiplyRotation(rotationX(PITCH), rotationY(yaw));
}

const quatFrom = new Float32Array(4);
const quatTo = new Float32Array(4);

function toQuaternion(m: ArrayLike<number>, q: Float32Array) {
  const m00 = m[0]!;
  const m01 = m[1]!;
  const m02 = m[2]!;
  const m10 = m[3]!;
  const m11 = m[4]!;
  const m12 = m[5]!;
  const m20 = m[6]!;
  const m21 = m[7]!;
  const m22 = m[8]!;
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    q[0] = (m21 - m12) / s;
    q[1] = (m02 - m20) / s;
    q[2] = (m10 - m01) / s;
    q[3] = 0.25 * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q[0] = 0.25 * s;
    q[1] = (m01 + m10) / s;
    q[2] = (m02 + m20) / s;
    q[3] = (m21 - m12) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q[0] = (m01 + m10) / s;
    q[1] = 0.25 * s;
    q[2] = (m12 + m21) / s;
    q[3] = (m02 - m20) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q[0] = (m02 + m20) / s;
    q[1] = (m12 + m21) / s;
    q[2] = 0.25 * s;
    q[3] = (m10 - m01) / s;
  }
}

// 两个旋转之间按权重 `k` 插值：四元数 nlerp，取最短路径。插值结果仍是纯旋转，
// 所以状态切换过程中球体不会被拉扁。
export function blendRotation(
  out: Float32Array,
  from: ArrayLike<number>,
  to: ArrayLike<number>,
  k: number,
) {
  toQuaternion(from, quatFrom);
  toQuaternion(to, quatTo);
  const dot =
    quatFrom[0]! * quatTo[0]! +
    quatFrom[1]! * quatTo[1]! +
    quatFrom[2]! * quatTo[2]! +
    quatFrom[3]! * quatTo[3]!;
  const sign = dot < 0 ? -1 : 1;
  const j = 1 - k;
  let x = quatFrom[0]! * j + quatTo[0]! * sign * k;
  let y = quatFrom[1]! * j + quatTo[1]! * sign * k;
  let z = quatFrom[2]! * j + quatTo[2]! * sign * k;
  let w = quatFrom[3]! * j + quatTo[3]! * sign * k;
  const length = Math.hypot(x, y, z, w) || 1;
  x /= length;
  y /= length;
  z /= length;
  w /= length;
  out[0] = 1 - 2 * (y * y + z * z);
  out[1] = 2 * (x * y - z * w);
  out[2] = 2 * (x * z + y * w);
  out[3] = 2 * (x * y + z * w);
  out[4] = 1 - 2 * (x * x + z * z);
  out[5] = 2 * (y * z - x * w);
  out[6] = 2 * (x * z - y * w);
  out[7] = 2 * (y * z + x * w);
  out[8] = 1 - 2 * (x * x + y * y);
  return out;
}
