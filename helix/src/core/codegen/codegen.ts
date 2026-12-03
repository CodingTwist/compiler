// Builds the datapack's files: functions, tags and data JSON.
import { checkRegistryId } from "../../versions/registry";
import { attempt, collectErrors, hasErrors } from "../ir/build-errors";
import { defSource } from "../debug/sources";
import { Datapack, registryFilePath, splitDefName } from "../ir/datapack";
import { ASTNode } from "../ir/node";
import { CommandHandler, Dispatcher } from "../ir/commandhandler";
import { createCommandHandlers } from "../commands";
import { generateFunction, generateSingleNode } from "../ir/generate";
import { inlineFunctions } from "./inline";
import { groupExecutePrefixes } from "./group";
import { internReads } from "./intern-reads";
import { dedupeFunctions } from "./dedupe";
import { inferSelectorTypes } from "./infer-types";
import "../ir/lower/render"; // installs the value renderer
import { advancementJson } from "../ir/lower/advancement";
import { predicateJson } from "../ir/lower/predicate";
import { itemModifierJson, lootTableJson } from "../ir/lower/loot";
import { recipeJson } from "../ir/lower/recipe";
import { enchantmentJson } from "../ir/lower/enchantment";
import { dialogJson } from "../ir/lower/dialog";
import { biomeJson } from "../ir/lower/biome/def-json";
import { buildPackMcmeta } from "./mcmeta";

// Re-exported from their leaf home so existing importers keep working.
export { generateFunction, generateSingleNode };

export function buildDatapack(dp: Datapack): Map<string, string> {
  return collectErrors(dp, () => build(dp));
}

function build(dp: Datapack): Map<string, string> {
  const files = new Map<string, string>();
  const dispatcher = new Dispatcher(createHandlerMap());
  // A def that fails to render is recorded against the line that registered it.
  const emit = (def: object, path: string, json: () => unknown) =>
    attempt(dp, defSource(def), () =>
      files.set(path, JSON.stringify(json(), null, 2)),
    );

  // Emit any deferred authoring (e.g. animated displays) before codegen.
  dp.runFinalizers();

  // Generate all function files
  for (const fn of dp.functions.values()) {
    generateFunction(fn, dp, dispatcher);
  }

  // Generate minecraft tag files (load, tick etc.)
  for (const [tag, fnNames] of dp.tags) {
    const tagContent = {
      values: Array.from(fnNames).map((name) => `${dp.name}:${name}`),
    };
    files.set(
      `data/minecraft/${dp.version.paths.functionTag}/${tag}.json`,
      JSON.stringify(tagContent, null, 2),
    );
  }

  // Emit registered predicate JSON files (version-aware folder + values).
  for (const [name, predicate] of dp.predicateDefs) {
    emit(predicate, defPath(dp, dp.version.paths.predicate, name), () =>
      predicateJson(predicate, dp.version),
    );
  }

  // Emit registered advancement JSON files (version-aware folder + values).
  for (const [name, advancement] of dp.advancementDefs) {
    emit(advancement, defPath(dp, dp.version.paths.advancement, name), () =>
      advancementJson(advancement, dp.version),
    );
  }

  // Emit registered loot tables, item modifiers and recipes (version-aware folders).
  for (const [name, table] of dp.lootTableDefs) {
    emit(table, defPath(dp, dp.version.paths.lootTable, name), () =>
      lootTableJson(table, dp.version),
    );
  }
  for (const [name, modifier] of dp.itemModifierDefs) {
    emit(modifier, defPath(dp, dp.version.paths.itemModifier, name), () =>
      itemModifierJson(modifier, dp.version),
    );
  }
  for (const [name, recipe] of dp.recipeDefs) {
    emit(recipe, defPath(dp, dp.version.paths.recipe, name), () =>
      recipeJson(recipe, dp.version),
    );
  }

  for (const [name, def] of dp.enchantmentDefs) {
    emit(def, defPath(dp, "enchantment", name), () =>
      enchantmentJson(def, dp.version),
    );
  }
  for (const [name, def] of dp.dialogDefs) {
    emit(def, defPath(dp, "dialog", name), () => dialogJson(def, dp.version));
  }

  // Emit biomes. A namespaced name overrides another pack's biome (usually vanilla's).
  for (const [name, biome] of dp.biomeDefs) {
    const { namespace, path } = splitDefName(dp, name);
    emit(
      biome,
      `data/${namespace}/${dp.version.paths.worldgen}/biome/${path}.json`,
      () => biomeJson(biome, dp.version),
    );
  }

  // Emit registry tags. The folder is plural before 1.21 (`tags/blocks`), singular after.
  // The key is `<registry>/<name>`, and the name may be nested.
  for (const [key, tag] of dp.registryTagDefs) {
    const folder = dp.version.singularFolders
      ? tag.registry
      : `${tag.registry}s`;
    const name = key.slice(tag.registry.length + 1);
    emit(tag, defPath(dp, `tags/${folder}`, name), () => {
      for (const value of tag.values) {
        const isTag = value.startsWith("#");
        checkRegistryId(
          dp.version,
          isTag ? `tag/${tag.registry}` : tag.registry,
          isTag ? value.slice(1) : value,
          `"${value}" in tag ${key}`,
        );
      }
      return { replace: tag.replace, values: tag.values };
    });
  }

  // Emit raw registry files (dimensions, worldgen, damage types, ...) verbatim.
  for (const [key, json] of dp.registryFileDefs) {
    files.set(registryFilePath(dp, key), JSON.stringify(json, null, 2));
  }

  // Every error is in by now; stop before the passes read half-built output.
  if (hasErrors(dp)) return new Map();

  // JSON may name functions, so inline once it's all rendered. Function files go first.
  if (dp.optimize.inline !== false) inlineFunctions(dp, files.values());
  if (dp.optimize.group !== false) groupExecutePrefixes(dp);
  if (dp.optimize.dedupe !== false) dedupeFunctions(dp, files.values());
  if (dp.optimize.inferTypes !== false) inferSelectorTypes(dp);
  if (dp.optimize.internReads !== false) internReads(dp, files);
  const out = new Map<string, string>();
  for (const [name, content] of dp.files) {
    out.set(
      `data/${dp.name}/${dp.version.paths.function}/${name}.mcfunction`,
      content,
    );
  }
  for (const [path, content] of files) out.set(path, content);
  out.set("pack.mcmeta", JSON.stringify(buildPackMcmeta(dp), null, 2));
  return out;
}

/**
 * `data/<ns>/<folder>/<path>.json` for a registered name. A namespaced name (`minecraft:x`)
 * writes outside this pack, which is how a pack replaces a vanilla file.
 */
function defPath(dp: { name: string }, folder: string, name: string): string {
  const { namespace, path } = splitDefName(dp, name);
  return `data/${namespace}/${folder}/${path}.json`;
}

export function createHandlerMap(): Map<ASTNode["type"], CommandHandler> {
  return new Map(createCommandHandlers().map((handler) => [handler.type, handler]));
}
