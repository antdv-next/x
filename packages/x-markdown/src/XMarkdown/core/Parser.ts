import type { MarkedExtension, Token, Tokens } from "marked";

import { linkifyit } from "linkify-it";
import { Marked, Tokenizer } from "marked";
import markedCjkFriendly from "marked-cjk-friendly";

import type { MarkedConfig, ParserOptions } from "../interface";

type Tokenize = (
  this: { lexer: object },
  src: string,
  maskedSrc: string,
  prevChar?: string,
) => unknown;

// The CJK set of marked-cjk-friendly 0.1.3, which the package does not export.
const CJK =
  /[\u1100-\u11ff\u20a9\u2329-\u232a\u2630-\u2637\u268a-\u268f\u2e80-\u2e99\u2e9b-\u2ef3\u2f00-\u2fd5\u2ff0-\u303e\u3041-\u3096\u3099-\u30ff\u3105-\u312f\u3131-\u318e\u3190-\u31e5\u31ef-\u321e\u3220-\u3247\u3250-\ua48c\ua490-\ua4c6\ua960-\ua97c\uac00-\ud7a3\ud7b0-\ud7c6\ud7cb-\ud7fb\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe52\ufe54-\ufe66\ufe68-\ufe6b\uff01-\uffbe\uffc2-\uffc7\uffca-\uffcf\uffd2-\uffd7\uffda-\uffdc\uffe0-\uffe6\uffe8-\uffee\u{16fe0}-\u{16fe4}\u{16ff0}-\u{16ff6}\u{17000}-\u{18cda}\u{18cff}-\u{18d20}\u{18d80}-\u{18df2}\u{18e00}-\u{19191}\u{191a0}-\u{191d2}\u{1aff0}-\u{1aff3}\u{1aff5}-\u{1affb}\u{1affd}-\u{1affe}\u{1b000}-\u{1b128}\u{1b132}\u{1b150}-\u{1b152}\u{1b155}\u{1b164}-\u{1b168}\u{1b170}-\u{1b2fb}\u{1d300}-\u{1d356}\u{1d360}-\u{1d376}\u{1f1ae}\u{1f200}\u{1f202}\u{1f210}-\u{1f219}\u{1f21b}-\u{1f22e}\u{1f230}-\u{1f231}\u{1f237}\u{1f23b}\u{1f240}-\u{1f248}\u{1f260}-\u{1f265}\u{1f7da}\u{20000}-\u{3fffd}]/u;

const isVariationSelector = (text: string, i: number) => {
  const code = text.charCodeAt(i);
  return code >= 0xfe00 && code <= 0xfe0f;
};
const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/** The code point ending at `end`, looking past a variation selector like the extension does. */
const codePointBefore = (text: string, end: number) => {
  let i = end - 1;
  if (isVariationSelector(text, i)) i -= 1;
  else if (
    text.charCodeAt(i - 1) === 0xdb40 &&
    text.charCodeAt(i) >= 0xdd00 &&
    text.charCodeAt(i) <= 0xddef
  ) {
    i -= 2;
  }
  if (i < 0) return undefined;
  if (isLow(text.charCodeAt(i)) && isHigh(text.charCodeAt(i - 1))) {
    return text.codePointAt(i - 1);
  }
  return text.charCodeAt(i);
};

const isCjk = (codePoint?: number) =>
  codePoint !== undefined && CJK.test(String.fromCodePoint(codePoint));

/** Whether a CJK character sits next to one of the token's delimiter runs. */
const touchesCjk = (
  raw: string,
  src: string,
  maskedSrc: string,
  prevChar: string,
) => {
  const open = /^[*_~]+/.exec(raw)?.[0].length ?? 0;
  const close = /[*_~]+$/.exec(raw)?.[0].length ?? 0;
  // marked passes `prevChar` as one UTF-16 unit; recover the whole code point from `maskedSrc`.
  const start = maskedSrc.length - src.length;
  return [
    start > 0 ? codePointBefore(maskedSrc, start) : prevChar.codePointAt(0),
    raw.codePointAt(open),
    codePointBefore(raw, raw.length - close),
    src.codePointAt(raw.length),
  ].some(isCjk);
};

