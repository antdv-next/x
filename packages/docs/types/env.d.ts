/// <reference types="vite-plus/client" />
/// <reference types="antdv-next/global" />
/// <reference types="../../packages/x/global.d.ts" />

// Vite+ expect error when importing .vue files without this declaration.
declare module "*.vue" {
  import type { DefineComponent } from "vue";

  const component: DefineComponent<{}, {}, any>;
  export default component;
}

declare module "virtual:docs-nav-meta" {
  export interface DocsNavPageMeta {
    title?: string;
    subtitle?: string;
    order?: number;
    groupTitle?: string;
    groupOrder?: number;
    hidden?: boolean;
    tag?: string;
  }

  const navMeta: Record<string, DocsNavPageMeta>;
  export default navMeta;
}
