import { mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, defineComponent, h, nextTick, ref } from "vue";
import { renderToString } from "vue/server-renderer";

import type { StreamingOption } from "../interface";

import {
  fadeLevel,
  isHighlightFadeSupported,
  resetHighlightFadeForTest,
  updateSegments,
} from "../animation/highlightFade";
import XMarkdown from "../index.vue";

class MockHighlight {
  static failOnAdd = false;

  priority = 0;

  ranges = new Set<Range>();

  add(range: Range) {
    if (MockHighlight.failOnAdd) throw new Error("add failed");
    this.ranges.add(range);
  }

  clear() {
    this.ranges.clear();
  }
}

const registry = new Map<string, MockHighlight>();
/** The globals the engine probes, typed for the test's own mocks */
const scope = globalThis as unknown as {
  Highlight?: typeof MockHighlight;
  CSS?: { supports: (property: string, value?: string) => boolean };
  matchMedia?: (query: string) => { matches: boolean };
};

// jsdom exposes `CSS` as a getter-only property (and does not define it at
// all), so plain assignment is unreliable.
const setCSS = (value: unknown) => {
  Object.defineProperty(globalThis, "CSS", {
    value,
    configurable: true,
    writable: true,
  });
};

interface ApiOptions {
  highlights?: boolean;
  highlightCtor?: boolean;
  colorMix?: boolean;
  selector?: boolean;
  /** jsdom cannot parse `::highlight()`; accept the rules as a browser would */
  acceptRules?: boolean;
}

let insertedRules: string[] = [];

const installApi = ({
  highlights = true,
  highlightCtor = true,
  colorMix = true,
  selector = true,
  acceptRules = true,
}: ApiOptions = {}) => {
  // Browsers always compute a colour; jsdom leaves it empty without styles.
  vi.spyOn(window, "getComputedStyle").mockReturnValue({
    color: "rgb(0, 0, 0)",
  } as unknown as CSSStyleDeclaration);
  vi.spyOn(CSSStyleSheet.prototype, "insertRule").mockImplementation(
    (rule: string) => {
      // jsdom does not reject `::highlight()` rules the way a browser without
      // support does.
      if (!acceptRules) throw new Error("unsupported rule");
      insertedRules.push(rule);
      return insertedRules.length - 1;
    },
  );
  setCSS({
    ...(highlights ? { highlights: registry } : {}),
    supports: (property: string, value?: string) => {
      if (value?.startsWith("color-mix")) return colorMix;
      if (property.startsWith("selector(")) return selector;
      return true;
    },
  });
  if (highlightCtor) scope.Highlight = MockHighlight;
};

/** Text currently painted with a fade, in document order */
const fadingText = () =>
  [...registry.values()]
    .flatMap(highlight => [...highlight.ranges])
    .sort((a, b) => a.compareBoundaryPoints(Range.START_TO_START, b))
    .map(range => range.toString())
    .join("")
    // Inter-block newlines fade too, invisibly.
    .replace(/\n/g, "");

let now = 0;
let frames: FrameRequestCallback[] = [];
/** Move the clock and run the pending animation frame */
const advance = (ms: number) => {
  now += ms;
  const pending = frames;
  frames = [];
  for (const frame of pending) frame(now);
};

const hasDomFade = (container: Element) =>
  !!container.querySelector('span[style*="x-markdown-fade-in"]');

const highlightStreaming = (
  hasNextChunk: boolean,
  extra: Partial<StreamingOption> = {},
): StreamingOption => ({
  hasNextChunk,
  enableAnimation: true,
  animationConfig: { engine: "highlight", fadeDuration: 200 },
  ...extra,
});

const flush = async () => {
  // Post-flush watchers, MutationObserver callbacks and the hydration switch
  // all settle within microtasks.
  await nextTick();
  await nextTick();
};

/**
 * The `.x-markdown` root itself. The component renders a fragment (the root
 * plus the optional debug panel), so a wrapper's `element` is the parent.
 */
const markdownRoot = (wrapper: VueWrapper) =>
  wrapper.find(".x-markdown").element as HTMLElement;

let wrappers: VueWrapper[] = [];
const render = (props: Record<string, unknown>) => {
  const wrapper = mount(XMarkdown, { props, attachTo: document.body });
  wrappers.push(wrapper);
  return wrapper;
};

