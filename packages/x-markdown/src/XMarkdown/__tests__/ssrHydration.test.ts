import DOMPurify from "dompurify";
import { describe, expect, it, vi } from "vitest";
import { createSSRApp, defineComponent, h, markRaw, type Component } from "vue";
import { renderToString } from "vue/server-renderer";

import type { XMarkdownProps } from "../interface";

import Latex from "../../plugins/Latex";
import XMarkdown from "../index.vue";

const renderSSR = async (props: XMarkdownProps): Promise<string> => {
  const purify = DOMPurify as unknown as { sanitize?: unknown };
  const originalSanitize = purify.sanitize;
  purify.sanitize = undefined;
  try {
    return await renderToString(
      createSSRApp({ render: () => h(XMarkdown, props) }),
    );
  } finally {
    purify.sanitize = originalSanitize;
  }
};

const assertCleanHydration = async (props: XMarkdownProps) => {
  const serverHtml = await renderSSR(props);
  const container = document.createElement("div");
  container.innerHTML = serverHtml;
  const preHydrateDomHtml = container.innerHTML;
  document.body.appendChild(container);

  const messages: string[] = [];
  const capture = (...args: unknown[]) => {
    messages.push(args.map(arg => String(arg)).join(" "));
  };
  const errorSpy = vi.spyOn(console, "error").mockImplementation(capture);
  const warnSpy = vi.spyOn(console, "warn").mockImplementation(capture);
  const app = createSSRApp({ render: () => h(XMarkdown, props) });
  try {
    app.mount(container);
    expect(messages).toEqual([]);
    return {
      serverHtml,
      preHydrateDomHtml,
      hydratedHtml: container.innerHTML,
    };
  } finally {
    app.unmount();
    errorSpy.mockRestore();
    warnSpy.mockRestore();
    container.remove();
  }
};

describe("XMarkdown SSR -> client DOMPurify hydration parity", () => {
  it("hydrates full Markdown + GFM + raw table without hydration mismatch", async () => {
    const content = [
      "# Heading 1",
      "",
      "Paragraph with **bold**, *italic*, ~~del~~, `code`, and [link](https://x.ant.design).",
      "",
      "> Blockquote with **重点：**中文加粗",
      "",
      "- [x] Task A",
      "- [ ] Task B",
      "",
      "| Name | Value |",
      "| ---- | ----- |",
      "| foo  | bar   |",
      "",
      "<table><tr><td>raw cell</td></tr></table>",
    ].join("\n");

    const { serverHtml, preHydrateDomHtml, hydratedHtml } =
      await assertCleanHydration({
        content,
        openLinksInNewTab: true,
      });
    expect(serverHtml).toContain("Heading 1");
    expect(serverHtml).toContain("<tbody><tr><td");
    expect(hydratedHtml).toBe(preHydrateDomHtml);
  });

  it("hydrates KaTeX html and svg stretchy formulas without mismatch", async () => {
    const content = [
      "Inline $E = mc^2$ and root $\\sqrt{x^2 + y^2}$.",
      "",
      "$$",
      "\\widehat{ABC} + \\frac{1}{2}",
      "$$",
    ].join("\n");

    const { serverHtml, preHydrateDomHtml, hydratedHtml } =
      await assertCleanHydration({
        content,
        config: { extensions: Latex() },
        streaming: { enableAnimation: false },
      });
    expect(serverHtml).toContain("katex");
    expect(serverHtml).toContain("sqrt");
    expect(hydratedHtml).toBe(preHydrateDomHtml);
  });

  it("hydrates custom components, code blocks, and streaming options without mismatch", async () => {
    const Think = markRaw(
      defineComponent({
        name: "Think",
        props: {
          className: String,
          streamStatus: String,
        },
        setup(props, { slots }) {
          return () =>
            h(
              "div",
              {
                class: `think ${props.className || ""}`,
                "data-stream": props.streamStatus,
              },
              slots.default?.(),
            );
        },
      }),
    );
    const Code = markRaw(
      defineComponent({
        name: "Code",
        props: {
          block: Boolean,
          lang: String,
          streamStatus: String,
        },
        setup(props, { slots }) {
          return () =>
            props.block
              ? h(
                  "div",
                  {
                    class: "code-box",
                    "data-lang": props.lang,
                    "data-status": props.streamStatus,
                  },
                  slots.default?.(),
                )
              : h("code", slots.default?.());
        },
      }),
    );

    const content = [
      "# Part 1",
      "",
      '<think class="custom">Thinking...</think>',
      "",
      "# Part 2",
      "",
      "```mermaid",
      "graph TD; A-->B;",
      "```",
    ].join("\n");

    const { serverHtml, preHydrateDomHtml, hydratedHtml } =
      await assertCleanHydration({
        content,
        paragraphTag: "div",
        components: { think: Think, code: Code } as Record<string, Component>,
        streaming: {
          hasNextChunk: true,
          incremental: true,
          enableAnimation: true,
          tail: true,
        },
      });
    expect(serverHtml).toContain('data-lang="mermaid"');
    expect(serverHtml).toContain("graph TD; A--&gt;B;");
    expect(serverHtml).toContain("xmd-tail");
    expect(hydratedHtml).toBe(preHydrateDomHtml);
  });

  it("hydrates raw HTML through the same allowlist on server and client", async () => {
    const content = [
      '<div><b>dropped</b><em>kept</em><span class="ok">span</span></div>',
      "",
      '<iframe src="https://example.com/frame"></iframe>',
      "",
      '<img src="https://example.com/a.png" onload="noop" />',
      "",
      '<a href="javascript:alert(1)">bad link</a>',
    ].join("\n");

    const { serverHtml, preHydrateDomHtml, hydratedHtml } =
      await assertCleanHydration({
        content,
        streaming: { enableAnimation: false },
      });
    expect(serverHtml).not.toContain("<b>");
    expect(serverHtml).not.toContain("<iframe");
    expect(serverHtml).not.toContain("onload");
    expect(serverHtml).not.toContain("javascript:");
    expect(hydratedHtml).toBe(preHydrateDomHtml);
  });

  it.each([
    "",
    "\n",
    "  ",
    "<!-- note -->",
    "<script>x</script>",
    "[ref]: http://a.b",
  ])("hydrates cleanly when content sanitizes to empty (%j)", async content => {
    const { preHydrateDomHtml, hydratedHtml } = await assertCleanHydration({
      content,
    });
    expect(hydratedHtml).toBe(preHydrateDomHtml);
  });
});
