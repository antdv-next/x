import DOMPurify, { type Config as DOMPurifyConfig } from "dompurify";
import { h, Fragment, createTextVNode, type Component, type VNode } from "vue";

import type { RendererOptions, ComponentProps } from "../interface";

import AnimationText from "../components/AnimationText.vue";
import {
  detectUnclosedComponentTags,
  getTagInstanceId,
} from "./detectUnclosedComponentTags";
import { sanitizeHtmlToDomForSSR } from "./ssrSanitize";

type AnyDomNode = {
  nodeType: number;
  name?: string;
  tagName?: string;
  data?: string;
  textContent?: string | null;
  attribs?: Record<string, string>;
  attributes?: ArrayLike<{ name: string; value: string }>;
  childNodes?: ArrayLike<unknown>;
  parentNode?: unknown;
  getAttribute?: (name: string) => string | null;
};

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

const nodeTagName = (node: AnyDomNode): string =>
  (node.tagName || node.name || "").toLowerCase();

const nodeText = (node: AnyDomNode): string =>
  typeof node.data === "string" ? node.data : (node.textContent ?? "");

const copyNodeAttributes = (
  node: AnyDomNode,
  target: Record<string, unknown>,
): void => {
  const attrs = node.attributes;
  if (attrs) {
    for (let i = 0; i < attrs.length; i++) {
      const attr = attrs[i];
      target[attr.name] = attr.value;
    }
    return;
  }
  const attribs = node.attribs;
  if (attribs) {
    for (const key in attribs) {
      if (Object.prototype.hasOwnProperty.call(attribs, key)) {
        target[key] = attribs[key];
      }
    }
  }
};

const nodeGetAttribute = (node: AnyDomNode, name: string): string | null => {
  if (typeof node.getAttribute === "function") {
    const value = node.getAttribute(name);
    if (value !== null) {
      return value;
    }
  }
  const attribs = node.attribs;
  if (attribs) {
    if (Object.prototype.hasOwnProperty.call(attribs, name)) {
      return attribs[name];
    }
    const lower = name.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(attribs, lower)) {
      return attribs[lower];
    }
    for (const key in attribs) {
      if (
        Object.prototype.hasOwnProperty.call(attribs, key) &&
        key.toLowerCase() === lower
      ) {
        return attribs[key];
      }
    }
    return null;
  }
  const attrs = node.attributes;
  if (attrs) {
    const lower = name.toLowerCase();
    for (let i = 0; i < attrs.length; i++) {
      if (attrs[i].name.toLowerCase() === lower) {
        return attrs[i].value;
      }
    }
  }
  return null;
};

const DEFAULT_ANIMATION_DURATION = 200;
const NON_WHITESPACE_REGEX = /[^\r\n\s]+/;
const EMPTY_TAG_SET = new Set<string>();
const ALLOWED_ATTRS = [
  "class",
  "style",
  "aria-hidden",
  "aria-label",
  "role",
  "xmlns",
  "encoding",
  "href",
  "src",
  "title",
  "alt",
  "target",
  "rel",
  "data-lang",
  "data-block",
  "data-state",
  "data-raw",
  "data-icon",
  "data-description",
  "icon",
  "description",
];
const MATHML_TAGS = [
  "math",
  "maction",
  "maligngroup",
  "malignmark",
  "menclose",
  "merror",
  "mfenced",
  "mfrac",
  "mglyph",
  "mi",
  "mlabeledtr",
  "mlongdiv",
  "mmultiscripts",
  "mn",
  "mo",
  "mover",
  "mpadded",
  "mphantom",
  "mprescripts",
  "mroot",
  "mrow",
  "ms",
  "mscarries",
  "mscarry",
  "msgroup",
  "msline",
  "mspace",
  "msqrt",
  "msrow",
  "mstack",
  "mstyle",
  "msub",
  "msup",
  "msubsup",
  "mtable",
  "mtd",
  "mtext",
  "mtr",
  "munder",
  "munderover",
  "semantics",
  "annotation",
  "annotation-xml",
] as const;

