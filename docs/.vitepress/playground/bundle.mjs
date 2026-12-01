// Bundles a multi-file helix program held in memory and runs it to get its `dp`.
// Shared by the browser playground (run.ts) and the build-time docs plugin
// (plugins/compile-runner.mjs), so both compile the same code the same way:
//
//   const { code, map } = await bundle(esbuild, { "main.ts": src, "items.ts": more });
//   const dp = evaluate(code, (id) => helix);

/** The file that must leave a top-level `dp`. */
export const ENTRY = "main.ts";

const NS = "pg";

/** `spec` imported from `from`, as a key of `files`, or undefined. */
function resolveIn(files, from, spec) {
  const parts = from.split("/").slice(0, -1);
  for (const seg of spec.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  const base = parts.join("/");
  return [base, `${base}.ts`, `${base}/index.ts`].find((p) => p in files);
}

/**
 * Bundles `files` (name to TypeScript source) from {@link ENTRY} into one CommonJS body.
 * Relative imports resolve between the files; bare ones like `helix` are left to the
 * `require` that {@link evaluate} is given. `esbuild` is esbuild or esbuild-wasm.
 */
export async function bundle(esbuild, files, { sourcemap = false } = {}) {
  if (!(ENTRY in files)) throw new Error(`There must be a ${ENTRY}.`);
  const plugin = {
    name: "playground-files",
    setup(b) {
      b.onResolve({ filter: /.*/ }, (args) => {
        if (args.kind === "entry-point") return { path: ENTRY, namespace: NS };
        if (!/^\.\.?\//.test(args.path))
          return { path: args.path, external: true };
        const path = resolveIn(files, args.importer, args.path);
        if (!path)
          return {
            errors: [{ text: `No file ${args.path} (from ${args.importer})` }],
          };
        return { path, namespace: NS };
      });
      b.onLoad({ filter: /.*/, namespace: NS }, (args) => ({
        // `typeof` so a missing `dp` reaches evaluate's clear error, not a ReferenceError.
        contents:
          args.path === ENTRY
            ? `${files[ENTRY]}\n;export const __dp = typeof dp === "undefined" ? undefined : dp;`
            : files[args.path],
        loader: "ts",
      }));
    },
  };
  const out = await esbuild.build({
    entryPoints: [ENTRY],
    bundle: true,
    write: false,
    format: "cjs",
    target: "es2020",
    outfile: "out.js",
    sourcemap: sourcemap ? "external" : false,
    logLevel: "silent",
    plugins: [plugin],
  });
  const text = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext))?.text;
  return { code: text(".js"), map: sourcemap ? text(".js.map") : undefined };
}

/**
 * Runs a {@link bundle}d body and returns its `dp`. `globals` become free names the code
 * can use without importing them.
 */
export function evaluate(code, require, globals = {}) {
  const names = Object.keys(globals);
  const module = { exports: {} };
  new Function("module", "exports", "require", ...names, code)(
    module,
    module.exports,
    require,
    ...names.map((n) => globals[n]),
  );
  const dp = module.exports.__dp;
  if (dp === undefined)
    throw new Error(
      `${ENTRY} must leave a top-level \`dp\` (a built Datapack).`,
    );
  return dp;
}

/** The files in a source map's `sources`, as playground file names. */
export const sourceName = (s) => s.replace(new RegExp(`^${NS}:`), "");
