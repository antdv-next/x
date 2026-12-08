import { describe, expect, it } from "vitest";
import {
  defineComponent,
  effectScope,
  nextTick,
  ref,
  type Component,
} from "vue";

import { useStreaming } from "../useStreaming";

/**
 * Drive `useStreaming` with streaming enabled and return the latest
 * `processedContent` value after Vue flushes.
 */
async function stream(
  chunks: string[],
  opts: {
    hasNextChunk?: boolean;
    components?: Record<string, Component>;
  } = {},
): Promise<string> {
  let result = "";
  const scope = effectScope();
  await scope.run(async () => {
    const content = ref("");
    const streaming = ref({ hasNextChunk: opts.hasNextChunk ?? true });
    const { processedContent } = useStreaming(
      content,
      streaming,
      ref(opts.components),
    );
    await nextTick();
    let acc = "";
    for (const chunk of chunks) {
      acc += chunk;
      content.value = acc;
      await nextTick();
    }
    result = processedContent.value;
  });
  scope.stop();
  return result;
}

describe("useStreaming fence correctness", () => {
  it("streams plain text unchanged", async () => {
    const out = await stream(["Hello", " world"]);
    expect(out).toBe("Hello world");
  });

  it("opens a fence on a partial last line immediately", async () => {
    // While ```` is still the partial last line, content is treated as in a code block.
    const out = await stream(["```js\nconst a = 1;\n"]);
    expect(out).toBe("```js\nconst a = 1;\n");
  });

  it("keeps an unclosed fence open for streaming continuation", async () => {
    const out = await stream(["```\ncode here"]);
    // No closing fence yet -> the fence stays open, content committed as-is.
    expect(out).toBe("```\ncode here");
  });

  it("closes a fence once its line is completed by a newline", async () => {
    const out = await stream(["```\ncode\n```\nafter"]);
    expect(out).toBe("```\ncode\n```\nafter");
  });

  it("requires the same fence char to close", async () => {
    // Tilde fence cannot be closed by backticks.
    const out = await stream(["~~~\ncode\n```\nstill in fence"]);
    expect(out).toBe("~~~\ncode\n```\nstill in fence");
  });

  it("requires at least the opening run length to close", async () => {
    const out = await stream(["````\ncode\n```\nstill in fence"]);
    expect(out).toBe("````\ncode\n```\nstill in fence");
  });

  it("allows a longer closing fence", async () => {
    const out = await stream(["```\ncode\n````\nafter"]);
    expect(out).toBe("```\ncode\n````\nafter");
  });

  it("treats a closing fence with trailing whitespace as valid", async () => {
    const out = await stream(["```\ncode\n```   \nafter"]);
    expect(out).toBe("```\ncode\n```   \nafter");
  });

  it("does not treat a closing fence with non-whitespace tail as close", async () => {
    const out = await stream(["```\ncode\n```js\nstill in fence"]);
    expect(out).toBe("```\ncode\n```js\nstill in fence");
  });
});

describe("useStreaming CRLF semantics", () => {
  it("handles CRLF fence open and close", async () => {
    const out = await stream(["```\r\ncode\r\n```\r\nafter"]);
    expect(out).toBe("```\r\ncode\r\n```\r\nafter");
  });

  it("handles a trailing CR", async () => {
    const out = await stream(["```\r"]);
    expect(out).toBe("```\r");
  });
});

