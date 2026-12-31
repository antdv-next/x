import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";

import type { BubbleAnimationOption, BubbleProps } from "../interface";

interface OutputData {
  text: string;
  id: string;
  done: boolean;
}

function getLcp(left: string, right: string) {
  const max = Math.min(left.length, right.length);
  let index = 0;
  while (index < max && left[index] === right[index]) index += 1;
  return left.slice(0, index);
}

function toUid() {
  return Math.random().toString(36).slice(2);
}

function getStep(step: number | [number, number]) {
  if (typeof step === "number") return step;
  const [min, max] = step;
  if (max <= min) return min;
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function normalizeTypingOption(
  typing: boolean | BubbleAnimationOption | undefined,
) {
  if (!typing) return null;

  const base: Required<BubbleAnimationOption> = {
    effect: "fade-in",
    interval: 100,
    step: 6,
    keepPrefix: true,
  };

  if (typing === true) return base;

  const next: Required<BubbleAnimationOption> = {
    effect: typing.effect ?? base.effect,
    interval: typing.interval ?? base.interval,
    step: typing.step ?? base.step,
    keepPrefix: typing.keepPrefix ?? base.keepPrefix,
  };

  if (next.interval <= 0)
    throw new Error("[Bubble] `typing.interval` should be a positive number.");

  if (typeof next.step === "number") {
    if (next.step <= 0)
      throw new Error("[Bubble] `typing.step` should be a positive number.");
  } else {
    const [min, max] = next.step;
    if (min <= 0 || max <= 0 || min > max)
      throw new Error(
        "[Bubble] `typing.step` should be a valid positive range.",
      );
  }

  return next;
}

export function useTyping(params: {
  content: () => string;
  streaming: () => boolean;
  typing: () => boolean | BubbleAnimationOption | undefined;
  onTyping?: BubbleProps["onTyping"];
  onTypingComplete?: BubbleProps["onTypingComplete"];
}) {
  const renderedData = shallowRef<OutputData[]>([]);
  const animating = ref(false);

  const animationCfg = computed(() => normalizeTypingOption(params.typing()));

  let timer: ReturnType<typeof setTimeout> | null = null;
  let waitingForStream = false;
  let taskId = 0;
  let renderedText = "";
  let donePrefix = "";

  const stop = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    waitingForStream = false;
  };

  const reset = (content: string) => {
    stop();
    taskId += 1;
    renderedText = content;
    donePrefix = content;
    animating.value = false;
    renderedData.value = content
      ? [{ id: toUid(), text: content, done: true }]
      : [];
  };

  const finish = (content: string) => {
    stop();
    taskId += 1;
    renderedText = content;
    donePrefix = content;
    renderedData.value = content
      ? [{ id: toUid(), text: content, done: true }]
      : [];
    animating.value = false;
    if (!params.streaming()) params.onTypingComplete?.(content);
  };

  const runTyping = (reason: "content" | "streaming") => {
    const content = params.content();
    const cfg = animationCfg.value;
    if (!cfg || !content) {
      reset(content || "");
      return;
    }

    if (reason === "content") {
      const prefix = cfg.keepPrefix ? getLcp(content, renderedText) : "";
      renderedText = prefix;
      donePrefix = prefix;
      renderedData.value = prefix
        ? [{ id: toUid(), text: prefix, done: true }]
        : [];
    }

    if (renderedText === content) {
      if (!params.streaming()) {
        finish(content);
      }
      return;
    }

    stop();
    animating.value = true;
    const currentTask = ++taskId;

    // Keep at most this many active fade-in chunks; older chunks have already
    // finished fading in and can be coalesced into the single `done: true`
    // prefix so long streaming responses stay O(1) in DOM nodes and array copies.
    const MAX_LIVE_CHUNKS = 32;

    const stepOnce = () => {
      if (currentTask !== taskId) return;

      const nextCfg = animationCfg.value;
      const nextContent = params.content();
      if (!nextCfg || !nextContent) {
        reset(nextContent || "");
        return;
      }

      const chunk = nextContent.slice(
        renderedText.length,
        renderedText.length + getStep(nextCfg.step),
      );

      if (!chunk) {
        if (params.streaming()) {
          // Sleep until `params.content()` or `params.streaming()` changes
          // instead of polling `setTimeout` while waiting for network chunks.
          timer = null;
          waitingForStream = true;
          return;
        }
        finish(nextContent);
        return;
      }

      waitingForStream = false;
      renderedText += chunk;
      const currentEntry: OutputData = {
        id: toUid(),
        text: chunk,
        done: false,
      };
      const prev = renderedData.value;
      if (prev.length >= MAX_LIVE_CHUNKS) {
        // Coalesce the oldest live entries into a single static `done: true`
        // entry while keeping the newest entries' IDs stable for active fades.
        const keepCount = MAX_LIVE_CHUNKS >> 1;
        const cutIndex = prev.length - keepCount;
        let merged = "";
        for (let i = 0; i < cutIndex; i += 1) {
          merged += prev[i]?.text ?? "";
        }
        donePrefix = merged;
        const doneEntry: OutputData = prev[0]?.done
          ? { id: prev[0].id, text: donePrefix, done: true }
          : { id: toUid(), text: donePrefix, done: true };
        renderedData.value = [doneEntry, ...prev.slice(cutIndex), currentEntry];
      } else {
        renderedData.value = [...prev, currentEntry];
      }
      params.onTyping?.(renderedText, nextContent);

      timer = setTimeout(stepOnce, nextCfg.interval);
    };

    stepOnce();
  };

  watch(
    () => params.content(),
    content => {
      const cfg = animationCfg.value;
      if (!cfg || !content) {
        reset(content || "");
        return;
      }
      if (content === renderedText) return;
      if (animating.value && content.startsWith(renderedText)) {
        if (waitingForStream) {
          runTyping("streaming");
        }
        return;
      }
      runTyping("content");
    },
    { immediate: true },
  );

  watch(
    () => params.streaming(),
    streaming => {
      if (!streaming) runTyping("streaming");
    },
  );

  onBeforeUnmount(stop);

  return {
    renderedData,
    animating,
    animationCfg,
  };
}
