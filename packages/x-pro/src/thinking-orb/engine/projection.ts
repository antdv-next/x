import type { OrbFrame } from "./types";

// 3D 管线：旋转、正交投影、深度线索与画家算法排序。
//
// 相机固定仰角 `PITCH`（从略高于赤道的位置俯视，赤道投影为椭圆），偏航角由 Activity
// 写入帧。投影是正交的：屏幕上的位置只做旋转、不做透视缩放，所以球面距离在旋转后保持
// 不变；「近大远小」与「远处变淡」由 `depthScale` / `depthAlpha` 单独作用在节点和线条上。

// 相机仰角：约 18°。
export const PITCH = (18 * Math.PI) / 180;
// 偏航角往复的幅度：±30°。
export const MAX_YAW = Math.PI / 6;

// 深度缩放：z = +1 时 1.25，z = -1 时 0.75，前后比 5 / 3 ≈ 1.67。
const DEPTH_SCALE = 0.25;
// 后半球不透明度的下限。
const BACK_ALPHA = 0.28;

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

function clampDepth(z: number) {
  return z > 1 ? 1 : z < -1 ? -1 : z;
}

// 节点投影半径随视深的缩放。
export function depthScale(z: number) {
  return 1 + DEPTH_SCALE * clampDepth(z);
}

// 节点与线条随视深的不透明度：前半球为 1，后半球向背景衰减。
export function depthAlpha(z: number) {
  return BACK_ALPHA + (1 - BACK_ALPHA) * (clampDepth(z) + 1) * 0.5;
}

const frameCamera: OrbCamera = { cosYaw: 1, sinYaw: 0 };
const scratch = new Float32Array(3);

// 投影帧里的所有节点，并把 `order` 排成从后到前的绘制顺序。
//
// 节点数量固定（≤ 12），排序在定长缓冲区上做插入排序：不分配数组，且几乎有序的
// 相邻帧上接近线性时间。
export function projectFrame(frame: OrbFrame) {
  setCamera(frameCamera, frame.yaw);
  const count = frame.nodeCount;
  const { order, depth } = frame;
  for (let i = 0; i < count; i++) {
    rotateToView(
      frameCamera,
      frame.nodeX[i]!,
      frame.nodeY[i]!,
      frame.nodeZ[i]!,
      scratch,
    );
    frame.screenX[i] = scratch[0]!;
    frame.screenY[i] = scratch[1]!;
    depth[i] = scratch[2]!;
    order[i] = i;
  }
  for (let i = 1; i < count; i++) {
    const current = order[i]!;
    const value = depth[current]!;
    let j = i - 1;
    while (j >= 0 && depth[order[j]!]! > value) {
      order[j + 1] = order[j]!;
      j--;
    }
    order[j + 1] = current;
  }
  return frameCamera;
}