export class VueRenderer {
  private options: Required<RendererOptions>;
  private cachedComponentNames: string[] | null = null;
  private cachedPurifyConfig: DOMPurifyConfig | null = null;

  constructor(options: RendererOptions = {}) {
    this.options = {
      components: options.components ?? {},
      componentsProps: options.componentsProps ?? {},
      enableAnimation: options.enableAnimation ?? true,
      animateInsideComponents: options.animateInsideComponents ?? false,
      animationConfig: {
        // splitBy / delimiters / maxSentenceChars fall back to the
        // AnimationText component defaults when left undefined.
        ...options.animationConfig,
        fadeDuration:
          options.animationConfig?.fadeDuration ?? DEFAULT_ANIMATION_DURATION,
        easing: options.animationConfig?.easing ?? "ease-in-out",
      },
    };
  }

  render(html: string): VNode {
    if (!html) {
      // Fast path to the zero-node branch below: empty input always
      // sanitizes to nothing, so skip detect + sanitize + parse.
      // Pass an explicit empty children array so Vue's server renderer
      // (`renderVNodeChildren`) does not read `.length` on `null`.
      return h(Fragment, []);
    }
    const componentNames = this.getComponentNames();
    const unclosedTags =
      componentNames.length > 0 && html.includes("<")
        ? detectUnclosedComponentTags(html, componentNames)
        : EMPTY_TAG_SET;
    const purifyConfig = this.purifyConfig();
    const sanitizeFn = (DOMPurify as { sanitize?: unknown }).sanitize;
    const nodes =
      typeof sanitizeFn === "function"
        ? this.parseToVNodes(
            DOMPurify.sanitize(html, purifyConfig),
            unclosedTags,
          )
        : this.buildVNodes(
            sanitizeHtmlToDomForSSR(html, purifyConfig) as AnyDomNode[],
            unclosedTags,
          );
    if (nodes.length === 0) {
      // Matches the upstream renderer, which returns nothing for content that
      // sanitizes down to no nodes. A placeholder *element* here would make an
      // empty incremental Section emit a node the whole-document render does
      // not have, and would survive the end of the stream as a stray element.
      // A childless Fragment contributes no DOM (only invisible anchor text
      // nodes) and keeps the public return type a stable `VNode`.
      // Pass `[]` rather than omitting children so SSR `renderToString` works.
      return h(Fragment, []);
    }
    if (nodes.length === 1) {
      return nodes[0];
    }
    return h(Fragment, nodes);
  }

  private getComponentNames(): string[] {
    if (!this.cachedComponentNames) {
      this.cachedComponentNames = Object.keys(this.options.components);
    }
    return this.cachedComponentNames;
  }

  private purifyConfig(): DOMPurifyConfig {
    if (this.cachedPurifyConfig) {
      return this.cachedPurifyConfig;
    }
    const allowedTags = [
      ...new Set([
        ...this.getComponentNames(),
        "p",
        "br",
        "span",
        "div",
        "a",
        "img",
        "ul",
        "ol",
        "li",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "blockquote",
        "pre",
        "code",
        "em",
        "strong",
        "del",
        "ins",
        "table",
        "thead",
        "tbody",
        "tr",
        "th",
        "td",
        "hr",
        "xmd-tail",
        ...MATHML_TAGS,
      ]),
    ];

    this.cachedPurifyConfig = {
      ALLOWED_TAGS: allowedTags,
      ALLOWED_ATTR: ALLOWED_ATTRS,
    };
    return this.cachedPurifyConfig;
  }

