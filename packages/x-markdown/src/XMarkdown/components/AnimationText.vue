<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";

interface Props {
  text: string;
  fadeDuration?: number;
  easing?: string;
  splitBy?: "chunk" | "sentence";
  delimiters?: string[];
  maxSentenceChars?: number;
}

const props = withDefaults(defineProps<Props>(), {
  fadeDuration: 200,
  easing: "ease-in-out",
  splitBy: "chunk",
  delimiters: () => ["。", "！", "？", ".", "!", "?", "\n"],
  maxSentenceChars: 120,
});

const chunks = shallowRef<string[]>([]);
let previousText = "";
let lastChunkCodePoints = 0;
let lastChunkEndedWithDelimiter = false;

const delimiterSet = computed(() => new Set(props.delimiters));

/**
 * Append `newText` sentence-wise: text that continues the current (unfinished)
 * sentence is merged into its chunk so it does not fade in separately, and a
 * new chunk starts after a delimiter or at the limit. Text already shown is
 * never moved to another chunk, so nothing that has faded in fades in again.
 */
const appendBySentence = (
  currentChunks: string[],
  newText: string,
  delimiters: Set<string>,
  maxChars: number,
  resetState: boolean,
): string[] => {
  const next = currentChunks.slice();
  let sentence = "";
  let length = 0;
  let endedWithDelimiter = false;

  // Only the last span can still grow. Keep its index so it won't fade in again.
  if (!resetState && next.length > 0) {
    if (
      (maxChars <= 0 || lastChunkCodePoints < maxChars) &&
      !lastChunkEndedWithDelimiter
    ) {
      sentence = next.pop()!;
      length = lastChunkCodePoints;
    }
  }

  // Count code points so a boundary never splits a surrogate pair.
  for (const char of newText) {
    sentence += char;
    length += 1;
    const isDelimiter = delimiters.has(char);
    if (isDelimiter || (maxChars > 0 && length >= maxChars)) {
      next.push(sentence);
      lastChunkCodePoints = length;
      lastChunkEndedWithDelimiter = isDelimiter;
      sentence = "";
      length = 0;
      endedWithDelimiter = isDelimiter;
    } else {
      endedWithDelimiter = false;
    }
  }
  if (sentence) {
    next.push(sentence);
    lastChunkCodePoints = length;
    lastChunkEndedWithDelimiter = endedWithDelimiter;
  }
  return next;
};

function updateChunks(nextText: string) {
  if (nextText === previousText) return;

  const isAppend = Boolean(previousText && nextText.startsWith(previousText));
  const previous = isAppend ? chunks.value : [];
  const delta = isAppend ? nextText.slice(previousText.length) : nextText;
  if (props.splitBy === "sentence" && delta) {
    chunks.value = appendBySentence(
      previous,
      delta,
      delimiterSet.value,
      props.maxSentenceChars,
      !isAppend,
    );
  } else {
    chunks.value = [...previous, delta];
    if (!isAppend) {
      lastChunkCodePoints = 0;
      lastChunkEndedWithDelimiter = false;
    }
  }
  previousText = nextText;
}

watch(() => props.text, updateChunks, { immediate: true });

const animationStyle = computed(() => ({
  animation: `x-markdown-fade-in ${props.fadeDuration}ms ${props.easing} forwards`,
  color: "inherit",
}));
</script>

<template>
  <span
    v-for="(chunk, index) in chunks"
    :key="`animation-text-${index}`"
    :style="animationStyle"
  >
    {{ chunk }}
  </span>
</template>