describe("useStreaming long single-line content (base64 images)", () => {
  it("streams a large base64 image without quadratic slowdown", async () => {
    const base64 = "A".repeat(300_000);
    const full = `Here is an image:\n\n![chart](data:image/png;base64,${base64})\n\nDone.`;
    const chunkSize = 1000;

    let result = "";
    const scope = effectScope();
    const start = performance.now();
    await scope.run(async () => {
      const content = ref("");
      const streaming = ref({ hasNextChunk: true });
      const { processedContent } = useStreaming(content, streaming);
      await nextTick();
      let acc = "";
      for (
        let end = chunkSize;
        end < full.length + chunkSize;
        end += chunkSize
      ) {
        acc = full.slice(0, Math.min(end, full.length));
        content.value = acc;
        await nextTick();
      }
      result = processedContent.value;
    });
    const elapsed = performance.now() - start;
    scope.stop();

    expect(result).toBe(full);
    expect(elapsed).toBeLessThan(10000);
  }, 120_000);

  it("keeps fence state correct when a code block follows long content", async () => {
    const base64 = "B".repeat(20_000);
    const full = `![img](data:image/png;base64,${base64})\n\n\`\`\`js\nconst a = 1;\n`;

    let result = "";
    const scope = effectScope();
    await scope.run(async () => {
      const content = ref(full.slice(0, 100));
      const streaming = ref({ hasNextChunk: true });
      const { processedContent } = useStreaming(content, streaming);
      await nextTick();
      content.value = full;
      await nextTick();
      result = processedContent.value;
    });
    scope.stop();

    // Inside an open fence every char is committed as-is (no token recognition)
    expect(result).toBe(full);
  });
});

describe("useStreaming non-streaming passthrough", () => {
  it("returns content verbatim when hasNextChunk is false", async () => {
    let result = "";
    const scope = effectScope();
    await scope.run(async () => {
      const content = ref("```\ncode\n```\ntext");
      const streaming = ref({ hasNextChunk: false });
      const { processedContent } = useStreaming(content, streaming);
      await nextTick();
      result = processedContent.value;
    });
    scope.stop();
    expect(result).toBe("```\ncode\n```\ntext");
  });
});

describe("useStreaming pause and resume", () => {
  it("shows the raw text on pause and continues the stream on resume", async () => {
    const scope = effectScope();
    const content = ref("");
    const streaming = ref({ hasNextChunk: true });
    let processedContent!: ReturnType<typeof useStreaming>["processedContent"];
    scope.run(() => {
      ({ processedContent } = useStreaming(content, streaming));
    });
    await nextTick();

    content.value = "hello **bo";
    await nextTick();
    // Mid-token: the unfinished emphasis stays hidden (placeholder mode).
    expect(processedContent.value).toBe("hello ");

    // Pause: the whole input renders raw, exactly like a final render.
    streaming.value = { hasNextChunk: false };
    await nextTick();
    expect(processedContent.value).toBe("hello **bo");

    // Resume with more text: the stream continues from the paused state and
    // the emphasis completes normally.
    streaming.value = { hasNextChunk: true };
    await nextTick();
    content.value = "hello **bold** world";
    await nextTick();
    expect(processedContent.value).toBe("hello **bold** world");
    scope.stop();
  });

  it("starts fresh when the paused content is replaced rather than continued", async () => {
    const scope = effectScope();
    const content = ref("first **bo");
    const streaming = ref({ hasNextChunk: true });
    let processedContent!: ReturnType<typeof useStreaming>["processedContent"];
    scope.run(() => {
      ({ processedContent } = useStreaming(content, streaming));
    });
    await nextTick();
    streaming.value = { hasNextChunk: false };
    await nextTick();
    expect(processedContent.value).toBe("first **bo");

    // A different document resumes streaming: no state may carry over.
    streaming.value = { hasNextChunk: true };
    content.value = "second **st";
    await nextTick();
    expect(processedContent.value).toBe("second ");
    scope.stop();
  });
});

