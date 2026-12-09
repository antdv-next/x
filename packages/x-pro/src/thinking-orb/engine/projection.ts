import type { OrbFrame } from "./types";

// 3D 管线：旋转、正交投影与深度线索。
//
// 相机固定仰角 `PITCH`（从略高于赤道的位置俯视），偏航角由 Activity 写入帧。投影是正交的：
// 屏幕上的位置只做旋转、不做透视缩放，所以球面距离在旋转后保持不变；「近大远小」与
// 「远处变淡」由 `depthRadius` / `depthAlpha` 单独作用在点上。
//
// 不做逐点深度排序：绘制层只按视深正负把点分成前后两桶（见 `paint.ts`）。

// 相机仰角：约 18°。
export const PITCH = (18 * Math.PI) / 180;
// 偏航角往复的幅度：±30°。
export const MAX_YAW = Math.PI / 6;

const cosPitch = Math.cos(PITCH);
const sinPitch = Math.sin(PITCH);

export interface OrbCamera {
  cosYaw: number;
  sinYaw: number;
}

export function setCamera(camera: OrbCamera, yaw: number) {
  camera.cosYaw = Math.cos(yaw);
  camera.sinYaw = Math.sin(yaw);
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
  // 偏航：绕 y 轴。
  const x1 = x * camera.cosYaw + z * camera.sinYaw;
  const z1 = z * camera.cosYaw - x * camera.sinYaw;
  // 仰角：绕 x 轴，把北极转向观察者。
  const y2 = y * cosPitch - z1 * sinPitch;
  const z2 = y * sinPitch + z1 * cosPitch;
  out[offset] = x1;
  out[offset + 1] = -y2;
  out[offset + 2] = z2;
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

const frameCamera: OrbCamera = { cosYaw: 1, sinYaw: 0 };
const scratch = new Float32Array(3);

// 投影帧里的所有点：O(n)，不分配数组。
export function projectFrame(frame: OrbFrame) {
  setCamera(frameCamera, frame.yaw);
  for (let i = 0; i < frame.count; i++) {
    rotateToView(frameCamera, frame.x[i]!, frame.y[i]!, frame.z[i]!, scratch);
    frame.screenX[i] = scratch[0]!;
    frame.screenY[i] = scratch[1]!;
    frame.depth[i] = scratch[2]!;
  }
  return frameCamera;
}
