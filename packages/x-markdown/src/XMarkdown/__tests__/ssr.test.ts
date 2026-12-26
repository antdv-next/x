// @vitest-environment node
import DOMPurify from "dompurify";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";

import type { XMarkdownProps } from "../interface";

import Latex from "../../plugins/Latex";
import { Parser } from "../core/Parser";
import { sanitizeHtmlToDomForSSR } from "../core/ssrSanitize";
import { sanitizeHtmlToDomForSSR as sanitizeBrowserStub } from "../core/ssrSanitize.browser";
import XMarkdown from "../index.vue";

const renderSSR = (props: XMarkdownProps) =>
  renderToString(h(XMarkdown, props));

describe("XMarkdown in pure Node SSR", () => {
  it("runs without window/document and DOMPurify.sanitize is absent", () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");
    expect(typeof DOMPurify.sanitize).toBe("undefined");
  });

  it("renders standard Markdown and GFM syntax on the server", async () => {
    const md = [
      "# Title",
      "",
      "Hello **world**, *italic*, ~~strike~~, **重点：**中文强调与 `inline` 代码。",
      "",
      "- [x] done",
      "- [ ] todo",
      "",
      "| col1 | col2 |",
      "| ---- | ---- |",
      "| a    | b    |",
      "",
      "[Ant Design X](https://x.ant.design)",
    ].join("\n");

    const messages: string[] = [];
    const capture = (...args: unknown[]) => {
      messages.push(args.map(arg => String(arg)).join(" "));
    };
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(capture);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(capture);
    let html = "";
    try {
      html = await renderSSR({
        content: md,
        openLinksInNewTab: true,
        streaming: { enableAnimation: false },
      });
    } finally {
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
    expect(messages).toEqual([]);
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<strong>world</strong>");
    expect(html).toContain("<strong>重点：</strong>");
    expect(html).toContain("<del>strike</del>");
    expect(html).toContain("<table>");
    expect(html).toContain('target="_blank"');
  });

  it("renders custom components, code blocks, Latex, and streaming presets", async () => {
    const CustomCard = defineComponent({
      name: "CustomCard",
      props: {
        streamStatus: String,
        dataId: String,
      },
      setup(props, { slots }) {
        return () =>
          h(
            "section",
            {
              "data-id": props.dataId,
              "data-status": props.streamStatus,
            },
            slots.default?.(),
          );
      },
    });
    const CustomCode = defineComponent({
      name: "CustomCode",
      props: {
        block: Boolean,
        lang: String,
        streamStatus: String,
      },
      setup(props, { slots }) {
        return () =>
          props.block
            ? h(
                "pre",
                {
                  "data-lang": props.lang,
                  "data-status": props.streamStatus,
                },
                slots.default?.(),
              )
            : h("code", slots.default?.());
      },
    });

    const md = [
      "# Section 1",
      "",
      "Formula: $c = \\sqrt{a^2 + b^2}$",
      "",
      '<custom-card data-id="42">card body</custom-card>',
      "",
      "# Section 2",
      "",
      "```ts",
      "const x: number = 1;",
      "```",
    ].join("\n");

    const html = await renderSSR({
      content: md,
      paragraphTag: "div",
      config: { extensions: Latex() },
      components: {
        "custom-card": CustomCard,
        code: CustomCode,
      },
      streaming: {
        hasNextChunk: true,
        incremental: true,
        typewriter: true,
        enableAnimation: true,
        animationConfig: { engine: "highlight" },
        tail: true,
      },
      debug: true,
    });

    expect(html).toContain("katex");
    expect(html).toContain("<svg");
    expect(html).toContain("viewBox=");
    expect(html).toContain('data-id="42"');
    expect(html).toContain('data-lang="ts"');
    expect(html).toContain("const x: number = 1;");
  });

  it("filters disallowed elements, event attributes, and URI schemes, and tolerates deep nesting", async () => {
    const input = [
      "<style>.pre-body-dropped { opacity: 0; }</style>",
      "Safe text",
      '<iframe src="https://example.com/frame"></iframe>',
      '<img src="https://example.com/a.png" onload="noop" />',
      '<img src="data:image/png;base64,AAAA" />',
      '<img src="data:image/avif;base64,BBBB" />',
      '<a href="data:text/plain,blocked">data-link</a>',
      '<video poster="data:image/png;base64,AAAA" src="data:video/mp4;base64,CCCC"></video>',
      '<a href="customscheme:blocked">link1</a>',
      '<a href="https://x.ant.design">link2</a>',
      '<svg><title>Accessible SVG</title><foreignObject><div>dropped</div></foreignObject><path d="M0 0" /></svg>',
      '<span style="background: url(blob:https://example.com/1); color: red">styled1</span>',
      '<span style="background-image: url(https://example.com/bg.png); grid-template-columns: minmax(10px, 1fr); scroll-behavior: smooth">styled2</span>',
    ].join("\n");

    const html = await renderSSR({ content: input });
    expect(html).toContain("Safe text");
    expect(html).not.toContain("pre-body-dropped");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("onload");
    expect(html).toContain("data:image/png;base64,AAAA");
    expect(html).toContain("data:image/avif;base64,BBBB");
    expect(html).not.toContain("data:text/plain");
    expect(html).not.toContain("<video");
    expect(html).not.toContain("customscheme:");
    expect(html).toContain('href="https://x.ant.design"');
    // Downstream's allowlist does not include SVG, so the whole subtree is dropped.
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("Accessible SVG");
    expect(html).not.toContain("foreignObject");
    expect(html).not.toContain("dropped");
    expect(html).toContain("blob:https://example.com/1");
    expect(html).toContain("https://example.com/bg.png");
    expect(html).toContain("minmax(10px, 1fr)");
    expect(html).toMatch(/scroll-behavior:\s*smooth/);

    const deepHtml = `${"<div>".repeat(4096)}deep-safe-leaf<foo>unwrapped-leaf</foo><textarea>deep &amp; text</textarea>${"</div>".repeat(4096)}`;
    const deepOut = await renderSSR({ content: deepHtml });
    expect(deepOut).toContain("deep-safe-leaf");
    expect(deepOut).toContain("unwrapped-leaf");
    expect(deepOut).toContain("deep &amp; text");

    const deepUnknown = `<div>${"<foo>".repeat(5000)}<b>unknown-safe-leaf</b>${"</foo>".repeat(5000)}</div>`;
    const deepUnknownOut = await renderSSR({
      content: deepUnknown,
      streaming: { enableAnimation: false },
    });
    expect(deepUnknownOut).not.toContain("<b>");
    expect(deepUnknownOut).toContain("unknown-safe-leaf");

    const deepHtmlTag = `${"<html>".repeat(6000)}<head><title>t</title><p>head-body-leaf</p></head><body>body-leaf</body>${"</html>".repeat(6000)}`;
    const deepHtmlOut = await renderSSR({ content: deepHtmlTag });
    expect(deepHtmlOut).toContain("head-body-leaf");
    expect(deepHtmlOut).toContain("body-leaf");
  });

  it("covers browser stub, raw HTML allowlist, table structure, and sanitizer options", async () => {
    expect(sanitizeBrowserStub("<p>stub</p>", {})).toEqual([]);
    expect(sanitizeHtmlToDomForSSR("", {})).toEqual([]);

    const htmlStyleRaw = await renderSSR({
      content: '<div><style><img src="x"></style>safe-after-style</div>',
    });
    expect(htmlStyleRaw).not.toContain("<style");
    expect(htmlStyleRaw).not.toContain("<img");
    expect(htmlStyleRaw).toContain("safe-after-style");

    const rawAllowed = await renderSSR({
      content:
        '<div><b>not-allowed</b><em>em</em><span class="ok">span</span></div>',
      streaming: { enableAnimation: false },
    });
    expect(rawAllowed).not.toContain("<b>");
    expect(rawAllowed).toContain("<em>em</em>");
    expect(rawAllowed).toContain('class="ok"');

    const tableOut = await renderSSR({
      content: "<table><tr><td>1</td></tr> <tr><td>2</td></tr></table>",
      streaming: { enableAnimation: false },
    });
    expect(tableOut).toContain("<table>");
    expect(tableOut).toContain("<tbody>");
    expect(tableOut).toContain("<tr>");
    expect(tableOut).toContain("<td>1</td>");

    const fnDirectNodes = sanitizeHtmlToDomForSSR('<x-fn extra="1">ok</x-fn>', {
      ADD_TAGS: (tag: string) => tag === "x-fn",
      ADD_ATTR: (attr: string) => attr === "extra",
    } as never);
    expect(fnDirectNodes).toHaveLength(1);

    const noTextNodes = sanitizeHtmlToDomForSSR(
      `<p>drop-text</p>${"<div>".repeat(270)}deep-no-text${"</div>".repeat(270)}`,
      { ALLOWED_TAGS: ["p", "div"], KEEP_CONTENT: false },
    );
    expect(noTextNodes.length).toBeGreaterThan(0);
  });

  it("injects the tail marker without a DOM after trailing text only", () => {
    const parser = new Parser();
    expect(parser.parse("Hello **world**", { injectTail: true })).toContain(
      "<strong>world<xmd-tail></xmd-tail></strong>",
    );
    expect(parser.parse("Hello<br>", { injectTail: true })).not.toContain(
      "<xmd-tail>",
    );
    expect(
      parser.parse("Hello <span></span>", { injectTail: true }),
    ).not.toContain("<xmd-tail>");
    expect(
      parser.parse("<style>p { color: red; }</style>", { injectTail: true }),
    ).toContain("<xmd-tail></xmd-tail></style>");
    // &nbsp; / &#160; / &#xA0; are trimmed as whitespace by the browser DOM.
    for (const blank of ["&nbsp;", "&#160;", "&#xA0;"]) {
      const out = parser.parse(`a\n\n${blank}`, { injectTail: true });
      expect(out).not.toContain("<xmd-tail>");
      expect(out).toContain("<p>a</p>");
    }
  });

  it.each([
    "",
    "\n",
    "  ",
    "<!-- note -->",
    "<script>x</script>",
    "<iframe src='https://a.b'></iframe>",
    "[ref]: http://a.b",
  ])(
    "renders cleanly without throwing when content sanitizes to empty (%j)",
    async content => {
      const html = await renderSSR({ content });
      if (content === "") {
        expect(html).not.toContain('class="x-markdown"');
      } else {
        expect(html).toContain('class="x-markdown"');
      }
      expect(html).not.toContain("<script");
      expect(html).not.toContain("<iframe");
    },
  );
});
