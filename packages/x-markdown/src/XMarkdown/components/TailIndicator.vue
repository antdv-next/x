<script setup lang="ts">
// The renderer hands every custom component `streamStatus` / `domNode`; the
// built-in cursor is decoration, so they must not land on the DOM as
// `streamstatus="done" domnode="[object HTMLElement]"` attributes.
defineOptions({ inheritAttrs: false });

interface Props {
  content?: string;
}

withDefaults(defineProps<Props>(), {
  content: "▋",
});
</script>

<template>
  <span class="xmd-tail">
    {{ content }}
  </span>
</template>
