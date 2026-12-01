// Dev only: serves `helix/browser` as its own esbuild bundle and reloads the page when helix is
// rebuilt. Vite's pre-bundle would keep a stale helix until its whole cache (Monaco too) is redone.
import { build } from "esbuild";
import { createRequire } from "node:module";
import type { Plugin } from "vite";

const ID = "\0helix-browser.js";

export function helixDev(dist: string, nodeStub: string): Plugin {
  const entry = `${dist}/browser.js`;
  let code: Promise<string> | undefined;

  async function bundle(): Promise<string> {
    // Named exports must be listed: helix is CommonJS, so esbuild can't see them statically.
    const require = createRequire(import.meta.url);
    for (const k of Object.keys(require.cache))
      if (k.startsWith(dist)) delete require.cache[k];
    const names = Object.keys(require(entry)).filter((n) => n !== "default");
    const out = await build({
      stdin: {
        contents: `export { ${names.join(", ")} } from ${JSON.stringify(entry)};`,
        resolveDir: dist,
      },
      bundle: true,
      format: "esm",
      platform: "browser",
      write: false,
      logLevel: "silent",
      alias: Object.fromEntries(
        ["fs", "path", "zlib", "os", "url", "crypto", "child_process"].map(
          (m) => [m, nodeStub],
        ),
      ),
    });
    return out.outputFiles[0].text;
  }

  return {
    name: "helix-dev",
    apply: "serve",
    enforce: "pre",
    resolveId: (id) => (id === "@helix-mc/helix/browser" ? ID : undefined),
    load: (id) => (id === ID ? (code ??= bundle()) : undefined),
    configureServer(server) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      server.watcher.add(dist);
      server.watcher.on("all", (_, file) => {
        if (!file.startsWith(dist)) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          code = undefined;
          const mod = server.moduleGraph.getModuleById(ID);
          if (mod) server.moduleGraph.invalidateModule(mod);
          server.ws.send({ type: "full-reload" });
        }, 300);
      });
    },
  };
}