  private parseToVNodes(html: string, unclosedTags: Set<string>): VNode[] {
    // The wrapper div only exists so the HTML string can be parsed with
    // innerHTML; the rendered vnodes are its *children*. Returning the
    // wrapper itself would nest the whole document in an extra div — and
    // each incremental Section in its own one, which would make sectioned
    // output diverge from the whole-document render.
    const container = document.createElement("div");
    container.innerHTML = `<div>${html}</div>`;
    const contentParent = container.firstElementChild ?? container;
    return this.buildVNodes(
      contentParent.childNodes as unknown as ArrayLike<AnyDomNode>,
      unclosedTags,
    );
  }

  private buildVNodes(
    domNodes: ArrayLike<AnyDomNode>,
    unclosedTags: Set<string>,
  ): VNode[] {
    const cidRef = { tagIndexes: {} as Record<string, number> };

    const nodes: VNode[] = [];
    for (let i = 0; i < domNodes.length; i++) {
      const vnode = this.convertNode(domNodes[i], unclosedTags, cidRef);
      if (vnode) {
        nodes.push(vnode);
      }
    }

    return nodes;
  }

  private convertNode(
    domNode: AnyDomNode,
    unclosedTags: Set<string>,
    cidRef: { tagIndexes: Record<string, number> },
  ): VNode | null {
    if (domNode.nodeType === TEXT_NODE) {
      const text = nodeText(domNode);
      const parent = domNode.parentNode as AnyDomNode | null | undefined;
      const parentTagName =
        parent && parent.nodeType === ELEMENT_NODE ? nodeTagName(parent) : "";
      const isParentCustomComponent = Boolean(
        parentTagName && this.options.components[parentTagName],
      );
      // Text inside custom components keeps its string form unless the user
      // opts in with `animateInsideComponents`. A custom `code` component never
      // gets wrapped text: code renderers such as CodeHighlighter and Mermaid
      // need the raw source string.
      const animateInParent =
        !isParentCustomComponent ||
        (this.options.animateInsideComponents && parentTagName !== "code");
      const shouldAnimate =
        this.options.enableAnimation &&
        NON_WHITESPACE_REGEX.test(text) &&
        animateInParent;

      if (shouldAnimate) {
        return this.wrapWithAnimation(text);
      }
      return createTextVNode(text);
    }

    if (domNode.nodeType !== ELEMENT_NODE) {
      return null;
    }

    const element = domNode;
    const tagName = nodeTagName(element);

    const customComponent = this.options.components[tagName];
    if (customComponent) {
      const componentProps = this.extractComponentProps(
        element,
        tagName,
        unclosedTags,
        cidRef,
      );

      const children: VNode[] = [];
      const childNodes = element.childNodes as
        | ArrayLike<AnyDomNode>
        | undefined;
      if (childNodes) {
        for (let i = 0; i < childNodes.length; i++) {
          const childVNode = this.convertNode(
            childNodes[i],
            unclosedTags,
            cidRef,
          );
          if (childVNode) {
            children.push(childVNode);
          }
        }
      }

      if (children.length === 0) {
        return h(customComponent as Component, componentProps);
      }

      return h(customComponent as Component, componentProps, {
        default: () => children,
      });
    }

    if (tagName === "xmd-tail") {
      return h("span", { class: "xmd-tail" }, "▋");
    }

    return this.convertNativeElement(element, tagName, unclosedTags, cidRef);
  }

  private convertNativeElement(
    element: AnyDomNode,
    tagName: string,
    unclosedTags: Set<string>,
    cidRef: { tagIndexes: Record<string, number> },
  ): VNode {
    const children: VNode[] = [];
    const props: Record<string, unknown> = {};

    copyNodeAttributes(element, props);

    const childNodes = element.childNodes as ArrayLike<AnyDomNode> | undefined;
    if (childNodes) {
      for (let i = 0; i < childNodes.length; i++) {
        const childVNode = this.convertNode(
          childNodes[i],
          unclosedTags,
          cidRef,
        );
        if (childVNode) {
          children.push(childVNode);
        }
      }
    }

    return h(tagName, props, children);
  }

