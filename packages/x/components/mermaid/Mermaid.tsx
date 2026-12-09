import type { MermaidConfig } from "mermaid";
import type {
  CSSProperties,
  HTMLAttributes,
  PropType,
  SlotsType,
  StyleValue,
  VNodeChild,
} from "vue";

import {
  DownloadOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from "@antdv-next/icons";
import { Button, Segmented, Tooltip } from "antdv-next";
import { useConfig } from "antdv-next/config-provider/context";
import {
  computed,
  defineComponent,
  onBeforeUnmount,
  ref,
  useAttrs,
  watch,
} from "vue";

import type { ItemType } from "../actions";
import type { CodeHighlighterProps } from "../code-highlighter";

import useXComponentConfig from "../_utils/hooks/use-x-component-config";
import warning from "../_utils/warning";
import Actions from "../actions";
import CodeHighlighter from "../code-highlighter";
import enUS from "../locale/en_US";
import useLocale from "../locale/useLocale";
import { initializeMermaid, parseMermaid, renderMermaid } from "./loader";
import useMermaidStyle from "./style";

export type MermaidSemanticType = "root" | "header" | "graph" | "code";

export type MermaidRenderType = "image" | "code";

export interface MermaidActions {
  enableZoom?: boolean;
  enableDownload?: boolean;
  enableCopy?: boolean;
  customActions?: ItemType[];
}

export interface MermaidProps extends Omit<
  HTMLAttributes,
  "content" | "class" | "style"
> {
  content: string;
  prefixCls?: string;
  rootClass?: string;
  class?: any;
  style?: StyleValue;
  classes?: Partial<Record<MermaidSemanticType, string>>;
  styles?: Partial<Record<MermaidSemanticType, CSSProperties>>;
  header?: VNodeChild | null;
  renderType?: MermaidRenderType;
  defaultRenderType?: MermaidRenderType;
  config?: MermaidConfig;
  actions?: MermaidActions;
  codeHighlighterProps?: Partial<
    Omit<CodeHighlighterProps, "content" | "language">
  >;
}

export interface MermaidRef {
  nativeElement: HTMLDivElement;
}

export interface MermaidHeaderSlotScope {
  renderType: MermaidRenderType;
  setRenderType: (type: MermaidRenderType) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  download: () => void;
  copy: () => Promise<void>;
}

export interface MermaidSlots {
  /**
   * 自定义头部区，优先级高于 `header` 属性
   */
  header?: (scope: MermaidHeaderSlotScope) => VNodeChild;
}

enum RenderType {
  Code = "code",
  Image = "image",
}

let idSeed = 0;

// 不传容器时，mermaid 每次渲染都会把临时节点 `div#d{id}` 直接挂到 document.body 下，
// 量完尺寸再删掉。流式输出时这会反复撑高、缩回页面，导致整页抖动（#1742、#1947）。
// 这里每次渲染改为先创建一个离屏暂存节点交给 mermaid：fixed 定位、高度为 0、溢出隐藏、
// 不可见，不影响页面布局；宽度与 body 的内容盒一致（与 mermaid 默认把块级 div 挂到 body
// 下时一样，扣除 body 的左右 padding），使依赖父元素宽度的图（如甘特图）结果不变。
// 不能用 display: none，mermaid 需要测量文字尺寸。渲染结束后立即移除；组件卸载时也会
// 移除尚未 settle 的暂存节点，避免渲染悬挂时残留。
const getBodyContentWidth = () => {
  const body = document.body;
  const style = window.getComputedStyle(body);
  const padding =
    (Number.parseFloat(style.paddingLeft) || 0) +
    (Number.parseFloat(style.paddingRight) || 0);
  return Math.max(body.clientWidth - padding, 0);
};

const createStagingElement = () => {
  const staging = document.createElement("div");
  staging.setAttribute("aria-hidden", "true");
  Object.assign(staging.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: `${getBodyContentWidth()}px`,
    height: "0",
    overflow: "hidden",
    visibility: "hidden",
    pointerEvents: "none",
  });
  document.body.appendChild(staging);
  return staging;
};

