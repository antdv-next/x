import { mount } from "@vue/test-utils";
import DOMPurify from "dompurify";
import { describe, expect, it } from "vitest";
import { defineComponent, h, markRaw, type VNode } from "vue";
import { renderToString } from "vue/server-renderer";

import { VueRenderer } from "../core/VueRenderer";
import XMarkdown from "../index.vue";

const FADE_SELECTOR = '[style*="x-markdown-fade-in"]';

/** A custom component that renders its slot children inside `tag`. */
function createWrapper(tag: string) {
  return defineComponent({
    name: `Wrapper${tag}`,
    setup(_, { slots }) {
      return () => h(tag, slots.default?.());
    },
  });
}

function renderHtml(renderer: VueRenderer, html: string) {
  const host = defineComponent({
    name: "RendererHost",
    setup() {
      return () => renderer.render(html);
    },
  });
  return mount(host);
}

describe("VueRenderer animateInsideComponents", () => {
  it("skips text inside custom components by default", () => {
    const renderer = new VueRenderer({
      components: { "custom-wrapper": createWrapper("div") },
      enableAnimation: true,
      animationConfig: { fadeDuration: 100, easing: "ease-in" },
    });

    const wrapper = renderHtml(
      renderer,
      "<custom-wrapper>text inside custom</custom-wrapper>",
    );

    expect(wrapper.text()).toBe("text inside custom");
    expect(wrapper.findAll(FADE_SELECTOR)).toHaveLength(0);
  });

  it("wraps text inside custom components when animateInsideComponents is true", () => {
    const renderer = new VueRenderer({
      components: { "custom-wrapper": createWrapper("div") },
      enableAnimation: true,
      animationConfig: { fadeDuration: 100, easing: "ease-in" },
      animateInsideComponents: true,
    });

    const wrapper = renderHtml(
      renderer,
      "<custom-wrapper>text inside custom</custom-wrapper>",
    );

    const faded = wrapper.findAll(FADE_SELECTOR);
    expect(faded).toHaveLength(1);
    expect(faded[0].text()).toBe("text inside custom");
  });

  it("still animates text outside custom components when the flag is on", () => {
    const renderer = new VueRenderer({
      components: { "custom-wrapper": createWrapper("div") },
      enableAnimation: true,
      animationConfig: { fadeDuration: 100, easing: "ease-in" },
      animateInsideComponents: true,
    });

    const wrapper = renderHtml(
      renderer,
      "<p>outer text</p><custom-wrapper>inner text</custom-wrapper>",
    );

    const faded = wrapper.findAll(FADE_SELECTOR);
    expect(faded).toHaveLength(2);
    expect(faded[0].text()).toBe("outer text");
    expect(faded[1].text()).toBe("inner text");
  });

  it("handles nested custom components", () => {
    const renderer = new VueRenderer({
      components: {
        "outer-comp": createWrapper("div"),
        "inner-comp": createWrapper("span"),
      },
      enableAnimation: true,
      animationConfig: { fadeDuration: 100, easing: "ease-in" },
      animateInsideComponents: true,
    });

    const wrapper = renderHtml(
      renderer,
      "<outer-comp><inner-comp>nested text</inner-comp></outer-comp>",
    );

    const faded = wrapper.findAll(FADE_SELECTOR);
    expect(faded).toHaveLength(1);
    expect(faded[0].text()).toBe("nested text");
  });

  it("keeps text inside a custom code component as a raw string", () => {
    let codeChildren: VNode[] = [];
    const Code = defineComponent({
      name: "CustomCode",
      setup(_, { slots }) {
        return () => {
          codeChildren = slots.default?.() ?? [];
          return h("code", codeChildren);
        };
      },
    });

    const renderer = new VueRenderer({
      components: { code: Code, "info-card": createWrapper("div") },
      enableAnimation: true,
      animationConfig: { fadeDuration: 100, easing: "ease-in" },
      animateInsideComponents: true,
    });

    const wrapper = renderHtml(
      renderer,
      '<pre><code data-block="true" class="language-js">const a = 1;</code></pre><info-card>card</info-card>',
    );

    // The code renderer receives the source as a string, not an element.
    expect(codeChildren).toHaveLength(1);
    expect(typeof codeChildren[0].children).toBe("string");
    expect(codeChildren[0].children).toBe("const a = 1;");

    // Only the card text is animated.
    const faded = wrapper.findAll(FADE_SELECTOR);
    expect(faded).toHaveLength(1);
    expect(faded[0].text()).toBe("card");
  });

  it("does not animate when enableAnimation is false, even with animateInsideComponents", () => {
    const renderer = new VueRenderer({
      components: { "custom-wrapper": createWrapper("div") },
      enableAnimation: false,
      animateInsideComponents: true,
    });

    const wrapper = renderHtml(
      renderer,
      "<custom-wrapper>text inside custom</custom-wrapper>",
    );

    expect(wrapper.findAll(FADE_SELECTOR)).toHaveLength(0);
  });

  it("applies animateInsideComponents changes through setOptions", () => {
    const renderer = new VueRenderer({
      components: { "custom-wrapper": createWrapper("div") },
      enableAnimation: true,
      animationConfig: { fadeDuration: 100, easing: "ease-in" },
    });
    renderer.setOptions({ animateInsideComponents: true });

    const wrapper = renderHtml(
      renderer,
      "<custom-wrapper>text inside custom</custom-wrapper>",
    );

    expect(wrapper.findAll(FADE_SELECTOR)).toHaveLength(1);
  });
});