  private extractComponentProps(
    element: AnyDomNode,
    tagName: string,
    unclosedTags: Set<string>,
    cidRef: { tagIndexes: Record<string, number> },
  ): ComponentProps {
    const props: ComponentProps = {};

    // Parsed HTML attributes first.
    copyNodeAttributes(element, props);
    const htmlClass = typeof props.class === "string" ? props.class : "";

    // componentsProps are merged over the parsed HTML attributes, so extra
    // business props can be passed without wrapping components inline.
    const extraProps = this.options.componentsProps[tagName] ?? {};
    Object.assign(props, extraProps);

    // Internally computed props are applied last so that neither parsed HTML
    // attributes nor componentsProps can shadow them.
    cidRef.tagIndexes[tagName] = (cidRef.tagIndexes[tagName] ?? 0) + 1;
    const instanceId = getTagInstanceId(tagName, cidRef.tagIndexes[tagName]);
    props.streamStatus = unclosedTags.has(instanceId) ? "loading" : "done";
    props.domNode = element as HTMLElement;

    // Children are always passed through the default slot; a `children` key
    // from HTML attributes or componentsProps must not leak into props.
    delete props.children;

    if (tagName === "code") {
      const blockAttr = nodeGetAttribute(element, "data-block");
      props.block = blockAttr === "true";

      const codeStreamStatus = nodeGetAttribute(element, "data-state");
      props.streamStatus = codeStreamStatus === "loading" ? "loading" : "done";

      const langFromData = nodeGetAttribute(element, "data-lang") || "";
      const className = nodeGetAttribute(element, "class") || "";
      const langFromClass =
        className.match(/(?:^|\s)language-([^\s]+)/)?.[1] ??
        className.match(/(?:^|\s)lang-([^\s]+)/)?.[1] ??
        "";

      const lang = langFromData || langFromClass;
      if (lang) {
        props.lang = lang;
      } else {
        // No language metadata: inline code and unlabeled fences must not inherit
        // a `lang` from the HTML attributes or componentsProps.
        delete props.lang;
      }
    }

    // class/className merging: componentsProps' class name comes first and both
    // sides are concatenated. Vue convention: the merged value goes to `class`.
    const extraClass =
      extraProps.className ?? extraProps.classname ?? extraProps.class;
    if (typeof extraClass === "string") {
      props.class = [extraClass, htmlClass].filter(Boolean).join(" ").trim();
    }
    delete props.className;
    delete props.classname;

    return props;
  }

  private wrapWithAnimation(text: string): VNode {
    const { fadeDuration, easing, splitBy, delimiters, maxSentenceChars } =
      this.options.animationConfig;
    return h(AnimationText, {
      text,
      fadeDuration,
      easing,
      splitBy,
      delimiters,
      maxSentenceChars,
    });
  }

  setOptions(options: Partial<RendererOptions>): void {
    if (options.components) {
      this.options.components = {
        ...this.options.components,
        ...options.components,
      };
      this.cachedComponentNames = null;
      this.cachedPurifyConfig = null;
    }
    if (options.componentsProps) {
      this.options.componentsProps = {
        ...this.options.componentsProps,
        ...options.componentsProps,
      };
    }
    if (options.enableAnimation !== undefined) {
      this.options.enableAnimation = options.enableAnimation;
    }
    if (options.animateInsideComponents !== undefined) {
      this.options.animateInsideComponents = options.animateInsideComponents;
    }
    if ("animationConfig" in options) {
      // Replace, not merge: when the caller drops a field — or the whole
      // config, e.g. the streaming preset (which carries splitBy: 'sentence')
      // being switched off — the old value must not leak into later renders.
      this.options.animationConfig = {
        ...options.animationConfig,
        fadeDuration:
          options.animationConfig?.fadeDuration ?? DEFAULT_ANIMATION_DURATION,
        easing: options.animationConfig?.easing ?? "ease-in-out",
      };
    }
  }
}