describe("useStreaming incremental table state", () => {
  /** Feed one character at a time, staying in streaming mode, and keep every output. */
  async function streamOutputs(text: string): Promise<{
    outputs: string[];
    at: (prefix: string) => string;
  }> {
    const outputs: string[] = [];
    const scope = effectScope();
    await scope.run(async () => {
      const content = ref("");
      const streaming = ref({ hasNextChunk: true });
      const { processedContent } = useStreaming(content, streaming);
      await nextTick();
      for (let i = 1; i <= text.length; i++) {
        content.value = text.slice(0, i);
        await nextTick();
        outputs.push(processedContent.value);
      }
    });
    scope.stop();
    // Indexed by prefix so each assertion names the state it pins.
    return { outputs, at: (prefix: string) => outputs[prefix.length - 1] };
  }

  it("should hold a table back until its delimiter row is terminated", async () => {
    const text = "| H1 | H2 |\n| --- | --- |\n| a | b |\n\nnext paragraph";
    const { outputs, at } = await streamOutputs(text);

    // Header only, and header plus an unterminated delimiter row, are both
    // still incomplete, so nothing is emitted yet.
    expect(at("| H1 | H2 |")).toBe("");
    expect(at("| H1 | H2 |\n| --- | --- |")).toBe("");
    // Once the delimiter row ends the table has more than two lines and is
    // emitted as-is rather than replaced by a placeholder.
    expect(at("| H1 | H2 |\n| --- | --- |\n")).toBe(
      "| H1 | H2 |\n| --- | --- |\n",
    );
    // The blank line releases the token; the paragraph after it streams normally.
    expect(outputs[outputs.length - 1]).toBe(text);
  });

  it("should start a fresh table after the previous one ended", async () => {
    const text =
      "| H1 | H2 |\n| --- | --- |\n| a | b |\n\n| H3 | H4 |\n| --- | --- |\n| c | d |";
    const { outputs, at } = await streamOutputs(text);
    const firstTable = "| H1 | H2 |\n| --- | --- |\n| a | b |\n\n";

    // The second table's header is held back on its own, which only works if
    // the state was reset when the first table committed.
    expect(at(`${firstTable}| H3 | H4 |`)).toBe(firstTable);
    expect(outputs[outputs.length - 1]).toBe(text);
  });

  it("should not treat a pipe table inside a fenced code block as a table", async () => {
    const text = "```\n| H1 | H2 |\n| --- | --- |\n| a | b |\n```\n";
    const { outputs, at } = await streamOutputs(text);

    // Inside a fence every character is committed as-is, so nothing is held back.
    expect(at("```\n| H1 | H2 |")).toBe("```\n| H1 | H2 |");
    expect(outputs[outputs.length - 1]).toBe(text);
  });

  it("should keep the delimiter verdict frozen once that row is terminated", async () => {
    const text =
      "| H1 | H2 |\n| --- | --- |\n| a-b | c---d |\n| --- | --- |\n\n";
    const { outputs, at } = await streamOutputs(text);
    const upToSecondDelimiter =
      "| H1 | H2 |\n| --- | --- |\n| a-b | c---d |\n| --- | --- |";

    // A later row full of pipes and dashes must not re-open the verdict.
    expect(at(upToSecondDelimiter)).toBe(upToSecondDelimiter);
    expect(outputs[outputs.length - 1]).toBe(text);
  });

  it("should commit immediately once the delimiter row is known to be invalid", async () => {
    const text = "| H1 | H2 |\n| xx | yy |\n";
    const { outputs, at } = await streamOutputs(text);

    expect(at("| H1 | H2 |")).toBe("");
    // `| x` cannot be a delimiter row, so the table token is given up and the
    // text flows through from that character on.
    expect(at("| H1 | H2 |\n| x")).toBe("| H1 | H2 |\n| x");
    // The trailing `| yy |` opens a new pending table, so it is still held
    // back while the stream is open.
    expect(outputs[outputs.length - 1]).toBe("| H1 | H2 |\n| xx ");
  });

  it("should stay linear on a long table", async () => {
    // The table token is held until its terminating blank line, so a full
    // re-scan of the pending buffer per character would be O(N²) here — the
    // same trap the fenced-code-block state already avoids.
    const rows = Array.from(
      { length: 2000 },
      (_, i) => `| key${i} | value${i} |`,
    ).join("\n");
    const full = `| H1 | H2 |\n| --- | --- |\n${rows}\n\ntail`;

    let result = "";
    const scope = effectScope();
    await scope.run(async () => {
      const content = ref(full.slice(0, 100));
      const streaming = ref({ hasNextChunk: true });
      const { processedContent } = useStreaming(content, streaming);
      await nextTick();
      content.value = full;
      await nextTick();
      result = processedContent.value;
    });
    scope.stop();
    expect(result).toBe(full);
  });
});