const escapeReplacements: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const ATTRIBUTE_ENTITY_RE = /&(?!(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|\w+);)/g;
const CJK_WRAPPER_TRAILING_PUNCTUATION = /^[，。！？；：、]/u;
const CJK_PUNCTUATION =
  /[\u2014\u2026\u2018\u2019\u201c\u201d\u3001-\u303f\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]/u;
const ASCII_URL = /^[\x20-\x7e]+$/;
const cjkLinkifier = linkifyit({ fuzzyLink: true, fuzzyEmail: true });

export function escapeHtml(html: string): string {
  if (/[&<>"']/.test(html)) {
    return html.replace(/[&<>"']/g, ch => escapeReplacements[ch] || ch);
  }
  return html;
}

function escapeMarkdownAttribute(value: string): string {
  return value
    .replace(ATTRIBUTE_ENTITY_RE, "&amp;")
    .replace(/["<>]/g, ch => escapeReplacements[ch]);
}

/**
 * 不再猜测一般裸链接的结尾：`/路径，详情` 既可能是完整路径，也可能是正文。
 * `new URL()` 只能验证候选地址，不能判断作者意图；按标点继续细分会误截合法的
 * 域名、路径或查询串。仅识别 `（URL），正文` 这类外层配对，其余沿用 marked。
 * 需要明确边界时，生成 `[链接文字](URL)`。详见 `memory/x-markdown.md`。
 */
function trimCjkAutolinkWrapper(token: Tokens.Link, src: string): Tokens.Link {
  let depth = 1;
  for (let index = 0; index < token.raw.length; index += 1) {
    if (token.raw[index] === "（") {
      depth += 1;
    } else if (token.raw[index] === "）" && --depth === 0) {
      if (!CJK_WRAPPER_TRAILING_PUNCTUATION.test(src.charAt(index + 1))) break;

      const raw = token.raw.slice(0, index);
      const href = token.href.slice(
        0,
        token.href.length - token.raw.length + index,
      );
      try {
        new URL(href);
      } catch {
        break;
      }

      return {
        ...token,
        raw,
        text: raw,
        href,
        tokens: [{ type: "text", raw, text: raw }],
      };
    }
  }
  return token;
}

/**
 * linkify-it ends bare links at Unicode punctuation and understands balanced
 * ASCII brackets. Use it only to shorten a token marked would otherwise carry
 * into prose, and only when the shorter prefix is an ASCII URL with a path: a
 * raw CJK punctuation cannot belong to an ASCII URL, while a URL that already
 * contains CJK (`/路径（详情）`) may legitimately include it. Authority-only URLs
 * stay with marked so `https://docs【测试】.example.com` is not cut at the host
 * bracket.
 */
function trimCjkAutolinkBoundary(token: Tokens.Link): Tokens.Link {
  // `matchAtStart` is schema-only; fuzzy `www.` links need `match` + index 0.
  // `token.raw` is a prefix of the source, so matching it (rather than the
  // whole remaining inline source) is equivalent here and keeps this O(N)
  // instead of rescanning the rest of the paragraph for every url token.
  const [match] = cjkLinkifier.match(token.raw) ?? [];
  if (!match || match.index !== 0 || match.lastIndex >= token.raw.length) {
    return token;
  }
  if (!CJK_PUNCTUATION.test(token.raw.charAt(match.lastIndex))) return token;

  const raw = token.raw.slice(0, match.lastIndex);
  if (!ASCII_URL.test(raw)) return token;

  const schemeEnd = raw.indexOf("://");
  const authorityStart = schemeEnd === -1 ? 0 : schemeEnd + 3;
  if (raw.indexOf("/", authorityStart) === -1) return token;

  return {
    ...token,
    raw,
    text: raw,
    href: token.href.slice(
      0,
      token.href.length - token.raw.length + raw.length,
    ),
    tokens: [{ type: "text", raw, text: raw }],
  };
}

export class Parser {
  private static readonly COMPLETE_FENCED_CODE =
    /^ {0,3}(`{3,}|~{3,})([\s\S]*?)\n {0,3}\1[ \n\t]*$/;

  private options: Required<ParserOptions>;
  private markdownInstance: Marked;
  private injectTail = false;
  private codeBlockStates: Array<"loading" | "done"> = [];
  private codeBlockStateIndex = 0;

  constructor(options: ParserOptions = {}) {
    this.options = {
      openLinksInNewTab: options.openLinksInNewTab ?? true,
      paragraphTag: options.paragraphTag ?? "p",
      injectTail: options.injectTail ?? false,
      protectCustomTags: options.protectCustomTags ?? true,
      escapeRawHtml: options.escapeRawHtml ?? false,
      cjkFriendly: options.cjkFriendly ?? true,
      config: {
        gfm: true,
        ...options.config,
      },
      components: options.components ?? {},
      streamStatus: options.streamStatus ?? "done",
      codeBlockStatus: options.codeBlockStatus ?? {},
    };

    this.markdownInstance = this.createMarkedInstance();
  }

  private createMarkedInstance(): Marked {
    const instance = new Marked();
    const bareAutolinks = new WeakSet<Tokens.Link>();
    // 先挂载内置扩展（CJK 裸链接截断、CJK 友好强调），再应用用户的 `options.config`，
    // 确保用户自定义的 `config.tokenizer`（如 `url`、`emStrong`）始终优先被调用，
    // 只有在返回 `false` 时才回退到这里。
    this.configureBareAutolinks(instance, bareAutolinks);
    this.configureCjkFriendly(instance);
    instance.use(this.options.config);
    this.configureRenderers(instance, bareAutolinks);
    return instance;
  }

  /**
   * CommonMark only lets `**` / `*` / `~~` close when the side facing the outer
   * text is whitespace or punctuation, so `**重点：**请注意` stays literal and
   * flickers between bold and `**` while streaming. marked-cjk-friendly treats
   * CJK characters like punctuation for that check; ASCII-only input is parsed
   * exactly as before. Its tokenizers mirror marked internals, so every failure
   * degrades to marked's own behaviour: if the factory throws, no override is
   * registered; if a tokenizer throws, it returns `false`, which makes marked
   * fall back to its built-in tokenizer.
   */
  private configureCjkFriendly(instance: Marked) {
    if (this.options.cjkFriendly === false) return;

    let tokenizer: Record<string, Tokenize> | undefined;
    try {
      tokenizer = markedCjkFriendly().tokenizer as
        | Record<string, Tokenize>
        | undefined;
    } catch {
      return;
    }
    if (!tokenizer) return;

    const safeTokenizer: Record<string, Tokenize> = {};
    for (const name of Object.keys(tokenizer)) {
      const tokenize = tokenizer[name];
      // Probe the extension with child parsing stubbed out, so only the delimiter decision is
      // made. The extension wins only when a CJK character touches a delimiter run, and only
      // then are its children parsed; otherwise marked handles it. Text without CJK stays
      // identical to marked (the extension's own `del` disagrees with GFM on e.g. `~.~*` and
      // `~*~é`), `pedantic` keeps working (marked's pedantic rules short-circuit the extension's
      // `emStrongLDelim`/`delLDelim`), and no subtree is parsed twice. marked's built-in
      // tokenizer is deliberately not probed here: on long CJK paragraphs where marked cannot
      // close a delimiter, probing it rescans the remainder of the paragraph on every marker
      // and makes parsing quadratic (see `memory/x-markdown.md`).
      safeTokenizer[name] = function (
        this: { lexer: object },
        src: string,
        maskedSrc: string,
        prevChar = "",
      ) {
        try {
          const lexer = this.lexer;
          let mine: { type?: unknown; raw?: unknown } | undefined;
          this.lexer = Object.create(lexer, {
            inlineTokens: { value: () => [] },
          });
          try {
            mine = tokenize.call(this, src, maskedSrc, prevChar) as typeof mine;
          } finally {
            this.lexer = lexer;
          }
          if (!mine || typeof mine.raw !== "string") return false;
          if (!touchesCjk(mine.raw, src, maskedSrc, prevChar)) return false;
          return tokenize.call(this, src, maskedSrc, prevChar);
        } catch {
          return false;
        }
      };
    }
    instance.use({ tokenizer: safeTokenizer } as MarkedExtension);
  }

  private updateMarkedConfig(config: MarkedConfig): void {
    this.options.config = {
      ...this.options.config,
      ...config,
    };
    this.markdownInstance = this.createMarkedInstance();
  }

  /**
   * `url()` 只看到 URL 开头的剩余输入。行内扩展提供同一次分词的左侧文本，
   * 但不消费输入：仅 `（URL），正文` 这类外层配对形式改动 marked 的裸链接。
   */
  private configureBareAutolinks(
    instance: Marked,
    bareAutolinks: WeakSet<Tokens.Link>,
  ) {
    const wrappedSources = new WeakMap<Tokenizer["lexer"], string>();
    instance.use({
      extensions: [
        {
          name: "cjkAutolinkContext",
          level: "inline",
          tokenizer(src, tokens) {
            const previous = tokens.at(-1);
            if (previous?.type === "text" && previous.raw.endsWith("（")) {
              wrappedSources.set(this.lexer, src);
            } else {
              wrappedSources.delete(this.lexer);
            }
            return undefined;
          },
        },
      ],
      tokenizer: {
        url(src) {
          const token = Tokenizer.prototype.url.call(this, src);
          if (!token) return undefined;

          // 外层全角配对命中时，作者已用括号声明了边界：配对内的内容整体属于
          // URL，不再交给 linkify 截断（否则 `（…/a，b），继续` 会被二次截成 `…/a`）。
          const wrapped =
            wrappedSources.get(this.lexer) === src
              ? trimCjkAutolinkWrapper(token, src)
              : token;
          const link =
            wrapped === token ? trimCjkAutolinkBoundary(token) : wrapped;
          bareAutolinks.add(link);
          return link;
        },
      },
    });
  }

  private configureRenderers(
    instance: Marked,
    bareAutolinks: WeakSet<Tokens.Link>,
  ) {
    const options = this.options;
    const consumeCodeBlockState = (lang: string): "loading" | "done" =>
      this.consumeCodeBlockState(lang);
    // 自定义渲染器在解析时会被绑定到 marked 内部 Renderer 实例（其 `parser`
    // 字段指向当前 marked Parser），行内 token 需通过该实例解析
    const markedParseInline = (
      renderer: unknown,
      tokens: Tokens.Generic[] | undefined,
    ): string => {
      const parser = (
        renderer as {
          parser?: { parseInline: (t: Tokens.Generic[]) => string };
        }
      ).parser;
      return parser ? parser.parseInline(tokens ?? []) : "";
    };

    instance.use({
      renderer: {
        // marked v13 起渲染器统一改收 token 对象（v14 移除旧的多参签名）；
        // 方法简写保证 `this` 指向 marked 内部 Renderer 实例
        html(token: Tokens.HTML | Tokens.Tag): string {
          if (options.escapeRawHtml) {
            return escapeHtml(token.text);
          }
          return token.text;
        },

        link(token: Tokens.Link): string {
          const bare = bareAutolinks.has(token);
          const href = bare
            ? escapeHtml(token.href)
            : escapeMarkdownAttribute(token.href);
          const titleAttr = token.title
            ? ` title="${escapeMarkdownAttribute(token.title)}"`
            : "";
          const targetAttr = options.openLinksInNewTab
            ? ` target="_blank" rel="noopener noreferrer"`
            : "";
          const text = bare
            ? escapeHtml(token.text)
            : markedParseInline(this, token.tokens);
          return `<a href="${href}"${titleAttr}${targetAttr}>${text}</a>`;
        },

        paragraph(token: Tokens.Paragraph): string {
          const text = markedParseInline(this, token.tokens);
          if (options.paragraphTag === "p") {
            return `<p>${text}</p>`;
          }
          return `<${options.paragraphTag}>${text}</${options.paragraphTag}>`;
        },

        code(token: Tokens.Code): string {
          const lang = token.lang || "";
          const langAttr = lang ? ` data-lang="${lang}"` : "";
          const blockAttr = ' data-block="true"';
          const state = consumeCodeBlockState(lang);
          const stateAttr = ` data-state="${state}"`;
          return `<pre><code class="language-${lang}"${langAttr}${blockAttr}${stateAttr}>${escapeHtml(token.text)}</code></pre>`;
        },
      },
    });
  }

  private prepareCodeBlockStates(markdown: string): void {
    this.codeBlockStates = [];
    this.codeBlockStateIndex = 0;

    const tokens = this.markdownInstance.lexer(markdown) as unknown[];

    const walkTokens = (nodes: unknown[]): void => {
      for (const node of nodes) {
        if (!node || typeof node !== "object") {
          continue;
        }

        const token = node as Record<string, unknown>;
        if (token.type === "code") {
          const lang = typeof token.lang === "string" ? token.lang : "";
          const codeBlockStyle =
            typeof token.codeBlockStyle === "string"
              ? token.codeBlockStyle
              : "";
          const raw = typeof token.raw === "string" ? token.raw : "";

          const inferredState: "loading" | "done" =
            codeBlockStyle === "indented" ||
            Parser.COMPLETE_FENCED_CODE.test(raw)
              ? "done"
              : "loading";

          this.codeBlockStates.push(
            this.options.codeBlockStatus[lang] ?? inferredState,
          );
        }

        const childTokens = token.tokens;
        if (Array.isArray(childTokens)) {
          walkTokens(childTokens);
        }

        const items = token.items;
        if (Array.isArray(items)) {
          for (const item of items) {
            if (!item || typeof item !== "object") {
              continue;
            }

            const itemTokens = (item as Record<string, unknown>).tokens;
            if (Array.isArray(itemTokens)) {
              walkTokens(itemTokens);
            }
          }
        }
      }
    };

    walkTokens(tokens);
  }

  private consumeCodeBlockState(lang: string): "loading" | "done" {
    const nextState = this.codeBlockStates[this.codeBlockStateIndex];
    this.codeBlockStateIndex += 1;
    return nextState ?? this.getCodeBlockState(lang);
  }

  private getCodeBlockState(lang: string): "loading" | "done" {
    return this.options.codeBlockStatus[lang] ?? this.options.streamStatus;
  }

  /**
   * Block-lex `markdown` with the same marked configuration this parser
   * renders with **and the same preprocessing** — the streaming section
   * splitter uses it to decide whether a `#` line really starts a new
   * top-level block, so the splitter and the renderer can never disagree.
   * Lexing the raw source instead would ask the two about different documents:
   * `protectCustomTags` deletes whole regions the renderer never sees, and
   * `escapeRawHtml` turns tags into text, either of which moves a heading or a
   * definition across a boundary. `config.extensions` (the bundled LaTeX
   * plugin's `$$` rule) come along through `markdownInstance`.
   */
  lex(markdown: string): readonly Token[] {
    return this.markdownInstance.lexer(this.preprocess(markdown));
  }

  parse(markdown: string, parseOptions?: { injectTail?: boolean }): string {
    this.injectTail = parseOptions?.injectTail ?? false;

    const processed = this.preprocess(markdown);

    this.prepareCodeBlockStates(processed);
    const html = this.markedParse(processed);

    if (this.injectTail) {
      return this.injectTailMarker(html);
    }

    return html;
  }

  /** Everything `parse` does to the source before marked sees it. */
  private preprocess(markdown: string): string {
    let processed = markdown;

    if (this.options.protectCustomTags) {
      processed = this.protectCustomTags(processed);
    }

    if (this.options.escapeRawHtml) {
      processed = this.escapeRawHtml(processed);
    }

    return processed;
  }

  private markedParse(markdown: string): string {
    return this.markdownInstance.parse(markdown) as string;
  }

  private protectCustomTags(markdown: string): string {
    const customTagPattern =
      /<[A-Z][a-zA-Z0-9]*[^>]*>[\s\S]*?<\/[A-Z][a-zA-Z0-9]*>/g;

    let result = markdown;
    let placeholderIndex = 0;

    result = result.replace(customTagPattern, () => {
      const placeholder = `__CUSTOM_TAG_${placeholderIndex}__`;
      placeholderIndex++;
      return placeholder;
    });

    return result;
  }

  private escapeRawHtml(markdown: string): string {
    const htmlTagPattern = /<[^>]+>/g;
    return markdown.replace(htmlTagPattern, match => {
      return escapeHtml(match);
    });
  }

  private injectTailMarker(html: string): string {
    const tailMarker = "<xmd-tail></xmd-tail>";

    if (html.includes(tailMarker)) {
      return html;
    }

    if (typeof document === "undefined") {
      return this.injectTailMarkerWithoutDom(html, tailMarker);
    }

    const container = document.createElement("div");
    container.innerHTML = html;

    const findLastMeaningfulNode = (root: Node): Node | null => {
      const children = Array.from(root.childNodes);
      for (let i = children.length - 1; i >= 0; i--) {
        const node = children[i];
        if (node.nodeType === Node.TEXT_NODE) {
          if ((node.textContent || "").trim()) {
            return node;
          }
          continue;
        }

        if (node.nodeType !== Node.ELEMENT_NODE) {
          continue;
        }

        const nested = findLastMeaningfulNode(node);
        if (nested) {
          return nested;
        }

        return node;
      }
      return null;
    };

    const lastMeaningfulNode = findLastMeaningfulNode(container);

    if (!lastMeaningfulNode || lastMeaningfulNode.nodeType !== Node.TEXT_NODE) {
      return html;
    }

    const marker = document.createElement("xmd-tail");
    lastMeaningfulNode.parentNode?.insertBefore(
      marker,
      lastMeaningfulNode.nextSibling,
    );

    return container.innerHTML;
  }

  /**
   * Server fallback for `injectTailMarker`: walks the serialized Markdown HTML
   * without a DOM and inserts the marker after the last non-whitespace text
   * node, matching the browser path (which inserts into the parent after that
   * text node). If the last meaningful node is an element, nothing is inserted.
   */
  private injectTailMarkerWithoutDom(html: string, tailMarker: string): string {
    const length = html.length;
    let index = 0;
    const state: {
      lastKind: "text" | "element" | null;
      insertAt: number;
    } = { lastKind: null, insertAt: -1 };

    const HTML_WHITESPACE_ENTITY =
      /&(?:nbsp|#0*(?:9|10|12|13|32|160)|#x0*(?:9|a|c|d|20|a0));/gi;

    const recordText = (start: number, end: number) => {
      if (
        start < end &&
        html.slice(start, end).replace(HTML_WHITESPACE_ENTITY, " ").trim()
      ) {
        state.lastKind = "text";
        state.insertAt = end;
      }
    };

    while (index < length) {
      const lt = html.indexOf("<", index);
      if (lt === -1) {
        recordText(index, length);
        break;
      }
      recordText(index, lt);

      if (html.startsWith("<!--", lt)) {
        const end = html.indexOf("-->", lt + 4);
        index = end === -1 ? length : end + 3;
        continue;
      }
      if (html.startsWith("<![CDATA[", lt)) {
        const end = html.indexOf("]]>", lt + 9);
        index = end === -1 ? length : end + 3;
        continue;
      }
      if (
        html.startsWith("<!", lt) ||
        html.startsWith("<?", lt) ||
        html.startsWith("</", lt)
      ) {
        const end = html.indexOf(">", lt + 2);
        index = end === -1 ? length : end + 1;
        continue;
      }

      if (lt + 1 >= length || !/[a-zA-Z]/.test(html[lt + 1])) {
        recordText(lt, lt + 1);
        index = lt + 1;
        continue;
      }

      let pos = lt + 1;
      let quote: string | null = null;
      while (pos < length) {
        const ch = html[pos];
        if (quote) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === ">") {
          break;
        }
        pos += 1;
      }
      if (pos >= length) {
        break;
      }

      const tagContent = html.slice(lt + 1, pos);
      const nameMatch = /^([a-zA-Z][^\s/>]*)/.exec(tagContent);
      const tagName = nameMatch ? nameMatch[1].toLowerCase() : "";
      const selfClosing = /\/\s*$/.test(tagContent);
      state.lastKind = "element";
      index = pos + 1;

      if (!selfClosing && (tagName === "script" || tagName === "style")) {
        const closeMatch = new RegExp(`</${tagName}\\s*>`, "i").exec(
          html.slice(index),
        );
        const rawEnd = closeMatch ? index + closeMatch.index : length;
        recordText(index, rawEnd);
        index = closeMatch ? rawEnd + closeMatch[0].length : length;
      }
    }

    if (state.lastKind !== "text" || state.insertAt < 0) {
      return html;
    }
    return (
      html.slice(0, state.insertAt) + tailMarker + html.slice(state.insertAt)
    );
  }

  setOptions(options: Partial<ParserOptions>): void {
    const { config, ...rest } = options;
    const cjkFriendlyChanged =
      "cjkFriendly" in rest && rest.cjkFriendly !== this.options.cjkFriendly;
    Object.assign(this.options, rest);

    if (config) {
      this.updateMarkedConfig(config);
    } else if (cjkFriendlyChanged) {
      this.markdownInstance = this.createMarkedInstance();
    }
  }
}
