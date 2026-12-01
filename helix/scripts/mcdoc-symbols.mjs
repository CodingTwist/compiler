/**
 * Loads vanilla-mcdoc through Spyglass and returns its resolved symbol table: every named type
 * by absolute path, and every dispatcher's members, as Spyglass's own `McdocType` JSON.
 *
 *   const { types, dispatchers } = await loadSymbols();
 *   types["::java::data::loot::function::SetName"]   // { kind: "struct", fields: [...] }
 *   dispatchers["minecraft:loot_function"].set_name  // { kind: "reference", path: ... }
 *
 * Spyglass downloads the newest vanilla-mcdoc into ~/.cache/helix-mcdoc (shared with
 * `validateDatapack`); delete it to pick up a newer one.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function loadSymbols() {
  const core = await import("@spyglassmc/core");
  const mcdoc = await import("@spyglassmc/mcdoc");
  const je = await import("@spyglassmc/java-edition");
  const { NodeJsExternals } = await import("@spyglassmc/core/lib/nodejs.js");
  // An empty pack: Spyglass needs a project root even when only its symbols are wanted.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "helix-symbols-"));
  fs.writeFileSync(
    path.join(root, "pack.mcmeta"),
    JSON.stringify({ pack: { pack_format: 1, description: "" } }),
  );
  const cache = path.join(os.homedir(), ".cache", "helix-mcdoc");
  fs.mkdirSync(cache, { recursive: true });
  const quiet = { log() {}, warn() {}, error() {}, info() {} };
  const project = new core.Project({
    logger: quiet,
    cacheRoot: pathToFileURL(cache) + "/",
    projectRoots: [pathToFileURL(root) + "/"],
    externals: NodeJsExternals,
    initializers: [mcdoc.initialize, je.initialize],
    defaultConfig: core.ConfigService.merge(core.VanillaConfig, {
      env: { gameVersion: "26.3" },
    }),
  });
  try {
    await project.init();
    await project.ready();
    const g = project.symbols.global;
    const types = Object.fromEntries(
      Object.entries(g["mcdoc"]).map(([k, s]) => [k, s.data?.typeDef ?? null]),
    );
    const dispatchers = Object.fromEntries(
      Object.entries(g["mcdoc/dispatcher"]).map(([k, s]) => [
        k,
        Object.fromEntries(
          Object.entries(s.members ?? {}).map(([id, m]) => [
            id,
            m.data?.typeDef ?? null,
          ]),
        ),
      ]),
    );
    // BigInts (long ranges) don't survive JSON; nothing generated needs their precision.
    return JSON.parse(
      JSON.stringify({ types, dispatchers }, (_, x) =>
        typeof x === "bigint" ? Number(x) : x,
      ),
    );
  } finally {
    await project.close?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