describe("useStreaming indented fences", () => {
  it("treats a fence indented by up to three spaces as code", async () => {
    // Inside a fence nothing is held back, so an incomplete link streams
    // through as-is; a four-space indent is indented code, not a fence, and
    // the link on the next line is recognised again.
    const run = async (text: string) => {
      let result = "";
      const scope = effectScope();
      await scope.run(async () => {
        const content = ref(text);
        const streaming = ref({ hasNextChunk: true });
        const { processedContent } = useStreaming(content, streaming);
        await nextTick();
        result = processedContent.value;
      });
      scope.stop();
      return result;
    };

    expect(await run("  ```\n[link](https://x")).toBe(
      "  ```\n[link](https://x",
    );
    expect(await run("   ~~~\ncode\n   ~~~\n[link](https://x")).toBe(
      "   ~~~\ncode\n   ~~~\n",
    );
    expect(await run("    ```\n[link](https://x")).toBe("    ```\n");
  });
});

describe("useStreaming incompleteMarkdown: 'complete'", () => {
  async function streamWith(
    text: string,
    streaming: Record<string, unknown>,
    components?: Record<string, Component>,
  ) {
    const outputs: string[] = [];
    const scope = effectScope();
    await scope.run(async () => {
      const content = ref("");
      const streamingRef = ref({ hasNextChunk: true, ...streaming });
      const componentsRef = ref(components);
      const { processedContent } = useStreaming(
        content,
        streamingRef,
        componentsRef,
      );
      await nextTick();
      for (let i = 1; i <= text.length; i++) {
        content.value = text.slice(0, i);
        await nextTick();
        outputs.push(processedContent.value);
      }
    });
    scope.stop();
    return { outputs, at: (prefix: string) => outputs[prefix.length - 1] };
  }

  const complete = (text: string, components?: Record<string, Component>) =>
    streamWith(text, { incompleteMarkdown: "complete" }, components);

  it("closes emphasis that is still open, keeping trailing whitespace outside", async () => {
    const { at } = await complete("see **bold and more** end");
    expect(at("see **bold")).toBe("see **bold**");
    expect(at("see **bold and ")).toBe("see **bold and** ");
    expect(at("see **bold and more**")).toBe("see **bold and more**");
    expect(at("see **")).toBe("see ");
    expect((await complete("a *em")).at("a *em")).toBe("a *em*");
    expect((await complete("a ___x")).at("a ___x")).toBe("a ___x___");
  });

  it("closes inline code that is still open", async () => {
    const { at } = await complete("run `npm i` now");
    expect(at("run `npm")).toBe("run `npm`");
    expect(at("run `")).toBe("run ");
    expect(at("run `npm i`")).toBe("run `npm i`");
  });

  it("shows the text of a link that is still open", async () => {
    const { at } = await complete("see [docs](https://x.ant.design) now");
    expect(at("see [do")).toBe("see do");
    expect(at("see [docs](https://x")).toBe("see docs");
    expect(at("see [")).toBe("see ");
    expect(at("see [docs](https://x.ant.design)")).toBe(
      "see [docs](https://x.ant.design)",
    );
  });

  it("completes emphasis inside a list item that is still open", async () => {
    const { at } = await complete("- **bo");
    expect(at("- ")).toBe("");
    expect(at("- **bo")).toBe("- **bo**");
  });

  it("still holds back images, html and single-row tables", async () => {
    expect((await complete("![alt](https://x")).at("![alt](https://x")).toBe(
      "",
    );
    expect((await complete('<div class="a')).at('<div class="a')).toBe("");
    expect((await complete("| a | b |")).at("| a | b |")).toBe("");
    // …while a table with a terminated delimiter row flows through as before.
    expect(
      (await complete("| a |\n| - |\n| 1 ")).at("| a |\n| - |\n| 1 "),
    ).toBe("| a |\n| - |\n| 1 ");
  });

  it("lets an explicit incompleteMarkdownComponentMap entry win over completion", async () => {
    const components = { "my-emphasis": defineComponent(() => () => null) };
    const { at } = await streamWith(
      "see **bold",
      {
        incompleteMarkdown: "complete",
        incompleteMarkdownComponentMap: { emphasis: "my-emphasis" },
      },
      components,
    );
    expect(at("see **bold")).toBe('see <my-emphasis data-raw="**bold" />');
    // A token without an entry is still completed.
    expect((await complete("run `npm", components)).at("run `npm")).toBe(
      "run `npm`",
    );
  });

  it("leaves placeholder mode untouched by default", async () => {
    expect((await streamWith("see **bold", {})).at("see **bold")).toBe("see ");
    expect(
      (
        await streamWith("see **bold", { incompleteMarkdown: "placeholder" })
      ).at("see **bold"),
    ).toBe("see ");
  });
});

