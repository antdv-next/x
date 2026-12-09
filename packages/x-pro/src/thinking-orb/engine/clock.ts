/**
 * 所有 ThinkingOrb 实例共享的调度器。
 *
 * 页面上无论有多少个实例，都只跑一个 `requestAnimationFrame` 循环，并把同一个 `dt`
 * 分发给每个订阅者：同时挂载、同速运行的实例保持同相位，也不会各自起一条时间线。
 * 没有订阅者时循环自动停止。
 */

export type ClockListener = (dt: number) => void;

/**
 * 单帧时间步长的上限（秒）。
 *
 * 动画按真实时间推进；遇到卡顿时只推进这么多，而不是一次补齐被卡掉的时间，
 * 避免低性能设备上动画「跳帧加速」。
 */
export const MAX_FRAME_STEP = 1 / 15;

const listeners = new Set<ClockListener>();
let frameId: number | null = null;
let lastTime: number | null = null;

function loop(now: number) {
  const dt =
    lastTime === null
      ? 0
      : Math.min(MAX_FRAME_STEP, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  // 拷贝一份，回调里取消订阅不会影响本轮遍历。
  for (const listener of Array.from(listeners)) {
    listener(dt);
  }
  frameId = listeners.size > 0 ? requestAnimationFrame(loop) : null;
  if (frameId === null) {
    lastTime = null;
  }
}

export function subscribeClock(listener: ClockListener): () => void {
  listeners.add(listener);
  if (frameId === null && typeof requestAnimationFrame === "function") {
    frameId = requestAnimationFrame(loop);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && frameId !== null) {
      cancelAnimationFrame(frameId);
      frameId = null;
      lastTime = null;
    }
  };
}

/** 当前订阅数，仅供测试断言清理是否完整。 */
export function getClockListenerCount() {
  return listeners.size;
}
