import { mount, type VueWrapper } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, effectScope, h, nextTick, onMounted, ref } from "vue";

import { useStreaming } from "../composables/useStreaming";
import { VueRenderer } from "../core/VueRenderer";
import XMarkdown from "../index.vue";
import { resolveStreaming } from "../utils/streaming";

/**
 * The `.x-markdown` root itself. The component renders a fragment (the root
 * plus the optional debug panel), so a wrapper's `element` is the parent.
 */
const rootOf = (wrapper: VueWrapper) =>
  wrapper.find(".x-markdown").element as HTMLElement;

describe("streaming boolean preset", () => {
  it("streaming={true} streams with completion and sections, without a tail cursor", async () => {
    const wrapper = mount(XMarkdown, {
      props: { content: "a **b", streaming: true },
    });
    await nextTick();
    // incompleteMarkdown: 'complete' → the open emphasis renders as bold…
    expect(wrapper.find("strong")?.text()).toContain("b");
    // …and the tail cursor stays a per-app choice (object form, `tail: true`).
    expect(wrapper.find(".xmd-tail").exists()).toBe(false);
    const withTail = mount(XMarkdown, {
      props: {
        content: "a **b",
        streaming: { hasNextChunk: true, tail: true },
      },
    });
    await nextTick();
    expect(withTail.find(".xmd-tail")?.text()).toBe("▋");
  });

  it("keeps the renderer's component props off the tail element", async () => {
    // Every custom component, `xmd-tail` included, is handed `streamStatus` /
    // `domNode`; the built-in cursor is decoration, so they must not reach the
    // DOM as `streamstatus="done" domnode="[object HTMLElement]"`.
    const wrapper = mount(XMarkdown, {
      props: {
        content: "a **b",
        streaming: { hasNextChunk: true, tail: true },
      },
    });
    await nextTick();
    const tail = wrapper.find(".xmd-tail");
    expect(tail.exists()).toBe(true);
    expect(Object.keys(tail.attributes()).sort()).toEqual(["class"]);
    expect(tail.text()).toBe("▋");
  });

  it("streaming={false} renders the final content at once, like no streaming at all", async () => {
    const wrapper = mount(XMarkdown, {
      props: { content: "a **b", streaming: false },
    });
    const plain = mount(XMarkdown, { props: { content: "a **b" } });
    await nextTick();
    expect(rootOf(wrapper).innerHTML).toBe(rootOf(plain).innerHTML);
    expect(rootOf(wrapper).innerHTML).toContain("a **b");
    expect(wrapper.find(".xmd-tail").exists()).toBe(false);
  });

  it("keeps mounted custom components across the true → false transition", async () => {
    const section = (i: number) =>
      `## Section ${i}\n\n${"Lorem ipsum dolor sit amet. ".repeat(8)}\n\n\`\`\`js\nconst s${i} = ${i};\n\`\`\`\n\n`;
    const doc = section(0) + section(1) + section(2);
    let mounts = 0;
    const code = defineComponent({
      name: "CodeMountProbe",
      inheritAttrs: false,
      setup(_, { slots }) {
        onMounted(() => {
          mounts += 1;
        });
        return () => h("code", {}, slots.default?.());
      },
    });
    const components = { code };
    const wrapper = mount(XMarkdown, {
      props: { content: doc, streaming: true, components },
    });
    await nextTick();
    expect(mounts).toBe(3);
    await wrapper.setProps({ streaming: false });
    await nextTick();
    expect(mounts).toBe(3);
    const plain = mount(XMarkdown, {
      props: { content: doc, components },
    });
    await nextTick();
    expect(rootOf(wrapper).textContent).toBe(rootOf(plain).textContent);
  });

  it("is accepted by the public useStreaming composable as well", async () => {
    const scope = effectScope();
    await scope.run(async () => {
      const on = useStreaming(ref("see **bold"), ref<boolean>(true));
      await nextTick();
      expect(on.processedContent.value).toBe("see **bold**");

      const off = useStreaming(ref("see **bold"), ref<boolean>(false));
      await nextTick();
      expect(off.processedContent.value).toBe("see **bold");
    });
    scope.stop();
  });

  it("leaves the object form untouched", async () => {
    const wrapper = mount(XMarkdown, {
      props: { content: "a **b", streaming: { hasNextChunk: true } },
    });
    await nextTick();
    // Placeholder mode by default: the open emphasis is held back.
    expect(rootOf(wrapper).innerHTML).not.toContain("<strong>");
    expect(wrapper.find(".xmd-tail").exists()).toBe(false);
  });

  it("keeps attrs, class and style on the root, with the panel next to it", async () => {
    // The root is one node of a fragment (the debug panel is its sibling, as
    // upstream renders it), so the attrs must be bound to it explicitly.
    const wrapper = mount(XMarkdown, {
      props: { content: "Hello", debug: true, className: "from-prop" },
      attrs: {
        class: "from-attr",
        style: "color: red",
        id: "probe-root",
        "data-probe": "1",
      },
    });
    await nextTick();
    const root = wrapper.find(".x-markdown").element as HTMLElement;
    expect(root.id).toBe("probe-root");
    expect(root.dataset.probe).toBe("1");
    expect(root.style.color).toBe("red");
    expect(root.classList.contains("x-markdown")).toBe(true);
    expect(root.classList.contains("from-prop")).toBe(true);
    expect(root.classList.contains("from-attr")).toBe(true);

    const panel = wrapper.find(".xmd-debug-panel").element as HTMLElement;
    expect(root.contains(panel)).toBe(false);
    expect(root.nextElementSibling).toBe(panel);
    expect(root.textContent).toBe("Hello");
  });
});

