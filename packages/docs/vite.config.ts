import { AntdvNextResolver } from "@antdv-next/auto-import-resolver";
import { AntdvNextXResolver } from "@antdv-next/auto-import-resolver-x";
import { mdPlugin } from "@antdv-next/docs-plugins";
import vue from "@vitejs/plugin-vue";
import vueJsx from "@vitejs/plugin-vue-jsx";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { globSync } from "tinyglobby";
import unocss from "unocss/vite";
import autoImport from "unplugin-auto-import/vite";
import components from "unplugin-vue-components/vite";
import dayjs from "vite-plugin-dayjs";
import { tsxResolveTypes } from "vite-plugin-tsx-resolve-types";
import vueResolveTypes from "vite-plugin-vue-resolve-types";
import { defineConfig } from "vite-plus";

const VIRTUAL_DOCS_NAV_META_ID = "virtual:docs-nav-meta";
const RESOLVED_DOCS_NAV_META_ID = `\0${VIRTUAL_DOCS_NAV_META_ID}`;
const DOCS_PAGES_DIR = fileURLToPath(new URL("./src/pages", import.meta.url));

function parseDocsFrontmatterMeta(markdown: string) {
  const frontmatterMatch = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!frontmatterMatch?.[1]) return {};
  const frontmatter = frontmatterMatch[1];

  const toText = (value?: string) =>
    value ? value.trim().replace(/^['"]|['"]$/g, "") : undefined;
  const toNum = (value?: string) => {
    if (!value) return undefined;
    const parsed = Number(value.trim().replace(/^['"]|['"]$/g, ""));
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  const toBool = (value?: string) => {
    if (!value) return undefined;
    const normalized = value
      .trim()
      .replace(/^['"]|['"]$/g, "")
      .toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
    return undefined;
  };

  const groupBlock = frontmatter.match(
    /^group:\s*\r?\n((?:[ \t].*\r?\n?)*)/m,
  )?.[1];
  const meta: Record<string, string | number | boolean> = {};
  const title = toText(frontmatter.match(/^title:\s*(.+)$/m)?.[1]);
  const subtitle = toText(frontmatter.match(/^subtitle:\s*(.+)$/m)?.[1]);
  const tag = toText(frontmatter.match(/^tag:\s*(.+)$/m)?.[1]);
  const order = toNum(frontmatter.match(/^order:\s*(.+)$/m)?.[1]);
  const hidden = toBool(frontmatter.match(/^hidden:\s*(.+)$/m)?.[1]);
  const groupTitle = toText(groupBlock?.match(/^[ \t]+title:\s*(.+)$/m)?.[1]);
  const groupOrder = toNum(groupBlock?.match(/^[ \t]+order:\s*(.+)$/m)?.[1]);

  if (title !== undefined) meta.title = title;
  if (subtitle !== undefined) meta.subtitle = subtitle;
  if (tag !== undefined) meta.tag = tag;
  if (order !== undefined) meta.order = order;
  if (hidden !== undefined) meta.hidden = hidden;
  if (groupTitle !== undefined) meta.groupTitle = groupTitle;
  if (groupOrder !== undefined) meta.groupOrder = groupOrder;
  return meta;
}

function docsNavMetaPlugin() {
  return {
    name: "docs-nav-meta",
    resolveId(id: string) {
      if (id === VIRTUAL_DOCS_NAV_META_ID) return RESOLVED_DOCS_NAV_META_ID;
      return undefined;
    },
    load(id: string) {
      if (id !== RESOLVED_DOCS_NAV_META_ID) return undefined;
      const files = globSync("**/*.md", {
        cwd: DOCS_PAGES_DIR,
        onlyFiles: true,
      }).sort();
      const manifest: Record<
        string,
        Record<string, string | number | boolean>
      > = {};
      for (const rel of files) {
        const normalized = `pages/${rel.split(path.sep).join("/")}`;
        const raw = readFileSync(path.join(DOCS_PAGES_DIR, rel), "utf8");
        manifest[normalized] = parseDocsFrontmatterMeta(raw);
      }
      return `export default ${JSON.stringify(manifest)};`;
    },
    handleHotUpdate(ctx: { file: string; server: any }) {
      const pagesDir = DOCS_PAGES_DIR.split(path.sep).join("/");
      if (ctx.file.endsWith(".md") && ctx.file.startsWith(`${pagesDir}/`)) {
        const mod = ctx.server.moduleGraph.getModuleById(
          RESOLVED_DOCS_NAV_META_ID,
        );
        // Reload separately: returning modules here would replace the
        // affected list and drop the edited .md page's own HMR update.
        if (mod) void ctx.server.reloadModule(mod);
      }
      return undefined;
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    docsNavMetaPlugin(),
    mdPlugin({
      markdown: {
        demo: {
          headerMode: "section",
        },
      },
    }),
    vueResolveTypes(),
    vue({
      include: [/\.vue$/, /\.md$/],
    }),
    tsxResolveTypes({
      defaultPropsToUndefined: ["Boolean"],
    }),
    vueJsx(),
    unocss(),
    dayjs(),
    autoImport({
      dirs: ["./src/stores"],
      dts: "types/auto-imports.d.ts",
      imports: ["vue", "vue-router", "@vueuse/core", "pinia", "vue-i18n"],
    }),
    components({
      dts: "types/components.d.ts",
      dirs: [],
      resolvers: [
        AntdvNextResolver(),
        AntdvNextXResolver(),
        name =>
          name === "AxFolder"
            ? { name: "Folder", from: "@antdv-next/x" }
            : undefined,
      ],
    }),
  ],
  build: {
    manifest: true,
    rolldownOptions: {
      // docs-plugins 的 demo formatter 会动态 import oxfmt；oxfmt 又声明了多个
      // 未安装的 prettier 插件（@prettier/plugin-oxc、@prettier/plugin-hermes 等）。
      // 这些只在服务端 demo 格式化时用到，client bundle 不需要，直接 external 掉。
      external: [/^@prettier\/plugin-/, "oxfmt"],
    },
  },
  optimizeDeps: {
    include: [
      "escape-carriage",
      "sandpack-vue3 > ansi-to-vue3 > escape-carriage",
    ],
  },
  resolve: {
    dedupe: [
      "vue",
      "vue-router",
      "@vueuse/core",
      "antdv-next",
      "@antdv-next/icons",
      "antdv-style",
      "sandpack-vue3",
      "@codesandbox/sandpack-themes",
      "@vue/compiler-sfc",
      "sucrase",
    ],
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@antdv-next/x": fileURLToPath(
        new URL("../x/components/index.ts", import.meta.url),
      ),
      "@antdv-next/x-sdk": fileURLToPath(
        new URL("../x-sdk/src/index.ts", import.meta.url),
      ),
      "@antdv-next/x-card": fileURLToPath(
        new URL("../x-card/src/index.tsx", import.meta.url),
      ),
      "@antdv-next/x-pro": fileURLToPath(
        new URL("../x-pro/src/index.ts", import.meta.url),
      ),
      "@antdv-next/x-markdown": fileURLToPath(
        new URL("../x-markdown/src", import.meta.url),
      ),
      "escape-carriage": fileURLToPath(
        new URL("./src/compat/escape-carriage.ts", import.meta.url),
      ),
    },
  },
  server: {
    port: 6999,
  },
});