function throttle<T extends (...args: never[]) => void>(fn: T, wait: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastTime = 0;
  let pendingArgs: never[] | null = null;

  const run = (args: never[]) => {
    lastTime = Date.now();
    fn(...args);
  };

  const throttled = ((...args: never[]) => {
    pendingArgs = args;
    const now = Date.now();
    const remaining = wait - (now - lastTime);

    if (remaining <= 0 || lastTime === 0) {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      const execArgs = pendingArgs;
      pendingArgs = null;
      if (execArgs) {
        run(execArgs);
      }
      return;
    }

    if (timer === null) {
      timer = setTimeout(() => {
        timer = null;
        const execArgs = pendingArgs;
        pendingArgs = null;
        if (execArgs) {
          run(execArgs);
        }
      }, remaining);
    }
  }) as T & { cancel: () => void };

  throttled.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pendingArgs = null;
  };

  return throttled;
}

const XMermaid = defineComponent({
  name: "AxMermaid",
  inheritAttrs: false,
  props: {
    content: {
      type: String,
      required: true,
    },
    prefixCls: {
      type: String,
      default: "antd-mermaid",
    },
    rootClass: {
      type: String,
      default: "",
    },
    class: {
      type: [String, Object, Array] as PropType<MermaidProps["class"]>,
      default: undefined,
    },
    style: {
      type: [String, Object, Array] as PropType<StyleValue>,
      default: undefined,
    },
    classes: {
      type: Object as PropType<Partial<Record<MermaidSemanticType, string>>>,
      default: () => ({}),
    },
    styles: {
      type: Object as PropType<
        Partial<Record<MermaidSemanticType, CSSProperties>>
      >,
      default: () => ({}),
    },
    header: {
      type: [String, Number, Object, Array] as PropType<MermaidProps["header"]>,
      default: undefined,
    },
    renderType: {
      type: String as PropType<MermaidRenderType>,
      default: undefined,
    },
    defaultRenderType: {
      type: String as PropType<MermaidRenderType>,
      default: RenderType.Image,
    },
    config: {
      type: Object as PropType<MermaidConfig>,
      default: undefined,
    },
    actions: {
      type: Object as PropType<MermaidActions>,
      default: () => ({}),
    },
    codeHighlighterProps: {
      type: Object as PropType<MermaidProps["codeHighlighterProps"]>,
      default: undefined,
    },
  },
  emits: ["update:renderType", "renderTypeChange"],
  slots: Object as SlotsType<MermaidSlots>,
  setup(props, { emit, expose, slots }) {
    const attrs = useAttrs();
    const configCtx = useConfig();
    const [contextLocale] = useLocale("Mermaid", enUS.Mermaid);
    const contextConfig = useXComponentConfig("mermaid");
    const rootRef = ref<HTMLDivElement>();
    const graphRef = ref<HTMLDivElement>();
    const renderBaseId = `mermaid-${idSeed++}`;

    const [hashId, cssVarCls] = useMermaidStyle(
      computed(() => props.prefixCls),
    );

    const internalRenderType = ref<MermaidRenderType>(props.defaultRenderType);
    const scale = ref(1);
    const position = ref({ x: 0, y: 0 });
    const isDragging = ref(false);
    const lastMousePos = ref({ x: 0, y: 0 });

    const mergedRenderType = computed(() => {
      return props.renderType ?? internalRenderType.value;
    });

    // Keep the latest input available to the throttled callback and to the
    // stale-error guard without invalidating an in-flight render on every
    // streaming update.
    const latestRenderRef = ref({
      content: props.content,
      renderType: mergedRenderType.value,
    });
    const mergedActions = computed<Required<MermaidActions>>(() => {
      return {
        enableZoom: props.actions?.enableZoom ?? true,
        enableDownload: props.actions?.enableDownload ?? true,
        enableCopy: props.actions?.enableCopy ?? true,
        customActions: props.actions?.customActions ?? [],
      };
    });

    const mergedClasses = computed(
      () =>
        ({
          ...contextConfig.value.classes,
          ...props.classes,
        }) as Partial<Record<MermaidSemanticType, string>>,
    );

    const mergedStyles = computed(
      () =>
        ({
          ...contextConfig.value.styles,
          ...props.styles,
        }) as Partial<Record<MermaidSemanticType, CSSProperties>>,
    );

    const domAttrs = computed(() => {
      const { class: _class, style: _style, ...rest } = attrs;
      return rest;
    });

    function applySvgTransform() {
      if (mergedRenderType.value !== RenderType.Image) return;

      const svgEl = graphRef.value?.querySelector("svg") as SVGElement | null;
      if (!svgEl) return;

      svgEl.style.transform = `scale(${scale.value}) translate(${position.value.x}px, ${position.value.y}px)`;
      svgEl.style.transformOrigin = "center";
      svgEl.style.transition = isDragging.value
        ? "none"
        : "transform 0.1s ease-out";
      svgEl.style.cursor = isDragging.value ? "grabbing" : "grab";
    }

    let renderRequestId = 0;
    let disposed = false;
    /** 渲染中的暂存节点；renderMermaid 一直不 settle 时由卸载兜底移除。 */
    const pendingStagings = new Set<HTMLElement>();
    // Advance only when a result commits or the graph is explicitly cleared,
    // so slow renders can still provide progressive frames while streaming.
    let latestCommittedRequestId = 0;

    const renderDiagram = throttle(async () => {
      const { content, renderType } = latestRenderRef.value;

      const graphEl = graphRef.value;
      if (!graphEl || renderType === RenderType.Code || !content?.trim())
        return;

      const requestId = ++renderRequestId;

      try {
        const parseResult = await parseMermaid(content, {
          suppressErrors: true,
        } as any);

        // 卸载可能发生在等待 parse 期间：再建暂存节点就会没人收尾，
        // 一旦随后的 render 不 settle，它会一直留在 body 下。
        if (disposed) return;

        if (parseResult === false) {
          throw new Error("Invalid Mermaid syntax");
        }

        // Use a fresh id per render: mermaid locates the render target via
        // `[id="..."]` across the whole document, so reusing an id would hit
        // the already-injected SVG and return an empty graph
        const staging = createStagingElement();
        pendingStagings.add(staging);
        let svg: string;
        try {
          ({ svg } = await renderMermaid(
            `${renderBaseId}-${idSeed++}-${content.length || 0}`,
            content,
            staging,
          ));
        } finally {
          pendingStagings.delete(staging);
          staging.remove();
        }

        // A newer request only supersedes this result after it commits. This
        // keeps intermediate frames visible when rendering outlasts throttling.
        if (requestId <= latestCommittedRequestId) return;

        graphEl.innerHTML = svg;
        latestCommittedRequestId = requestId;
        applySvgTransform();
      } catch (error) {
        if (
          requestId !== renderRequestId ||
          latestRenderRef.value.content !== content ||
          latestRenderRef.value.renderType !== renderType
        ) {
          return;
        }

        warning(false, "Mermaid", `Render failed: ${String(error)}`);
      }
    }, 100);

    const invalidateRender = () => {
      // Clearing the graph is itself a committed state: no earlier in-flight
      // render may write back after this point.
      latestCommittedRequestId = ++renderRequestId;
      renderDiagram.cancel();
    };

    function switchRenderType(nextType: MermaidRenderType) {
      if (props.renderType === undefined) {
        internalRenderType.value = nextType;
      }
      emit("update:renderType", nextType);
      emit("renderTypeChange", nextType);
    }

    function handleMouseDown(event: MouseEvent) {
      if (mergedRenderType.value !== RenderType.Image) return;

      event.preventDefault();
      isDragging.value = true;
      lastMousePos.value = {
        x: event.clientX,
        y: event.clientY,
      };
    }

    function handleMouseMove(event: MouseEvent) {
      if (!isDragging.value) return;
      if (mergedRenderType.value !== RenderType.Image) return;

      event.preventDefault();
      const deltaX = event.clientX - lastMousePos.value.x;
      const deltaY = event.clientY - lastMousePos.value.y;

      position.value = {
        x: position.value.x + deltaX / scale.value,
        y: position.value.y + deltaY / scale.value,
      };

      lastMousePos.value = {
        x: event.clientX,
        y: event.clientY,
      };
    }

    function handleMouseUp() {
      isDragging.value = false;
    }

    function handleZoomIn() {
      if (mergedRenderType.value !== RenderType.Image) return;
      scale.value = scale.value + 0.2;
    }

    function handleZoomOut() {
      if (mergedRenderType.value !== RenderType.Image) return;
      scale.value = Math.max(scale.value - 0.2, 0.5);
    }

    function handleReset() {
      if (mergedRenderType.value !== RenderType.Image) return;
      scale.value = 1;
      position.value = { x: 0, y: 0 };
    }

    async function handleCopy() {
      try {
        await navigator.clipboard.writeText(props.content);
      } catch (error) {
        warning(false, "Mermaid", `Copy failed: ${String(error)}`);
      }
    }

    function handleDownload() {
      if (mergedRenderType.value !== RenderType.Image) return;

      const svgElement = graphRef.value?.querySelector(
        "svg",
      ) as SVGSVGElement | null;
      if (!svgElement) return;

      const exportSvg = svgElement.cloneNode(true) as SVGSVGElement;
      exportSvg.style.removeProperty("transform");
      exportSvg.style.removeProperty("transform-origin");
      exportSvg.style.removeProperty("transition");
      exportSvg.style.removeProperty("cursor");

      const viewBox = svgElement.viewBox.baseVal;
      let width = viewBox.width || svgElement.width.baseVal.value;
      let height = viewBox.height || svgElement.height.baseVal.value;
      if (!width || !height) {
        const bounds = svgElement.getBoundingClientRect();
        width ||= bounds.width / scale.value;
        height ||= bounds.height / scale.value;
      }
      if (!width || !height) return;

      exportSvg.setAttribute("width", `${width}`);
      exportSvg.setAttribute("height", `${height}`);

      const svgString = new XMLSerializer().serializeToString(exportSvg);
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = globalThis.window?.devicePixelRatio || 1;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.scale(dpr, dpr);

      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height);
        const link = document.createElement("a");
        link.download = `${Date.now()}.png`;
        link.href = canvas.toDataURL("image/png", 1.0);
        link.click();
      };
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
    }

    const defaultHeaderActions = computed<ItemType[]>(() => {
      const items: ItemType[] = [];

      if (mergedRenderType.value === RenderType.Image) {
        if (mergedActions.value.enableZoom) {
          items.push(
            {
              key: "zoomIn",
              icon: <ZoomInOutlined />,
              label: contextLocale.value.zoomIn,
              onItemClick: handleZoomIn,
            },
            {
              key: "zoomOut",
              icon: <ZoomOutOutlined />,
              label: contextLocale.value.zoomOut,
              onItemClick: handleZoomOut,
            },
            {
              key: "zoomReset",
              actionRender: () => (
                <Tooltip title={contextLocale.value.zoomReset}>
                  <Button type="text" size="small" onClick={handleReset}>
                    {contextLocale.value.zoomReset}
                  </Button>
                </Tooltip>
              ),
            },
          );
        }

        if (mergedActions.value.enableDownload) {
          items.push({
            key: "download",
            icon: <DownloadOutlined />,
            label: contextLocale.value.download,
            onItemClick: handleDownload,
          });
        }
      }

      if (
        mergedRenderType.value === RenderType.Code &&
        mergedActions.value.enableCopy
      ) {
        items.push({
          key: "copy",
          actionRender: () => <Actions.Copy text={props.content} />,
        });
      }

      return [...items, ...mergedActions.value.customActions];
    });

    function renderHeader() {
      if (props.header === null) return null;
      if (slots.header) {
        return slots.header({
          renderType: mergedRenderType.value,
          setRenderType: switchRenderType,
          zoomIn: handleZoomIn,
          zoomOut: handleZoomOut,
          resetZoom: handleReset,
          download: handleDownload,
          copy: handleCopy,
        });
      }
      if (props.header !== undefined) return props.header;

      return (
        <div
          class={[`${props.prefixCls}-header`, mergedClasses.value.header]}
          style={mergedStyles.value.header}
        >
          <Segmented
            options={[
              { label: contextLocale.value.image, value: RenderType.Image },
              { label: contextLocale.value.code, value: RenderType.Code },
            ]}
            value={mergedRenderType.value}
            onChange={value => switchRenderType(value as MermaidRenderType)}
          />
          <Actions items={defaultHeaderActions.value} />
        </div>
      );
    }

    watch(
      () => props.renderType,
      next => {
        if (next !== undefined) {
          internalRenderType.value = next;
        }
      },
    );

    watch(
      () => props.config,
      nextConfig => {
        initializeMermaid({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "default",
          fontFamily: "monospace",
          suppressErrorRendering: true,
          ...nextConfig,
        });
      },
      { immediate: true, deep: true },
    );

    watch(
      [
        () => props.content,
        () => props.config,
        mergedRenderType,
        () => graphRef.value,
      ],
      () => {
        latestRenderRef.value = {
          content: props.content,
          renderType: mergedRenderType.value,
        };

        const graphEl = graphRef.value;
        const shouldClearGraph =
          mergedRenderType.value === RenderType.Code || !props.content?.trim();

        if (shouldClearGraph) {
          invalidateRender();
          if (graphEl) graphEl.innerHTML = "";
          return;
        }

        if (!graphEl) return;
        void renderDiagram();
      },
      {
        immediate: true,
        deep: true,
      },
    );

    watch(
      [
        mergedRenderType,
        () => mergedActions.value.enableZoom,
        () => graphRef.value,
      ],
      ([currentRenderType, enableZoom], _prev, onCleanup) => {
        const graphEl = graphRef.value;
        if (!graphEl) return;
        if (currentRenderType !== RenderType.Image || enableZoom === false) {
          return;
        }

        let lastTime = 0;
        const wheelHandler = (event: WheelEvent) => {
          event.preventDefault();
          event.stopPropagation();

          const now = Date.now();
          if (now - lastTime < 16) return;
          lastTime = now;

          const delta = event.deltaY > 0 ? -0.1 : 0.1;
          scale.value = Math.max(0.5, scale.value + delta);
        };

        graphEl.addEventListener("wheel", wheelHandler, { passive: false });
        onCleanup(() => {
          graphEl.removeEventListener("wheel", wheelHandler);
        });
      },
      { immediate: true },
    );

    watch(
      [scale, position, mergedRenderType, isDragging],
      () => {
        applySvgTransform();
      },
      { deep: true },
    );

    onBeforeUnmount(() => {
      disposed = true;
      invalidateRender();
      pendingStagings.forEach(staging => staging.remove());
      pendingStagings.clear();
    });

    expose<MermaidRef>({
      get nativeElement() {
        return rootRef.value as HTMLDivElement;
      },
    });

    return () => {
      if (!props.content) return null;

      return (
        <div
          ref={rootRef}
          {...domAttrs.value}
          class={[
            props.prefixCls,
            contextConfig.value.classes?.root,
            props.rootClass,
            mergedClasses.value.root,
            hashId.value,
            cssVarCls.value,
            attrs.class,
            props.class,
            {
              [`${props.prefixCls}-rtl`]: configCtx.value.direction === "rtl",
            },
          ]}
          style={[
            contextConfig.value.style,
            contextConfig.value.styles?.root,
            mergedStyles.value.root,
            attrs.style as StyleValue,
            props.style,
          ]}
        >
          {renderHeader()}

          <div
            ref={graphRef}
            class={[
              `${props.prefixCls}-graph`,
              mergedRenderType.value === RenderType.Code &&
                `${props.prefixCls}-graph-hidden`,
              mergedClasses.value.graph,
            ]}
            style={mergedStyles.value.graph}
            onMousedown={handleMouseDown}
            onMousemove={handleMouseMove}
            onMouseup={handleMouseUp}
            onMouseleave={handleMouseUp}
          />

          {mergedRenderType.value === RenderType.Code ? (
            <div
              class={[`${props.prefixCls}-code`, mergedClasses.value.code]}
              style={mergedStyles.value.code}
            >
              <CodeHighlighter
                showLineNumbers={false}
                showLanguage={false}
                showThemeToggle={false}
                {...props.codeHighlighterProps}
                content={props.content}
                language="mermaid"
                showCopyButton={false}
                styles={{
                  root: {
                    border: "none",
                    borderRadius: 0,
                  },
                  content: {
                    backgroundColor: "transparent",
                  },
                  code: {
                    backgroundColor: "transparent",
                    maxHeight: "100%",
                  },
                  ...props.codeHighlighterProps?.styles,
                }}
              />
            </div>
          ) : null}
        </div>
      );
    };
  },
});

export default XMermaid;