describe("useStreaming a closed link label in prose", () => {
  // `[label]` is ambiguous only until something follows its "]": `[label]` can
  // still become `[label](dest)`, `[label] and text` cannot. Upstream's pattern
  // allows zero "(" after the "]", so the rest of the line stayed pending and
  // prose with citations or notes disappeared until the stream ended.
  it("renders the text that follows a closed label", async () => {
    expect(await stream(["it [works] fine"])).toBe("it [works] fine");
    expect(await stream(["[1] citation"])).toBe("[1] citation");
    expect(await stream(["see [^1] note"])).toBe("see [^1] note");
    expect(await stream(["![a] b"])).toBe("![a] b");
    expect(await stream(["[a] b\n\nnext"])).toBe("[a] b\n\nnext");
  });

  it("still holds a label that can still become a link", async () => {
    expect(await stream(["[label"])).toBe("");
    expect(await stream(["[label]"])).toBe("");
    expect(await stream(["![alt]"])).toBe("");
  });

  it("hands over once the destination starts", async () => {
    const components: Record<string, Component> = {
      "incomplete-link": defineComponent(() => () => null),
      "incomplete-image": defineComponent(() => () => null),
    };
    expect(await stream(["[label](htt"], { components })).toContain(
      "incomplete-link",
    );
    expect(await stream(["![alt](htt"], { components })).toContain(
      "incomplete-image",
    );
  });

  it("renders a label that ends the stream as text", async () => {
    expect(await stream(["[label]"], { hasNextChunk: false })).toBe("[label]");
  });
});

