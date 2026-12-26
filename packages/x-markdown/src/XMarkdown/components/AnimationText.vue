<script setup lang="ts">
import { computed, ref, watch } from "vue";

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

/**
 * Append `newText` sentence-wise: text that continues the current (unfinished)
 * sentence is merged into its chunk so it does not fade in separately, and a
 * new chunk starts after a delimiter or at the limit. Text already shown is
 * never moved to another chunk, so nothing that has faded in fades in again.
 */
const appendBySentence = (
  chunks: string[],
  newText: string,
  delimiters: string[],
  maxChars: number,
): string[] => {
  const next = chunks.slice();
  const last = next[next.length - 1];
  let sentence = "";
  let length = 0;

  // Only the last span can still grow. Keep its index so it won't fade in again.
  if (last) {
    const chars = Array.from(last);
    if (
      chars.length < maxChars &&
      !delimiters.includes(chars[chars.length - 1])
    ) {
      sentence = last;
      length = chars.length;
      next.pop();
    }
  }

  // Count code points so a boundary never splits a surrogate pair.
  for (const char of newText) {
    sentence += char;
    length += 1;
    if (delimiters.includes(char) || (maxChars > 0 && length >= maxChars)) {
      next.push(sentence);
      sentence = "";
      length = 0;
    }
  }
  if (sentence) next.push(sentence);
  return next;
};

const chunks = ref<string[]>([]);
const previousText = ref("");

function updateChunks(nextText: string) {
  if (nextText === previousText.value) return;

  const isAppend = Boolean(
    previousText.value && nextText.startsWith(previousText.value),
  );
  const previous = isAppend ? chunks.value : [];
  const delta = isAppend ? nextText.slice(previousText.value.length) : nextText;
  chunks.value =
    props.splitBy === "sentence" && delta
      ? appendBySentence(
          previous,
          delta,
          props.delimiters,
          props.maxSentenceChars,
        )
      : [...previous, delta];
  previousText.value = nextText;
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
