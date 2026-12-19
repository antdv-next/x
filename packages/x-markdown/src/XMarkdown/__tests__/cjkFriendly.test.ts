import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import type { ParserOptions } from "../interface";

import Latex from "../../plugins/Latex";
import { Parser } from "../core/Parser";
import XMarkdown from "../index.vue";

const inline = (md: string, options?: ParserOptions) =>
  new Parser({ openLinksInNewTab: false, ...options }).parse(md).trim();

describe("cjkFriendly", () => {
  // Under plain CommonMark the closing `**` here is preceded by punctuation and
  // followed by a CJK character, so it cannot close.
  const fixed: [string, string][] = [
    ["这是**加粗：**后文", "<p>这是<strong>加粗：</strong>后文</p>"],
    ["**“引号”**后文", "<p><strong>“引号”</strong>后文</p>"],
    ["前文**（括号）**后文", "<p>前文<strong>（括号）</strong>后文</p>"],
    [
      "日本語の**「強調」**です",
      "<p>日本語の<strong>「強調」</strong>です</p>",
    ],
    ["한국어**“강조”**입니다", "<p>한국어<strong>“강조”</strong>입니다</p>"],
    ["中文*斜体，*后文", "<p>中文<em>斜体，</em>后文</p>"],
    ["~~删除。~~后文", "<p><del>删除。</del>后文</p>"],
    [
      "**重点：**请注意**另一处。**结束",
      "<p><strong>重点：</strong>请注意<strong>另一处。</strong>结束</p>",
    ],
  ];

  it.each(fixed)("closes emphasis next to CJK text: %s", (md, html) => {
    expect(inline(md)).toBe(html);
  });

  it("keeps links intact inside CJK-adjacent strong", () => {
    expect(inline("参见**[文档](https://a.com/x_y*z*)**获取")).toBe(
      '<p>参见<strong><a href="https://a.com/x_y*z*">文档</a></strong>获取</p>',
    );
    const autolink = "看 https://a.com/x**重点**后文";
    expect(inline(autolink)).toBe(inline(autolink, { cjkFriendly: false }));
  });

  it("preserves downstream CJK bare-URL autolink boundaries alongside CJK emphasis", () => {
    const html = inline(
      "**看这个链接地址**（https://x.antdv-next.com/docs），随后返回**重点：**继续",
    );
    expect(html).toContain(
      '<a href="https://x.antdv-next.com/docs">https://x.antdv-next.com/docs</a>），随后返回<strong>重点：</strong>继续',
    );
  });

  it("parses content that does not hinge on CJK flanking exactly as before", () => {
    const cases = [
      "**foo.**bar",
      "foo**(bar)**baz",
      "a**b**c",
      "*a*b",
      "snake**_case_**x",
      "计算 3*4*5等于60",
      "文件__init__.py里",
      "变量 snake_case_name 中",
      "中文_斜体_中文",
      "**加粗**和**加粗**",
      "**注意**：内容",
      "价格是 2**3** 次方",
      "~~del~~ and ~one~",
      // The extension's own del tokenizer disagrees with GFM here; ASCII must not reach it.
      "~.~*",
      "~~.~~*",
      " ~_*~a(,, ",
      ",],`~_~b",
      // Non-ASCII but not CJK.
      "~*~é",
      "é~*~",
      "**x:**é",
      "café**(x)**",
    ];
    for (const md of cases) {
      expect(inline(md)).toBe(inline(md, { cjkFriendly: false }));
    }
  });

  it("leaves random input without CJK untouched", () => {
    const alphabet = [
      "*",
      "~",
      "_",
      "a",
      "b",
      ".",
      ",",
      " ",
      "(",
      ")",
      "!",
      "`",
      "[",
      "]",
      "é",
      "😀",
    ];
    let seed = 2102;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 3000; i += 1) {
      let md = "";
      const length = 2 + Math.floor(random() * 9);
      for (let j = 0; j < length; j += 1) {
        md += alphabet[Math.floor(random() * alphabet.length)];
      }
      expect(inline(md)).toBe(inline(md, { cjkFriendly: false }));
    }
  });

  it("handles astral Han and variation selectors next to delimiters", () => {
    expect(inline("**(code)**\u{30000}")).toBe(
      "<p><strong>(code)</strong>\u{30000}</p>",
    );
    expect(inline("\u{20000}**(code)**")).toBe(
      "<p>\u{20000}<strong>(code)</strong></p>",
    );
    expect(inline("漢\uFE00**(code)**")).toBe(
      "<p>漢\uFE00<strong>(code)</strong></p>",
    );
    expect(inline("漢\u{E0100}**(code)**")).toBe(
      "<p>漢\u{E0100}<strong>(code)</strong></p>",
    );
    expect(inline("**x:**\u{30000}")).toBe(
      "<p><strong>x:</strong>\u{30000}</p>",
    );
    // An emoji is a surrogate pair too, but not CJK.
    expect(inline("😀**(code)**")).toBe(
      inline("😀**(code)**", { cjkFriendly: false }),
    );
  });

  it("never parses a subtree twice on deeply nested emphasis", () => {
    for (const [left, right] of [
      ["a ", " a"],
      ["中", "中"],
    ]) {
      let md = "z";
      for (let i = 0; i < 20; i += 1) {
        const delimiter = i % 2 ? "*" : "**";
        md = `${delimiter}${left}${md}${right}${delimiter}`;
      }
      const start = Date.now();
      inline(md);
      expect(Date.now() - start).toBeLessThan(1000);
    }
  });

  it("stays linear on long CJK paragraphs with many emphasis runs", () => {
    const md = "这是**加粗：**后文，".repeat(400);
    const start = Date.now();
    const html = inline(md);
    expect(Date.now() - start).toBeLessThan(500);
    expect(html.match(/<strong>加粗：<\/strong>/g)).toHaveLength(400);
  });

  it("keeps pedantic mode as before", () => {
    const config = { pedantic: true };
    expect(inline("**foo:**bar", { config })).toBe(
      inline("**foo:**bar", { config, cjkFriendly: false }),
    );
  });

  it("can be turned off and toggled reactively to restore marked's default emphasis rules", async () => {
    expect(inline("这是**加粗：**后文", { cjkFriendly: false })).toBe(
      "<p>这是**加粗：**后文</p>",
    );
    const wrapper = mount(XMarkdown, {
      props: { content: "这是**加粗：**后文", cjkFriendly: false },
    });
    expect(wrapper.find("strong").exists()).toBe(false);

    await wrapper.setProps({ cjkFriendly: true });
    await nextTick();
    expect(wrapper.find("strong").text()).toBe("加粗：");

    await wrapper.setProps({ cjkFriendly: false });
    await nextTick();
    expect(wrapper.find("strong").exists()).toBe(false);
    wrapper.unmount();
  });

  it("lets user config tokenizers take precedence", () => {
    const html = inline("这是**加粗：**后文", {
      config: {
        tokenizer: {
          // `false` would defer to the previous tokenizer; `undefined` means "no token".
          emStrong() {
            return undefined;
          },
        },
      },
    });
    expect(html).toBe("<p>这是**加粗：**后文</p>");
  });

  it("works together with the LaTeX plugin", () => {
    const html = inline("公式**结果：**$E = mc^2$之后", {
      config: { extensions: Latex() },
    });
    expect(html).toContain("<strong>结果：</strong>");
    expect(html).toContain("inline-katex");
  });

  it("falls back to the marked tokenizer when the extension throws", async () => {
    vi.resetModules();
    vi.doMock("marked-cjk-friendly", () => ({
      default: () => ({
        tokenizer: {
          emStrong() {
            throw new Error("incompatible marked");
          },
        },
      }),
    }));
    try {
      const { Parser: IsolatedParser } = await import("../core/Parser");
      expect(new IsolatedParser().parse("**bold** text").trim()).toBe(
        "<p><strong>bold</strong> text</p>",
      );
    } finally {
      vi.doUnmock("marked-cjk-friendly");
      vi.resetModules();
    }
  });

  it("skips the extension when its factory throws", async () => {
    vi.resetModules();
    vi.doMock("marked-cjk-friendly", () => ({
      default: () => {
        throw new Error("unsupported regex");
      },
    }));
    try {
      const { Parser: IsolatedParser } = await import("../core/Parser");
      expect(new IsolatedParser().parse("这是**加粗：**后文").trim()).toBe(
        "<p>这是**加粗：**后文</p>",
      );
      expect(new IsolatedParser().parse("**bold** text").trim()).toBe(
        "<p><strong>bold</strong> text</p>",
      );
    } finally {
      vi.doUnmock("marked-cjk-friendly");
      vi.resetModules();
    }
  });

  describe("streaming", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const doc =
      "**重点：**请注意这里，**另一处。**结束。\n\n" +
      "1. **步骤一：**执行命令\n2. **步骤二（可选）**跳过\n\n" +
      "| 名称 | 说明 |\n|---|---|\n| **粗：**体 | ~~删除。~~后文 |\n";
    const count = (el: Element) => el.querySelectorAll("strong,em,del").length;

    it.each([
      ["placeholder", { hasNextChunk: true, enableAnimation: false }],
      [
        "complete",
        {
          hasNextChunk: true,
          incompleteMarkdown: "complete" as const,
          enableAnimation: false,
        },
      ],
    ])(
      "never drops finished emphasis while streaming (%s)",
      async (_, streaming) => {
        const wrapper = mount(XMarkdown, {
          props: { content: "", streaming },
        });
        let prev = 0;
        for (let i = 1; i <= doc.length; i += 1) {
          await wrapper.setProps({ content: doc.slice(0, i), streaming });
          await nextTick();
          const root = wrapper.find(".x-markdown");
          const n = root.exists() ? count(root.element) : 0;
          expect(n).toBeGreaterThanOrEqual(prev);
          prev = n;
        }
        await wrapper.setProps({
          content: doc,
          streaming: { ...streaming, hasNextChunk: false },
        });
        await nextTick();
        const oneShot = mount(XMarkdown, {
          props: { content: doc, streaming: { enableAnimation: false } },
        });
        const root = wrapper.find(".x-markdown");
        expect(count(root.element)).toBe(6);
        expect(root.element.innerHTML).toBe(
          oneShot.find(".x-markdown").element.innerHTML,
        );
        wrapper.unmount();
        oneShot.unmount();
      },
    );

    it("matches whole-document rendering with incremental sections", async () => {
      const sectionedDoc =
        "# 第一节\n\n**重点：**请注意这里。\n\n## 第二节\n\n参见**（括号）**后文与~~删除。~~继续。\n";
      const streaming = {
        hasNextChunk: true,
        incremental: true,
        enableAnimation: false,
      };
      const wrapper = mount(XMarkdown, {
        props: { content: "", streaming },
      });
      for (let i = 1; i <= sectionedDoc.length; i += 4) {
        await wrapper.setProps({
          content: sectionedDoc.slice(0, i),
          streaming,
        });
        await nextTick();
      }
      await wrapper.setProps({
        content: sectionedDoc,
        streaming: { ...streaming, hasNextChunk: false },
      });
      await nextTick();
      const oneShot = mount(XMarkdown, {
        props: { content: sectionedDoc, streaming: { enableAnimation: false } },
      });
      expect(wrapper.find(".x-markdown").element.innerHTML).toBe(
        oneShot.find(".x-markdown").element.innerHTML,
      );
      wrapper.unmount();
      oneShot.unmount();
    });
  });
});