describe("resolveStreaming", () => {
  it("expands booleans to the frozen preset with a stable identity", () => {
    const on1 = resolveStreaming(true);
    const on2 = resolveStreaming(true);
    expect(on1).toBe(on2);
    expect(on1).toEqual({
      hasNextChunk: true,
      incremental: true,
      incompleteMarkdown: "complete",
      typewriter: true,
      // Sentence fade-in units, so the per-frame typewriter reveal does not
      // accumulate one fade-in node per frame.
      animationConfig: { splitBy: "sentence" },
    });
    expect(Object.isFrozen(on1)).toBe(true);
    expect(Object.isFrozen(on1?.animationConfig)).toBe(true);

    const off1 = resolveStreaming(false);
    const off2 = resolveStreaming(false);
    expect(off1).toBe(off2);
    expect(off1).toEqual({
      hasNextChunk: false,
      incremental: true,
      incompleteMarkdown: "complete",
      typewriter: true,
      animationConfig: { splitBy: "sentence" },
    });
    expect(Object.isFrozen(off1)).toBe(true);
    // The preset deliberately has no tail cursor.
    expect(on1).not.toHaveProperty("tail");
    expect(off1).not.toHaveProperty("tail");
  });

  it("passes objects and undefined through untouched", () => {
    const opts = { hasNextChunk: true, tail: true };
    expect(resolveStreaming(opts)).toBe(opts);
    expect(resolveStreaming({ hasNextChunk: true })).toEqual({
      hasNextChunk: true,
    });
    expect(resolveStreaming(undefined)).toBeUndefined();
  });
});

describe("VueRenderer.setOptions", () => {
  it("replaces animationConfig instead of merging, so a dropped config resets to defaults", () => {
    interface RendererInternals {
      options: { animationConfig: Record<string, unknown> };
    }
    const internals = (r: VueRenderer) => r as unknown as RendererInternals;
    const renderer = new VueRenderer({
      animationConfig: { splitBy: "sentence", delimiters: ["。"] },
    });
    // A later options bag without those fields must not inherit them…
    renderer.setOptions({ animationConfig: { fadeDuration: 500 } });
    expect(internals(renderer).options.animationConfig.splitBy).toBeUndefined();
    expect(internals(renderer).options.animationConfig.fadeDuration).toBe(500);
    // …and a bag that drops the config entirely (the streaming preset being
    // switched off) resets it, instead of leaking splitBy: 'sentence' into
    // every later render.
    renderer.setOptions({ animationConfig: undefined });
    expect(internals(renderer).options.animationConfig.splitBy).toBeUndefined();
    expect(internals(renderer).options.animationConfig.easing).toBe(
      "ease-in-out",
    );
    // Callers that never mention the key keep the current config.
    renderer.setOptions({ enableAnimation: false });
    expect(internals(renderer).options.animationConfig.easing).toBe(
      "ease-in-out",
    );
  });
});
