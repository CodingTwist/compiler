// A markdown-it plugin that makes a fenced code block the *single source of
// truth* for both the shown source and the compiled datapack output.
//
// Write a block tagged `ts compile`:
//
//     ```ts compile
//     const dp = new Datapack("demo", v1_20_4);
//     // ...author against helix's public API...
//     ```
//
// At build time this plugin runs that exact code through the helix compiler
// (`buildDatapack`, in-memory) and rewrites the block into the original source
// followed by a `::: code-group` of every emitted file, plus an "Open in
// playground" link carrying the same files.
//
// Split a block into files with `// @filename: <name>.ts` lines. Text before the
// first marker is main.ts, which must leave a top-level `dp`; the others are
// imported from it with relative paths (`import "./wand"`). Bundling and running
// happen in compile-runner.mjs, the same code the playground uses.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ENTRY } from "../playground/bundle.mjs";

const runner = join(
  dirname(fileURLToPath(import.meta.url)),
  "compile-runner.mjs",
);

function compile(files) {
  try {
    const out = execFileSync(process.execPath, [runner], {
      input: JSON.stringify(files),
      encoding: "utf8",
    });
    return JSON.parse(out);
  } catch (err) {
    const detail = err.stderr?.toString() || err.message;
    throw new Error(`helix compile block failed:\n${detail}`);
  }
}

/** A block's files, split on `// @filename:` lines; the part before any marker is main.ts. */
function splitFiles(code) {
  const files = {};
  let name = ENTRY;
  let lines = [];
  const flush = () => {
    const text = lines.join("\n").replace(/^\n+|\n+$/g, "");
    if (text || name !== ENTRY) files[name] = text;
  };
  for (const line of code.split("\n")) {
    const m = /^\/\/ @filename: *(\S+\.ts) *$/.exec(line);
    if (!m) {
      lines.push(line);
      continue;
    }
    flush();
    name = m[1];
    lines = [];
  }
  flush();
  return files;
}

// mcfunction has no bundled Shiki grammar; render it as plain text so the build
// stays warning-free. JSON resources get proper highlighting.
const langFor = (path) => (path.endsWith(".json") ? "json" : "txt");

/** A `files=...` hash payload; must match playground/share.ts's decoder. */
const encodeShare = (files) =>
  "files=" + Buffer.from(JSON.stringify(files), "utf8").toString("base64url");

const fence = (lang, title, body) =>
  "```" + lang + (title ? ` [${title}]` : "") + "\n" + body + "\n```";

function expand(src) {
  return src.replace(
    /^```ts compile[^\n]*\n([\s\S]*?)\n```/gm,
    (_match, code) => {
      const files = splitFiles(code);
      const emitted = compile(files);
      const names = Object.keys(files);
      // main.ts first in the tabs, as in the playground.
      const ordered = [ENTRY, ...names.filter((n) => n !== ENTRY)].filter(
        (n) => n in files,
      );
      const source =
        names.length === 1
          ? fence("ts", "", files[ENTRY])
          : "::: code-group\n\n" +
            ordered.map((n) => fence("ts", n, files[n])).join("\n\n") +
            "\n\n:::";
      const panels = emitted
        .map(([path, content]) =>
          fence(langFor(path), path, content.replace(/\n+$/, "")),
        )
        .join("\n\n");

      return (
        source +
        "\n\n" +
        `<a class="try-it" href="/playground.html#${encodeShare(files)}">Open in playground</a>` +
        "\n\n" +
        "**Compiled output** - the real files helix emits for the code above:\n\n" +
        "::: code-group\n\n" +
        panels +
        "\n\n:::"
      );
    },
  );
}

export function compileHelix(md) {
  md.core.ruler.before("normalize", "helix-compile", (state) => {
    if (state.src.includes("```ts compile")) {
      state.src = expand(state.src);
    }
  });
}
