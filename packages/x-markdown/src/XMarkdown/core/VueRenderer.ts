import DOMPurify from "dompurify";
import { h, Fragment, createTextVNode, type Component, type VNode } from "vue";

import type { RendererOptions, ComponentProps } from "../interface";

import AnimationText from "../components/AnimationText.vue";
import {
  detectUnclosedComponentTags,
  getTagInstanceId,
} from "./detectUnclosedComponentTags";

const DEFAULT_ANIMATION_DURATION = 200;
const NON_WHITESPACE_REGEX = /[^\r\n\s]+/;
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
      return h(Fragment);
    }
    const unclosedTags = detectUnclosedComponentTags(
      html,
      Object.keys(this.options.components),
    );
    const sanitized = this.sanitize(html);
    const nodes = this.parseToVNodes(sanitized, unclosedTags);
    if (nodes.length === 0) {
      // Matches the upstream renderer, which returns nothing for content that
      // sanitizes down to no nodes. A placeholder *element* here would make an
      // empty incremental Section emit a node the whole-document render does
      // not have, and would survive the end of the stream as a stray element.
      // A childless Fragment contributes no DOM (only invisible anchor text
      // nodes) and keeps the public return type a stable `VNode`.
      return h(Fragment);
    }
    if (nodes.length === 1) {
      return nodes[0];
    }
    return h(Fragment, nodes);
  }

  private sanitize(html: string): string {
    const allowedTags = [
      ...new Set([
        ...Object.keys(this.options.components),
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

    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: allowedTags,
      ALLOWED_ATTR: [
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
      ],
    });
  }

  private parseToVNodes(html: string, unclosedTags: Set<string>): VNode[] {
    // The wrapper div only exists so the HTML string can be parsed with
    // innerHTML; the rendered vnodes are its *children*. Returning the
    // wrapper itself would nest the whole document in an extra div — and
    // each incremental Section in its own one, which would make sectioned
    // output diverge from the whole-document render.
    const container = document.createElement("div");
    container.innerHTML = `<div>${html}</div>`;
    const cidRef = { tagIndexes: {} as Record<string, number> };

    const nodes: VNode[] = [];
    const contentParent = container.firstElementChild ?? container;
    Array.from(contentParent.childNodes).forEach(node => {
      const vnode = this.convertNode(node, unclosedTags, cidRef);
      if (vnode) {
        nodes.push(vnode);
      }
    });

    return nodes;
  }

  private convertNode(
    domNode: Node,
    unclosedTags: Set<string>,
    cidRef: { tagIndexes: Record<string, number> },
  ): VNode | null {
    if (domNode.nodeType === Node.TEXT_NODE) {
      const text = domNode.textContent || "";
      const parentTagName =
        domNode.parentNode instanceof Element
          ? domNode.parentNode.tagName.toLowerCase()
          : "";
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

    if (domNode.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const element = domNode as Element;
    const tagName = element.tagName.toLowerCase();

    const customComponent = this.options.components[tagName];
    if (customComponent) {
      const componentProps = this.extractComponentProps(
        element,
        tagName,
        unclosedTags,
        cidRef,
      );

      const children: VNode[] = [];
      Array.from(element.childNodes).forEach(child => {
        const childVNode = this.convertNode(child, unclosedTags, cidRef);
        if (childVNode) {
          children.push(childVNode);
        }
      });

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
    element: Element,
    tagName: string,
    unclosedTags: Set<string>,
    cidRef: { tagIndexes: Record<string, number> },
  ): VNode {
    const children: VNode[] = [];
    const props: Record<string, unknown> = {};

    Array.from(element.attributes).forEach(attr => {
      props[attr.name] = attr.value;
    });

    Array.from(element.childNodes).forEach(child => {
      const childVNode = this.convertNode(child, unclosedTags, cidRef);
      if (childVNode) {
        children.push(childVNode);
      }
    });

    return h(tagName, props, children);
  }

  private extractComponentProps(
    element: Element,
    tagName: string,
    unclosedTags: Set<string>,
    cidRef: { tagIndexes: Record<string, number> },
  ): ComponentProps {
    const props: ComponentProps = {};

    // Parsed HTML attributes first.
    Array.from(element.attributes).forEach(attr => {
      props[attr.name] = attr.value;
    });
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
      const blockAttr = element.getAttribute("data-block");
      props.block = blockAttr === "true";

      const codeStreamStatus = element.getAttribute("data-state");
      props.streamStatus = codeStreamStatus === "loading" ? "loading" : "done";

      const langFromData = element.getAttribute("data-lang") || "";
      const className = element.getAttribute("class") || "";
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