describe("useStreaming inline construct right after a list marker", () => {
  // Regression for #1988: an inline construct (link / image / inline code) that
  // starts immediately after a list marker used to be committed as raw markdown,
  // because the list recognizer only handed over to inline code (backticks).
  // GFM task markers ([ ]/[x]/[X]) must still render as list text, not links.
  const placeholderComponents: Record<string, Component> = {
    "incomplete-link": defineComponent(() => () => null),
    "incomplete-image": defineComponent(() => () => null),
    "incomplete-inline-code": defineComponent(() => () => null),
  };

  /** Feed the whole input at once, as a single streaming render does. */
  async function streamOnce(
    text: string,
    hasNextChunk = true,
  ): Promise<string> {
    let result = "";
    const scope = effectScope();
    await scope.run(async () => {
      const content = ref(text);
      const streaming = ref({ hasNextChunk });
      const components = ref<Record<string, Component> | undefined>(
        placeholderComponents,
      );
      const { processedContent } = useStreaming(content, streaming, components);
      await nextTick();
      result = processedContent.value;
    });
    scope.stop();
    return result;
  }

  const raw = (s: string) => encodeURIComponent(s);

  describe("handover to inline constructs", () => {
    it("renders a link placeholder for a list item (the reported bug)", async () => {
      expect(await streamOnce("- [text](htt")).toBe(
        `- <incomplete-link data-raw="${raw("[text](htt")}" />`,
      );
    });

    it('renders an image placeholder for a list item (no orphaned "!")', async () => {
      expect(await streamOnce("- ![alt](htt")).toBe(
        `- <incomplete-image data-raw="${raw("![alt](htt")}" />`,
      );
    });

    it("still hands over to inline code (existing behavior)", async () => {
      expect(await streamOnce("- `code")).toBe(
        `- <incomplete-inline-code data-raw="${raw("`code")}" />`,
      );
    });
  });

  describe("GFM task lists must NOT become link placeholders", () => {
    // A settled task marker is "[ ]/[x]/[X]" followed by whitespace, so these
    // commit as plain list text rather than handing over as a link.
    it("empty task marker with text", async () => {
      expect(await streamOnce("- [ ] buy milk")).toBe("- [ ] buy milk");
    });

    it("checked task marker with text", async () => {
      expect(await streamOnce("- [x] done")).toBe("- [x] done");
    });

    it("uppercase checked marker with text", async () => {
      expect(await streamOnce("- [X] done")).toBe("- [X] done");
    });

    it("task marker followed by a trailing space", async () => {
      expect(await streamOnce("- [ ] ")).toBe("- [ ] ");
    });

    // A bare marker ("- [x]" with nothing after the "]") is ambiguous mid-stream:
    // it may still become a task item ("- [x] text") or a link ("- [x](url)"), so
    // it is held pending until the next char decides. This blank is transient and
    // resolves once streaming completes (hasNextChunk is false -> raw input).
    it("bare marker is held pending mid-stream", async () => {
      expect(await streamOnce("- [x]")).toBe("");
    });

    it("bare marker renders once streaming completes", async () => {
      expect(await streamOnce("- [x]", false)).toBe("- [x]");
    });
  });

  describe("#1988 single-char-label links after a marker", () => {
    // "[x](url)" is a link whose label happens to be "x" — it must NOT be swallowed
    // by the task-marker rule. Verified for lower/upper/space labels.
    it("checked-looking label is a link", async () => {
      expect(await streamOnce("- [x](htt")).toBe(
        `- <incomplete-link data-raw="${raw("[x](htt")}" />`,
      );
    });

    it("uppercase-looking label is a link", async () => {
      expect(await streamOnce("- [X](htt")).toBe(
        `- <incomplete-link data-raw="${raw("[X](htt")}" />`,
      );
    });

    it("space-looking label is a link", async () => {
      expect(await streamOnce("- [ ](htt")).toBe(
        `- <incomplete-link data-raw="${raw("[ ](htt")}" />`,
      );
    });
  });

  describe("does not hold the rest of the stream pending", () => {
    // A link label after a list marker is bounded: text after the "]" — or a line
    // break — settles the item as plain list text. Upstream #1995 keeps such a
    // list token, and everything after it, pending until the stream ends.
    it("label-like text after a marker renders during the stream", async () => {
      expect(await streamOnce("- [注] 第一点\n- 第二点\n\n后续段落")).toBe(
        "- [注] 第一点\n- 第二点\n\n后续段落",
      );
    });

    it("a line break settles the item", async () => {
      expect(await streamOnce("- [WIP] 计划\n\n正文")).toBe(
        "- [WIP] 计划\n\n正文",
      );
    });

    it("still holds a label that can become a link", async () => {
      expect(await streamOnce("- [注")).toBe("");
      expect(await streamOnce("- [注]")).toBe("");
      // …and settles once the char after "]" is not "("
      expect(await streamOnce("- [注] ")).toBe("- [注] ");
    });
  });

  describe("no regression", () => {
    it("plain list item", async () => {
      expect(await streamOnce("- plain text")).toBe("- plain text");
    });

    it("bare link (no list) still works", async () => {
      expect(await streamOnce("[text](htt")).toBe(
        `<incomplete-link data-raw="${raw("[text](htt")}" />`,
      );
    });
  });
});