const savedCSS = Object.getOwnPropertyDescriptor(globalThis, "CSS");
const savedHighlight = scope.Highlight;

beforeEach(() => {
  resetHighlightFadeForTest();
  registry.clear();
  MockHighlight.failOnAdd = false;
  insertedRules = [];
  now = 0;
  frames = [];
  // Only the controller's release timer; Vue's scheduler and nextTick are
  // promise-based.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => {
    frames.push(callback);
    return frames.length;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
});

afterEach(() => {
  for (const wrapper of wrappers) wrapper.unmount();
  wrappers = [];
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (savedCSS) Object.defineProperty(globalThis, "CSS", savedCSS);
  else delete scope.CSS;
  scope.Highlight = savedHighlight;
  for (const style of document.head.querySelectorAll(
    "style[data-x-markdown-fade]",
  )) {
    style.remove();
  }
  document.body.innerHTML = "";
});

describe("updateSegments", () => {
  it("records appended text", () => {
    expect(updateSegments([], "Hello", "Hello world", 10, true)).toEqual([
      { start: 5, end: 11, at: 10 },
    ]);
  });

  it("records only the changed range and shifts later segments", () => {
    const segments = [{ start: 6, end: 9, at: 1 }];
    expect(
      updateSegments(segments, "ab cd efg", "ab XYZ cd efg", 5, true),
    ).toEqual([
      { start: 10, end: 13, at: 1 },
      { start: 3, end: 7, at: 5 },
    ]);
  });

  it("splits a fading segment around an edit inside it", () => {
    const segments = [{ start: 0, end: 5, at: 1 }];
    expect(updateSegments(segments, "Hello", "HeXYlo", 5, true)).toEqual([
      { start: 0, end: 2, at: 1 },
      { start: 4, end: 6, at: 1 },
      { start: 2, end: 4, at: 5 },
    ]);
  });

  it("does not record new text once the stream has ended", () => {
    expect(updateSegments([], "Hello", "Hello world", 10, false)).toEqual([]);
  });

  it("keeps segments untouched when the text is unchanged", () => {
    const segments = [{ start: 0, end: 3, at: 1 }];
    expect(updateSegments(segments, "abc", "abc", 5, true)).toBe(segments);
  });
});

describe("fadeLevel", () => {
  it("starts transparent, eases out and ends visible", () => {
    expect(fadeLevel(0, 200)).toBe(0);
    expect(fadeLevel(100, 200)).toBeGreaterThan(fadeLevel(20, 200)!);
    expect(fadeLevel(200, 200)).toBeNull();
    expect(fadeLevel(50, 0)).toBeNull();
  });
});

describe("isHighlightFadeSupported", () => {
  it.each<[string, ApiOptions | null, boolean]>([
    ["no CSS object", null, false],
    ["no CSS.highlights", { highlights: false }, false],
    ["no Highlight constructor", { highlightCtor: false }, false],
    ["no color-mix()", { colorMix: false }, false],
    ["no ::highlight() selector", { selector: false }, false],
    ["everything available", {}, true],
  ])("%s", (_, options, expected) => {
    setCSS(undefined);
    scope.Highlight = undefined;
    if (options) installApi(options);
    expect(isHighlightFadeSupported()).toBe(expected);
  });

  it("treats a throwing CSS.supports as unsupported", () => {
    installApi();
    const css = scope.CSS;
    if (!css) throw new Error("API not installed");
    css.supports = () => {
      throw new Error("boom");
    };
    expect(isHighlightFadeSupported()).toBe(false);
  });
});

