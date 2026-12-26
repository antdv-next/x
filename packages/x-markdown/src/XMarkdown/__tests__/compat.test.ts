/**
 * Guards the browser floor documented in packages/x-markdown/README.md:
 * Chrome / Edge 92, Firefox 90, Safari (iOS) 15.4, Opera 78.
 *
 * Our build only lowers the syntax of our own source; dependencies ship as-is
 * and nobody polyfills built-in methods for us. A dependency release that
 * starts using newer syntax or methods (marked 18.0.11 added `Object.hasOwn`)
 * would silently break rendering on older mobile WebViews, so:
 *   1. marked and its CJK extension are pinned to exact versions;
 *   2. every runtime dependency (and the files it imports) is scanned for
 *      syntax and methods above the floor;
 *   3. rendering is exercised with those methods removed.
 */
import { mount } from "@vue/test-utils";
import * as acorn from "acorn";
import * as walk from "acorn-walk";
import DOMPurify from "dompurify";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";

import Latex from "../../plugins/Latex";
import { Parser } from "../core/Parser";
import XMarkdown from "../index.vue";

const pkgRoot = path.resolve(__dirname, "../../..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(pkgRoot, "package.json"), "utf8"),
) as { dependencies: Record<string, string> };

// Not available at the floor, with the first Chrome / Safari that has them.
const FORBIDDEN_GLOBALS = [
  ["Object", "hasOwn"], // Chrome 93
  ["Object", "groupBy"], // Chrome 117
  ["Map", "groupBy"], // Chrome 117
  ["Promise", "withResolvers"], // Chrome 119
  ["Array", "fromAsync"], // Chrome 121
] as const;
const FORBIDDEN_PROTO = [
  ["Array", "findLast"], // Chrome 97
  ["Array", "findLastIndex"], // Chrome 97
  ["Array", "toSorted"], // Chrome 110, Safari 16
  ["Array", "toReversed"],
  ["Array", "toSpliced"],
  ["Array", "with"],
  ["String", "isWellFormed"], // Chrome 111
  ["String", "toWellFormed"],
] as const;
const FORBIDDEN_METHOD = new RegExp(
  [
    ...FORBIDDEN_GLOBALS.map(([o, m]) => `\\b${o}\\.${m}\\b`),
    "\\bstructuredClone\\(", // Chrome 98
    ...FORBIDDEN_PROTO.filter(([, m]) => m !== "with").map(
      ([, m]) => `\\.${m}\\(`,
    ),
  ].join("|"),
  "g",
);
const LOOKBEHIND = /\(\?<[=!]/; // Safari 16.4
// marked probes lookbehind support and falls back when it's missing.
const LOOKBEHIND_PROBE = /try\s*\{\s*return\s*!!\s*new RegExp\(\s*["']\(\?<=/;

type Kind = "import" | "require";
const CONDITIONS: Record<Kind, Set<string>> = {
  import: new Set(["browser", "import", "module", "default"]),
  require: new Set(["browser", "require", "default"]),
};
// Conditions match in the order the package lists them, like Node and bundlers do.
const pickExport = (target: unknown, kind: Kind): string | null => {
  if (typeof target === "string") return target;
  if (Array.isArray(target)) return pickExport(target[0], kind);
  if (target && typeof target === "object") {
    for (const condition of Object.keys(target)) {
      if (!CONDITIONS[kind].has(condition)) continue;
      const found = pickExport(
        (target as Record<string, unknown>)[condition],
        kind,
      );
      if (found) return found;
    }
  }
  return null;
};

const findPackageDir = (name: string, from: string): string => {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, "node_modules", name);
    if (fs.existsSync(path.join(candidate, "package.json"))) {
      // Follow pnpm symlinks so transitive dependencies resolve from `.pnpm/<pkg>/node_modules`.
      return fs.realpathSync(candidate);
    }
    if (dir === path.dirname(dir)) {
      throw new Error(`Cannot find ${name} from ${from}`);
    }
  }
};

const resolveFile = (file: string): string | null => {
  for (const candidate of [file, `${file}.js`, `${file}.mjs`, `${file}.cjs`]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return fs.realpathSync(candidate);
    }
  }
  for (const index of ["index.js", "index.mjs"]) {
    const candidate = path.join(file, index);
    if (fs.existsSync(candidate)) return fs.realpathSync(candidate);
  }
  return null;
};

// The file a browser bundler picks for `name` / `name/sub`.
const resolveBrowserEntry = (
  specifier: string,
  from: string,
  kind: Kind,
): string | null => {
  const parts = specifier.split("/");
  const name = specifier.startsWith("@")
    ? parts.slice(0, 2).join("/")
    : parts[0];
  const sub = specifier.slice(name.length)
    ? `.${specifier.slice(name.length)}`
    : ".";
  const dir = findPackageDir(name, from);
  const manifest = JSON.parse(
    fs.readFileSync(path.join(dir, "package.json"), "utf8"),
  ) as {
    exports?: unknown;
    browser?: unknown;
    module?: string;
    main?: string;
  };
  let entry: string | null = null;
  const { exports } = manifest;
  if (exports) {
    const isMap =
      typeof exports === "object" &&
      !Array.isArray(exports) &&
      Object.keys(exports).some(key => key.startsWith("."));
    entry = pickExport(
      isMap
        ? (exports as Record<string, unknown>)[sub]
        : sub === "."
          ? exports
          : null,
      kind,
    );
  }
  if (!entry && sub === ".") {
    entry =
      (typeof manifest.browser === "string" && manifest.browser) ||
      (kind === "import" && manifest.module) ||
      manifest.main ||
      "index.js";
  }
  return resolveFile(path.join(dir, entry || sub));
};

const parseSource = (src: string) => {
  const options: acorn.Options = {
    ecmaVersion: "latest",
    allowHashBang: true,
  };
  try {
    return acorn.parse(src, { ...options, sourceType: "module" });
  } catch {
    return acorn.parse(src, { ...options, sourceType: "script" });
  }
};

const SKIP = new Set(["vue"]);

interface AstNode {
  type: string;
  regex?: { pattern: string; flags: string };
  value?: unknown;
  source?: { value?: unknown };
  callee?: { type: string; name?: string };
  arguments?: Array<{ type: string; value?: unknown }>;
}

/** Scans every file reachable from x-markdown's runtime dependencies. */
const scanDependencies = () => {
  const problems: string[] = [];
  const seen = new Set<string>();
  const queue: string[] = [];
  const add = (file: string | null) => {
    if (file && !seen.has(file)) {
      seen.add(file);
      queue.push(file);
    }
  };
  // A bundler may reach a package through either `import` or `require` (an ESM wrapper can
  // re-export CommonJS), so every package entry is scanned for both conditions.
  const enqueue = (specifier: string, from: string) => {
    if (SKIP.has(specifier) || specifier.startsWith("node:")) return;
    if (specifier.startsWith(".")) {
      add(resolveFile(path.resolve(path.dirname(from), specifier)));
      return;
    }
    add(resolveBrowserEntry(specifier, from, "import"));
    add(resolveBrowserEntry(specifier, from, "require"));
  };
  for (const name of Object.keys(pkg.dependencies)) enqueue(name, pkgRoot);

  while (queue.length) {
    const file = queue.shift()!;
    const label = path.relative(pkgRoot, file).replace(/^(\.\.\/)+/, "");
    const src = fs.readFileSync(file, "utf8");
    const report = (what: string) => problems.push(`${label}: ${what}`);
    let stringLookbehind = false;
    walk.full(
      parseSource(src),
      rawNode => {
        const node = rawNode as unknown as AstNode;
        if (node.type === "StaticBlock") {
          report("class static block (Chrome 94, Safari 16.4)");
        }
        if (node.type === "Literal" && node.regex) {
          if (node.regex.flags.includes("v")) {
            report(`regex v flag: /${node.regex.pattern}/`);
          }
          if (LOOKBEHIND.test(node.regex.pattern)) {
            report(`regex lookbehind (Safari 16.4): /${node.regex.pattern}/`);
          }
        }
        if (node.type === "Literal" && typeof node.value === "string") {
          stringLookbehind ||= LOOKBEHIND.test(node.value);
        }
        const source =
          ((node.type === "ImportDeclaration" ||
            node.type === "ExportNamedDeclaration" ||
            node.type === "ExportAllDeclaration" ||
            node.type === "ImportExpression") &&
            node.source?.value) ||
          (node.type === "CallExpression" &&
            node.callee?.type === "Identifier" &&
            node.callee.name === "require" &&
            node.arguments?.[0]?.type === "Literal" &&
            node.arguments[0].value);
        if (typeof source === "string") enqueue(source, file);
      },
      walk.base,
    );
    if (stringLookbehind && !LOOKBEHIND_PROBE.test(src)) {
      report(
        "builds a lookbehind RegExp without a support probe (Safari 16.4)",
      );
    }
    for (const match of src.match(FORBIDDEN_METHOD) || []) report(match);
  }
  return { problems, files: seen.size };
};

describe("browser compatibility floor", () => {
  it.each(["marked", "marked-cjk-friendly"])(
    "pins %s to an exact version",
    name => {
      // A range lets consumers resolve a newer release than the one tested here.
      expect(pkg.dependencies[name]).toMatch(/^\d+\.\d+\.\d+$/);
    },
  );

  it("dependencies use no syntax or built-ins above the floor", () => {
    const { problems, files } = scanDependencies();
    expect(files).toBeGreaterThan(Object.keys(pkg.dependencies).length);
    expect(problems).toEqual([]);
  });

  it("renders when built-ins above the floor are missing", async () => {
    const removed: Array<[object, string, PropertyDescriptor]> = [];
    const remove = (target: object, key: string) => {
      const descriptor = Object.getOwnPropertyDescriptor(target, key);
      if (descriptor) {
        removed.push([target, key, descriptor]);
        delete (target as Record<string, unknown>)[key];
      }
    };
    const content = [
      "# 标题",
      "参见[文档][1]与 <https://ant.design>，**加粗**、*斜体*、~~删除~~、`code`。",
      "",
      "| a | b |\n|---|---|\n| 1 | 2 |",
      "",
      "- [x] 任务\n- 列表",
      "",
      "> 引用",
      "",
      "$$E = mc^2$$",
      "",
      "```js\nconst a = 1;\n```",
      "",
      "[1]: https://x.antdv-next.com",
    ].join("\n");
    const parseAll = () => {
      const parser = new Parser({ config: { extensions: Latex() } });
      return [
        parser.parse(content),
        parser.parse(content.slice(0, 60)),
        parser.lex(content).length,
      ];
    };
    const renderAll = async () => {
      const config = { extensions: Latex() };
      const purify = DOMPurify as unknown as { sanitize?: unknown };
      const originalSanitize = purify.sanitize;
      let ssrHtml = "";
      purify.sanitize = undefined;
      try {
        ssrHtml = await renderToString(h(XMarkdown, { content, config }));
      } finally {
        purify.sanitize = originalSanitize;
      }
      const full = mount(XMarkdown, { props: { content, config } });
      const streamed = mount(XMarkdown, {
        props: { content: content.slice(0, 60), config, streaming: true },
      });
      const html = [full.html(), streamed.html(), ssrHtml];
      full.unmount();
      streamed.unmount();
      return html;
    };

    const expectedParsed = parseAll();
    const expectedHtml = await renderAll();
    const origHasOwn = Object.hasOwn;
    let hasOwnDeleted = false;
    let actualParsed: ReturnType<typeof parseAll> | undefined;
    let guardThrew = false;
    let actualHtml: string[] | undefined;
    try {
      for (const [object, key] of FORBIDDEN_GLOBALS) {
        remove(globalThis[object], key);
      }
      for (const [object, key] of FORBIDDEN_PROTO) {
        remove(globalThis[object].prototype, key);
      }
      remove(globalThis, "structuredClone");
      hasOwnDeleted = (Object as { hasOwn?: unknown }).hasOwn === undefined;
      // Pure JS parse path (marked, Latex plugin, linkify-it, reference links)
      // runs with Object.hasOwn completely deleted.
      actualParsed = parseAll();

      // jsdom 28 (with webidl-conversions and cssstyle) uses Object.hasOwn and
      // String.prototype.toWellFormed inside its Node DOM/CSS implementation.
      // Guard both so only the test harness may call them while any call from
      // x-markdown or its runtime dependencies still throws.
      const isHarnessCaller = () => {
        const callerLine = (new Error().stack ?? "").split("\n")[3] ?? "";
        return /[\\/](?:jsdom|webidl-conversions|cssstyle)[\\/]lib[\\/]/.test(
          callerLine,
        );
      };
      const origToWellFormed = removed.find(
        ([target, key]) =>
          target === String.prototype && key === "toWellFormed",
      )?.[2].value as ((this: string) => string) | undefined;
      Object.defineProperty(Object, "hasOwn", {
        configurable: true,
        writable: true,
        value(obj: object, prop: PropertyKey) {
          if (isHarnessCaller()) return origHasOwn.call(Object, obj, prop);
          throw new TypeError("Object.hasOwn is not a function");
        },
      });
      if (origToWellFormed) {
        Object.defineProperty(String.prototype, "toWellFormed", {
          configurable: true,
          writable: true,
          value(this: string) {
            if (isHarnessCaller()) return origToWellFormed.call(this);
            throw new TypeError("toWellFormed is not a function");
          },
        });
      }
      try {
        Object.hasOwn({}, "a");
      } catch (error) {
        guardThrew = error instanceof TypeError;
      }
      actualHtml = await renderAll();
    } finally {
      for (const [target, key, descriptor] of removed) {
        Object.defineProperty(target, key, descriptor);
      }
    }
    expect(hasOwnDeleted).toBe(true);
    expect(actualParsed).toEqual(expectedParsed);
    expect(guardThrew).toBe(true);
    expect(actualHtml).toEqual(expectedHtml);
  });
});