describe("XMarkdown animateInsideComponents", () => {
  it("keeps custom component text plain by default", () => {
    const wrapper = mount(XMarkdown, {
      props: {
        content: "This is Text.",
        components: { p: createWrapper("p") },
        streaming: { enableAnimation: true },
      },
    });

    expect(wrapper.findAll(FADE_SELECTOR)).toHaveLength(0);
    expect(wrapper.text()).toBe("This is Text.");
  });

  it("fades text inside custom components when animateInsideComponents is on", () => {
    const wrapper = mount(XMarkdown, {
      props: {
        content: "This is Text.",
        components: { p: createWrapper("p") },
        streaming: { enableAnimation: true, animateInsideComponents: true },
      },
    });

    const faded = wrapper.findAll(FADE_SELECTOR);
    expect(faded).toHaveLength(1);
    expect(faded[0].text()).toBe("This is Text.");
  });

  it("keeps code component children a string with animateInsideComponents", () => {
    let codeChildren: VNode[] = [];
    const Code = defineComponent({
      name: "CustomCode",
      setup(_, { slots }) {
        return () => {
          codeChildren = slots.default?.() ?? [];
          return h("code", codeChildren);
        };
      },
    });

    mount(XMarkdown, {
      props: {
        content: "```js\nconst a = 1;\n```",
        components: { code: markRaw(Code) },
        streaming: { enableAnimation: true, animateInsideComponents: true },
      },
    });

    expect(codeChildren).toHaveLength(1);
    expect(typeof codeChildren[0].children).toBe("string");
    expect(codeChildren[0].children).toBe("const a = 1;");
  });
});

describe("VueRenderer SSR / no DOM safety", () => {
  it("sanitizes and renders content when DOMPurify.sanitize is unavailable", async () => {
    const receivedProps: Array<Record<string, unknown>> = [];
    const CustomTag = defineComponent({
      name: "CustomTag",
      inheritAttrs: false,
      props: {
        streamStatus: String,
      },
      setup(props, { attrs, slots }) {
        return () => {
          receivedProps.push({ ...attrs, streamStatus: props.streamStatus });
          return h(
            "section",
            { ...attrs, "data-status": props.streamStatus },
            slots.default?.(),
          );
        };
      },
    });
    const renderer = new VueRenderer({
      components: { "custom-tag": CustomTag },
      enableAnimation: false,
    });
    const purify = DOMPurify as unknown as { sanitize?: unknown };
    const originalSanitize = purify.sanitize;
    purify.sanitize = undefined;
    try {
      const html = await renderToString(
        renderer.render(
          '<custom-tag data-id="1">content</custom-tag><iframe src="https://example.com"></iframe>',
        ),
      );
      expect(receivedProps).toContainEqual(
        expect.objectContaining({
          "data-id": "1",
          streamStatus: "done",
        }),
      );
      expect(html).toContain('data-id="1"');
      expect(html).toContain('data-status="done"');
      expect(html).toContain("content");
      expect(html).not.toContain("<iframe");

      const simple = await renderToString(renderer.render("<p>hello</p>"));
      expect(simple).toContain("<p>hello</p>");
    } finally {
      purify.sanitize = originalSanitize;
    }
  });
});