describe("XMarkdown highlight fade", () => {
  it("is opt-in: the default engine keeps the DOM fade even when supported", () => {
    installApi();
    const { element } = render({
      content: "Hello",
      streaming: { hasNextChunk: true, enableAnimation: true },
    });
    expect(hasDomFade(element)).toBe(true);
    expect(fadingText()).toBe("");
  });

  it("falls back to the DOM fade when the API is missing", () => {
    setCSS(undefined);
    scope.Highlight = undefined;
    const { element } = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    expect(hasDomFade(element)).toBe(true);
  });

  it("fades text in without wrapping it, and only the newly arrived text", async () => {
    installApi();
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    const element = markdownRoot(wrapper);
    expect(hasDomFade(element)).toBe(false);
    expect(element.querySelector("p")?.innerHTML).toBe("Hello");
    expect(fadingText()).toBe("Hello");
    advance(300);
    expect(fadingText()).toBe("");

    await wrapper.setProps({
      content: "Hello world",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(fadingText()).toBe(" world");
  });

  it("keeps the debug panel out of the fade range", async () => {
    installApi();
    const wrapper = render({
      content: "Hello",
      debug: true,
      streaming: highlightStreaming(true),
    });
    await flush();
    const root = document.querySelector(".x-markdown") as HTMLElement;
    const panel = document.querySelector(".xmd-debug-panel") as HTMLElement;
    expect(panel).not.toBeNull();
    // Rendered next to the root, as upstream does: the engine diffs everything
    // inside the root, so the panel's own labels would fade in with it.
    expect(panel.closest(".x-markdown")).toBeNull();
    expect(root.textContent).toBe("Hello");
    expect(fadingText()).toBe("Hello");
    advance(300);
    expect(fadingText()).toBe("");

    // The panel's own updates (fps/memory, once a second) are not streaming
    // text: only what the root gained may fade in.
    advance(1000);
    await wrapper.setProps({
      content: "Hello world",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(fadingText()).toBe(" world");
  });

  it("does not fade text in again when the markdown structure changes", async () => {
    installApi();
    const wrapper = render({
      content: "Hello wor",
      streaming: highlightStreaming(true),
    });
    await flush();
    advance(300);

    await wrapper.setProps({
      content: "# Hello world",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(markdownRoot(wrapper).querySelector("h1")).not.toBeNull();
    expect(fadingText()).toBe("ld");
  });

  // Under the `dom` engine these re-wrap text that is already on screen in a
  // new <span>, which restarts its fade (links 9 chars, autolinks 11, setext
  // headings 5, bold 3, ordered lists 3, inline code 1).
  it.each([
    ["bold", "Hello **bold text here** and more words after it."],
    ["ordered list", "1. one\n2. two\n3. three"],
    ["link", "See [the docs](https://x.ant.design) for details."],
    ["inline code", "Call `useStreaming()` to start."],
    ["setext heading", "Title\n=====\n\nbody"],
    ["autolink", "Visit https://x.ant.design/docs now."],
  ])(
    "never fades visible text in again while streaming a %s",
    async (_, full) => {
      installApi();
      const streaming = highlightStreaming(true, {
        incompleteMarkdown: "complete",
      });
      const wrapper = render({ content: "", streaming });
      await flush();
      let prev = "";
      for (let i = 1; i <= full.length; i += 1) {
        advance(300);
        await wrapper.setProps({ content: full.slice(0, i), streaming });
        await flush();
        const next = (markdownRoot(wrapper).textContent ?? "").replace(
          /\n/g,
          "",
        );
        // Only the changed middle may fade; the unchanged prefix and suffix
        // never do.
        let prefix = 0;
        while (
          prefix < Math.min(prev.length, next.length) &&
          prev[prefix] === next[prefix]
        ) {
          prefix += 1;
        }
        let suffix = 0;
        while (
          suffix < Math.min(prev.length, next.length) - prefix &&
          prev[prev.length - 1 - suffix] === next[next.length - 1 - suffix]
        ) {
          suffix += 1;
        }
        expect(fadingText().length).toBeLessThanOrEqual(
          next.length - prefix - suffix,
        );
        prev = next;
      }
    },
  );

  it("registers one colour rule per opacity level, behind selection", async () => {
    installApi();
    render({ content: "Hello", streaming: highlightStreaming(true) });
    await flush();
    expect(insertedRules).toHaveLength(12);
    expect(insertedRules[0]).toMatch(
      /^::highlight\(x-md-fade-0-0\) \{ color: color-mix\(in srgb, .+ 0%, transparent\); \}$/,
    );
    expect(
      [...registry.values()].every(highlight => highlight.priority === -1),
    ).toBe(true);
  });

  it("releases the registrations and the style once the last instance unmounts", async () => {
    installApi();
    const first = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    const second = render({
      content: "World",
      streaming: highlightStreaming(true),
    });
    await flush();
    await first.setProps({
      content: "Hello there",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(registry.size).toBeGreaterThan(0);
    expect(
      document.head.querySelectorAll("style[data-x-markdown-fade]"),
    ).toHaveLength(1);

    first.unmount();
    await flush();
    // Another instance still needs them.
    expect(registry.size).toBeGreaterThan(0);
    expect(
      document.head.querySelectorAll("style[data-x-markdown-fade]"),
    ).toHaveLength(1);

    second.unmount();
    await flush();
    expect(registry.size).toBe(0);
    expect(
      document.head.querySelectorAll("style[data-x-markdown-fade]"),
    ).toHaveLength(0);
    wrappers = wrappers.filter(
      wrapper => wrapper !== first && wrapper !== second,
    );

    // A later instance re-creates them on demand.
    insertedRules = [];
    render({
      content: "Again",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(insertedRules).toHaveLength(12);
    expect(fadingText()).toBe("Again");
    expect(
      document.head.querySelectorAll("style[data-x-markdown-fade]"),
    ).toHaveLength(1);
  });

  it("keeps text fully visible when there is no computed colour", async () => {
    installApi();
    vi.mocked(window.getComputedStyle).mockReturnValue({
      color: "",
    } as unknown as CSSStyleDeclaration);
    render({ content: "Hello", streaming: highlightStreaming(true) });
    await flush();
    expect(insertedRules).toHaveLength(0);
    expect(fadingText()).toBe("");
  });

  it("keeps text fully visible when the browser rejects the colour rule", async () => {
    installApi({ acceptRules: false });
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(markdownRoot(wrapper).textContent?.trim()).toBe("Hello");
    expect(fadingText()).toBe("");
  });

  it("stops fading new text once the stream ends", async () => {
    installApi();
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    advance(300);

    await wrapper.setProps({
      content: "Hello world",
      streaming: highlightStreaming(false),
    });
    await flush();
    expect(fadingText()).toBe("");
  });

  it("does not fade when the user prefers reduced motion", async () => {
    installApi();
    scope.matchMedia = vi.fn().mockReturnValue({ matches: true });
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(hasDomFade(markdownRoot(wrapper))).toBe(false);
    expect(fadingText()).toBe("");
    delete scope.matchMedia;
  });

  it("falls back to the DOM fade when painting fails at runtime", async () => {
    installApi();
    MockHighlight.failOnAdd = true;
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(markdownRoot(wrapper).textContent?.trim()).toBe("Hello");

    await wrapper.setProps({
      content: "Hello world",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(hasDomFade(markdownRoot(wrapper))).toBe(true);
    expect(markdownRoot(wrapper).textContent?.trim()).toBe("Hello world");
  });

  it("takes over text already shown by the DOM engine without fading it again", async () => {
    installApi();
    const dom: StreamingOption = { hasNextChunk: true, enableAnimation: true };
    const wrapper = render({ content: "Hello", streaming: dom });
    expect(hasDomFade(markdownRoot(wrapper))).toBe(true);

    await wrapper.setProps({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(hasDomFade(markdownRoot(wrapper))).toBe(false);
    expect(fadingText()).toBe("");

    await wrapper.setProps({
      content: "Hello world",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(fadingText()).toBe(" world");
  });

  it("takes over server-rendered text after hydration without fading it again", async () => {
    const content = ref("Hello");
    const App = defineComponent({
      name: "HighlightFadeHydrationApp",
      setup: () => () =>
        h(XMarkdown, {
          content: content.value,
          streaming: highlightStreaming(true),
        }),
    });
    // Server rendering happens where the API is missing, so the markup carries
    // the DOM fade; the client switches to the highlight engine after
    // hydration.
    setCSS(undefined);
    scope.Highlight = undefined;
    const container = document.createElement("div");
    container.innerHTML = await renderToString(createSSRApp(App));
    expect(hasDomFade(container)).toBe(true);
    document.body.appendChild(container);

    installApi();
    // Server and client share this module here (they are separate processes in
    // production), so the server's cached "unsupported" verdict must be
    // dropped before the client mounts.
    resetHighlightFadeForTest();
    const app = createSSRApp(App);
    app.mount(container);
    await flush();
    expect(hasDomFade(container)).toBe(false);
    expect(fadingText()).toBe("");

    content.value = "Hello world";
    await flush();
    expect(fadingText()).toBe(" world");

    app.unmount();
    container.remove();
  });

  it("does not fade text shown before the stream starts", async () => {
    installApi();
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(false),
    });
    await flush();
    expect(fadingText()).toBe("");

    await wrapper.setProps({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(fadingText()).toBe("");

    await wrapper.setProps({
      content: "Hello world",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(fadingText()).toBe(" world");
  });

  it("does not fade text shown while stopped, before the first stream or after one", async () => {
    installApi();
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(false),
    });
    await wrapper.setProps({
      content: "Hello there",
      streaming: highlightStreaming(false),
    });
    await flush();
    await wrapper.setProps({
      content: "Hello there",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(fadingText()).toBe("");

    advance(300);
    await wrapper.setProps({
      content: "Hello there",
      streaming: highlightStreaming(false),
    });
    // Let the controller be released after the fade duration.
    vi.advanceTimersByTime(250);
    await wrapper.setProps({
      content: "Hello there again",
      streaming: highlightStreaming(false),
    });
    await flush();
    await wrapper.setProps({
      content: "Hello there again",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(fadingText()).toBe("");
  });

  it("fades only what changed when a finished stream resumes", async () => {
    installApi();
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    advance(300);
    await wrapper.setProps({
      content: "Hello",
      streaming: highlightStreaming(false),
    });
    // Let the controller be released after the fade duration.
    vi.advanceTimersByTime(250);

    await wrapper.setProps({
      content: "Hello world",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(fadingText()).toBe(" world");
  });

  it("keeps requesting frames until the fade has finished", async () => {
    installApi();
    render({ content: "Hello", streaming: highlightStreaming(true) });
    await flush();
    advance(50);
    expect(fadingText()).toBe("Hello");
    expect(frames).toHaveLength(1);
    advance(300);
    expect(fadingText()).toBe("");
    expect(frames).toHaveLength(0);
  });

  it("cancels the scheduled frame and falls back when painting fails mid-fade", async () => {
    installApi();
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(frames).toHaveLength(1);
    MockHighlight.failOnAdd = true;
    await wrapper.setProps({
      content: "Hello world",
      streaming: highlightStreaming(true),
    });
    await flush();
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
    expect(hasDomFade(markdownRoot(wrapper))).toBe(true);
    expect(markdownRoot(wrapper).textContent?.trim()).toBe("Hello world");
  });

  it("reuses the controller when the stream resumes before it is released", async () => {
    installApi();
    const wrapper = render({
      content: "Hello",
      streaming: highlightStreaming(true),
    });
    await flush();
    advance(300);
    await wrapper.setProps({
      content: "Hello",
      streaming: highlightStreaming(false),
    });
    await flush();
    await wrapper.setProps({
      content: "Hello world",
      streaming: {
        ...highlightStreaming(true),
        animationConfig: { engine: "highlight", fadeDuration: 400 },
      },
    });
    await flush();
    expect(fadingText()).toBe(" world");
  });

  it("fades normally when matchMedia throws", async () => {
    installApi();
    scope.matchMedia = () => {
      throw new Error("no media queries");
    };
    render({ content: "Hello", streaming: highlightStreaming(true) });
    await flush();
    expect(fadingText()).toBe("Hello");
    delete scope.matchMedia;
  });

  it("shows the text without a fade when the controller cannot start", async () => {
    installApi();
    const savedObserver = window.MutationObserver;
    Object.defineProperty(window, "MutationObserver", {
      configurable: true,
      writable: true,
      value: class {
        constructor() {
          throw new Error("no MutationObserver");
        }
      },
    });
    try {
      const wrapper = render({
        content: "Hello",
        streaming: highlightStreaming(true),
      });
      await flush();
      expect(markdownRoot(wrapper).textContent?.trim()).toBe("Hello");
      expect(fadingText()).toBe("");
    } finally {
      window.MutationObserver = savedObserver;
    }
  });

  it("renders the DOM fade on the server so hydration matches", async () => {
    // The server has no `window`, so it cannot detect the API and its markup
    // must stay the DOM-fade one; the missing API reproduces that here.
    setCSS(undefined);
    scope.Highlight = undefined;
    const html = await renderToString(
      createSSRApp({
        render: () =>
          h(XMarkdown, {
            content: "Hello",
            streaming: highlightStreaming(true),
          }),
      }),
    );
    expect(html).toContain("x-markdown-fade-in");
  });
});
