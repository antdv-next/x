import type { Component, PropType } from "vue";

import { computed, defineComponent, provide, shallowRef, watch } from "vue";

import type { XCardBoxProps } from "./interface";
import type { Catalog, XCardCommand } from "./runtime/types";

import { loadCatalog } from "./catalog";
import { XCardContextKey } from "./context";

const XCardBox = defineComponent({
  name: "AxCardBox",
  props: {
    commands: {
      type: Array as PropType<XCardBoxProps["commands"]>,
      default: () => [],
    },
    components: {
      type: Object as PropType<Record<string, Component>>,
      default: () => ({}),
    },
    onAction: {
      type: Function as PropType<XCardBoxProps["onAction"]>,
      default: undefined,
    },
  },
  setup(props, { slots }) {
    const catalogMap = shallowRef<Map<string, Catalog>>(new Map());
    const surfaceCatalogMap = shallowRef<Map<string, string>>(new Map());
    const commandQueue = shallowRef<XCardCommand[]>([]);
    let processedCount = 0;

    watch(
      () => props.commands?.length || 0,
      async () => {
        const commands = props.commands || [];

        commandQueue.value = commands as XCardCommand[];

        if (commands.length < processedCount) {
          processedCount = 0;
        }

        const startIndex = processedCount;
        // Advance cursor before awaiting so concurrent streaming batches do not
        // reprocess the same commands or fire duplicate catalog fetches.
        processedCount = commands.length;

        const newCommands = commands.slice(startIndex);
        let nextSurfaceMap: Map<string, string> | null = null;
        const pendingCatalogIds = new Set<string>();

        for (const cmd of newCommands) {
          if ("createSurface" in cmd) {
            const { surfaceId, catalogId } = cmd.createSurface;
            if (catalogId) {
              nextSurfaceMap ??= new Map(surfaceCatalogMap.value);
              nextSurfaceMap.set(surfaceId, catalogId);
              if (!catalogMap.value.has(catalogId)) {
                pendingCatalogIds.add(catalogId);
              }
            }
          }

          if ("deleteSurface" in cmd) {
            const surfaceId = cmd.deleteSurface.surfaceId;
            const map = nextSurfaceMap ?? surfaceCatalogMap.value;
            if (map.has(surfaceId)) {
              nextSurfaceMap ??= new Map(surfaceCatalogMap.value);
              nextSurfaceMap.delete(surfaceId);
            }
          }
        }

        if (nextSurfaceMap) {
          surfaceCatalogMap.value = nextSurfaceMap;
        }

        if (pendingCatalogIds.size === 1) {
          const [catalogId] = pendingCatalogIds;
          try {
            const catalog = await loadCatalog(catalogId);
            catalogMap.value = new Map(catalogMap.value).set(
              catalogId,
              catalog,
            );
          } catch (error) {
            console.error(`Failed to load XCard catalog ${catalogId}:`, error);
          }
        } else if (pendingCatalogIds.size > 1) {
          const loaded = await Promise.all(
            Array.from(pendingCatalogIds, async catalogId => {
              try {
                const catalog = await loadCatalog(catalogId);
                return [catalogId, catalog] as const;
              } catch (error) {
                console.error(
                  `Failed to load XCard catalog ${catalogId}:`,
                  error,
                );
                return null;
              }
            }),
          );
          let nextCatalogMap: Map<string, Catalog> | null = null;
          for (const entry of loaded) {
            if (!entry) continue;
            nextCatalogMap ??= new Map(catalogMap.value);
            nextCatalogMap.set(entry[0], entry[1]);
          }
          if (nextCatalogMap) {
            catalogMap.value = nextCatalogMap;
          }
        }
      },
      { immediate: true },
    );

    provide(XCardContextKey, {
      commandQueue,
      components: computed(() => props.components || {}),
      onAction: props.onAction,
      catalogMap,
      surfaceCatalogMap,
    });

    return () => slots.default?.();
  },
});

export default XCardBox;
