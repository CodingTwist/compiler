// Builds the datapack's files: functions, tags and data JSON.
import { Datapack, registryFilePath, splitDefName } from "../ir/datapack";
import { ASTNode } from "../ir/node";
import { CommandHandler, Dispatcher } from "../ir/commandhandler";
import { createCommandHandlers } from "../commands";
import { generateFunction, generateSingleNode } from "../ir/generate";
import { inlineSingleCommandFunctions } from "./inline";
import { groupExecutePrefixes } from "./group";
import { internReads } from "./intern-reads";
import { inferSelectorTypes } from "./infer-types";
import "../ir/lower/render"; // installs the value renderer
import { advancementJson } from "../ir/lower/advancement";
import { predicateJson } from "../ir/lower/predicate";
import { itemModifierJson, lootTableJson } from "../ir/lower/loot";
import { recipeJson } from "../ir/lower/recipe";
import { enchantmentJson } from "../ir/lower/enchantment";
import { biomeJson } from "../ir/lower/biome/def-json";

// Re-exported from their leaf home so existing importers keep working.
export { generateFunction, generateSingleNode };

export function buildDatapack(dp: Datapack): Map<string, string> {
  const files = new Map<string, string>();
  const dispatcher = new Dispatcher(createHandlerMap());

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
    files.set(
      defPath(dp, dp.version.paths.predicate, name),
      JSON.stringify(predicateJson(predicate, dp.version), null, 2),
    );
  }

  // Emit registered advancement JSON files (version-aware folder + values).
  for (const [name, advancement] of dp.advancementDefs) {
    files.set(
      defPath(dp, dp.version.paths.advancement, name),
      JSON.stringify(advancementJson(advancement, dp.version), null, 2),
    );
  }

  // Emit registered loot tables, item modifiers and recipes (version-aware folders).
  for (const [name, table] of dp.lootTableDefs) {
    files.set(
      defPath(dp, dp.version.paths.lootTable, name),
      JSON.stringify(lootTableJson(table, dp.version), null, 2),
    );
  }
  for (const [name, modifier] of dp.itemModifierDefs) {
    files.set(
      defPath(dp, dp.version.paths.itemModifier, name),
      JSON.stringify(itemModifierJson(modifier, dp.version), null, 2),
    );
  }
  for (const [name, recipe] of dp.recipeDefs) {
    files.set(
      defPath(dp, dp.version.paths.recipe, name),
      JSON.stringify(recipeJson(recipe, dp.version), null, 2),
    );
  }

  for (const [name, def] of dp.enchantmentDefs) {
    files.set(defPath(dp, "enchantment", name), JSON.stringify(enchantmentJson(def, dp.version), null, 2));
  }

  // Emit biomes. A namespaced name overrides another pack's biome (usually vanilla's).
  for (const [name, biome] of dp.biomeDefs) {
    const { namespace, path } = splitDefName(dp, name);
    files.set(
      `data/${namespace}/${dp.version.paths.worldgen}/biome/${path}.json`,
      JSON.stringify(biomeJson(biome, dp.version), null, 2),
    );
  }

  // Emit registry tags. The folder is plural before 1.21 (`tags/blocks`), singular after.
  // The key is `<registry>/<name>`, and the name may be nested.
  for (const [key, tag] of dp.registryTagDefs) {
    const folder = dp.version.singularFolders
      ? tag.registry
      : `${tag.registry}s`;
    const name = key.slice(tag.registry.length + 1);
    files.set(
      defPath(dp, `tags/${folder}`, name),
      JSON.stringify({ replace: tag.replace, values: tag.values }, null, 2),
    );
  }

  // Emit raw registry files (dimensions, worldgen, damage types, …) verbatim.
  for (const [key, json] of dp.registryFileDefs) {
    files.set(registryFilePath(dp, key), JSON.stringify(json, null, 2));
  }

  // JSON may name functions, so inline once it's all rendered. Function files go first.
  if (dp.optimize.inline !== false)
    inlineSingleCommandFunctions(dp, files.values());
  if (dp.optimize.group !== false) groupExecutePrefixes(dp);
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
  return new Map(createCommandHandlers().map((h) => [h.type, h]));
}
