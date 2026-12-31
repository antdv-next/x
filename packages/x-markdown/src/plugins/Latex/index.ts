import type { TokenizerAndRendererExtension } from "marked";

import katex, { type KatexOptions } from "katex";
import "katex/dist/katex.min.css";

const inlineDollarRule = /^(\${1,2})((?:\\.|[^\\$]){1,10000}?)\1/;
const inlineRuleNonStandard =
  /^(?:\\\(([\s\S]{1,10000}?)\\\)|\\\[((?:\\.|[^\\]){1,10000}?)\\\])/;
const blockRule =
  /^(\${1,2})\n([\s\S]{1,10000}?)\n\1(?:\s*(?:\n|$))|^\\\[((?:\\.|[^\\]){1,10000}?)\\\]/;

export type LatexOption = {
  katexOptions?: KatexOptions;
  replaceAlignStart?: boolean;
};

type Token = {
  text: string;
  displayMode: boolean;
  isBlock?: boolean;
};

type Render = (token: Token) => string;

type ILevel = "inline" | "block";

// fix katex not support align*: https://github.com/KaTeX/KaTeX/issues/1007
function replaceAlign(text: string) {
  return text ? text.replace(/\{align\*\}/g, "{aligned}") : text;
}

// Follow Pandoc's single-dollar delimiter rules to avoid parsing currency as math.
// Double-dollar ($$) delimiters are unambiguous and exempt from the spacing rules.
function isValidInlineDollarMatch(match: RegExpMatchArray, src: string) {
  const [, delimiter, text] = match;
  if (delimiter === "$$") return true;

  return !/^\s|\s$/.test(text) && !/^\d/.test(src.slice(match[0].length));
}

const KATEX_CACHE_MAX = 256;

function createRenderer(
  options: KatexOptions,
  newlineAfter: boolean,
  cache?: Map<string, string>,
) {
  const suffix = newlineAfter ? "\n" : "";
  return (token: Token) => {
    if (cache) {
      const key = `${token.displayMode ? 1 : 0}\0${token.text}`;
      const cached = cache.get(key);
      if (cached !== undefined) {
        return cached;
      }
      const rendered =
        katex.renderToString(token.text, {
          ...options,
          displayMode: token.displayMode,
        }) + suffix;
      if (cache.size >= KATEX_CACHE_MAX) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(key, rendered);
      return rendered;
    }
    return (
      katex.renderToString(token.text, {
        ...options,
        displayMode: token.displayMode,
      }) + suffix
    );
  };
}

function inlineKatex(renderer: Render, replaceAlignStart: boolean) {
  return {
    name: "inlineKatex",
    level: "inline" as ILevel,
    start(src: string) {
      const dollarIndex = src.indexOf("$");
      if (dollarIndex === 0) return 0;

      let best = dollarIndex;
      const parenIndex = src.indexOf("\\(");
      if (parenIndex !== -1 && (best === -1 || parenIndex < best)) {
        best = parenIndex;
      }
      const bracketIndex = src.indexOf("\\[");
      if (bracketIndex !== -1 && (best === -1 || bracketIndex < best)) {
        best = bracketIndex;
      }
      return best === -1 ? undefined : best;
    },
    tokenizer(src: string) {
      const first = src[0];
      let dollarMatch: RegExpMatchArray | null = null;
      let nonStandardMatch: RegExpMatchArray | null = null;

      if (first === "$") {
        dollarMatch = src.match(inlineDollarRule);
        if (dollarMatch && !isValidInlineDollarMatch(dollarMatch, src)) return;
      } else if (first === "\\") {
        nonStandardMatch = src.match(inlineRuleNonStandard);
      } else {
        return;
      }

      const match = dollarMatch || nonStandardMatch;
      if (!match) return;

      const rawText =
        dollarMatch?.[2] ||
        nonStandardMatch?.[1] ||
        nonStandardMatch?.[2] ||
        "";
      const text = replaceAlignStart
        ? replaceAlign(rawText.trim())
        : rawText.trim();

      // A `\[...\]` run whose content spans a newline is a block-level formula
      // rendered inside inline flow; the newline test must happen before trim.
      const isBracketSyntax = nonStandardMatch?.[2] !== undefined;
      const hasNewline = rawText.includes("\n");

      return {
        type: "inlineKatex",
        raw: match[0],
        text,
        displayMode: true,
        isBlock: isBracketSyntax && hasNewline,
      };
    },
    renderer: (token: Token) => {
      const html = renderer(token);
      return token.isBlock
        ? `<span class="block-katex">${html}</span>`
        : `<span class="inline-katex">${html}</span>`;
    },
  };
}

function blockKatex(renderer: Render, replaceAlignStart: boolean) {
  return {
    name: "blockKatex",
    level: "block" as ILevel,
    tokenizer(src: string) {
      const first = src[0];
      if (first !== "$" && first !== "\\") return;
      const match = src.match(blockRule);
      if (match) {
        const raw = match[2] || match[3].trim();
        const text = replaceAlignStart ? replaceAlign(raw) : raw;
        return {
          type: "blockKatex",
          raw: match[0],
          text,
          displayMode: true,
        };
      }
    },
    renderer,
  };
}

const Latex = (options?: LatexOption): TokenizerAndRendererExtension[] => {
  const { replaceAlignStart = true, katexOptions: customKatexOptions } =
    options || {};

  const katexOptions = {
    output: "html" as const,
    throwOnError: false,
    ...customKatexOptions,
  };

  // KaTeX `\gdef` can mutate a caller-supplied `macros` object across formulas,
  // so only enable cross-render caching when no `macros` map is passed.
  const cache = customKatexOptions?.macros
    ? undefined
    : new Map<string, string>();

  const inlineRenderer = createRenderer(katexOptions, true, cache);
  const blockRenderer = createRenderer(katexOptions, true, cache);
  return [
    inlineKatex(inlineRenderer, replaceAlignStart),
    blockKatex(blockRenderer, replaceAlignStart),
  ];
};

export default Latex;
