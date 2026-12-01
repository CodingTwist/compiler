/**
 * Rewrites a 26.4+ `commands.json` tree into the older `parser`/`properties` shape.
 *
 *   import { normalizeTree } from "./normalize-commands.mjs";
 *   normalizeTree(root); // mutates in place, returns root
 *
 * Every reader (gen-commands, runtime profiles) expects the older shape; old trees pass
 * through unchanged.
 */

const BRIGADIER = new Set([
  "bool",
  "integer",
  "long",
  "float",
  "double",
  "string",
]);

/** The old `parser` + `properties` for a 26.4+ `argument` object. */
function oldArgument({ type, ...props }) {
  const name = type.replace(/^minecraft:/, "");
  if (BRIGADIER.has(name))
    return { parser: `brigadier:${name}`, properties: props };
  if (type === "minecraft:entity") {
    const { single_result, players_only, ...rest } = props;
    return {
      parser: type,
      properties: {
        ...rest,
        amount: single_result ? "single" : "multiple",
        type: players_only ? "players" : "entities",
      },
    };
  }
  if (type === "minecraft:score_holder") {
    const { multiple, ...rest } = props;
    return {
      parser: type,
      properties: { ...rest, amount: multiple ? "multiple" : "single" },
    };
  }
  return { parser: type, properties: props };
}

/** Rewrites `node` and its children in place. */
export function normalizeTree(node) {
  if (node.argument) {
    const { parser, properties } = oldArgument(node.argument);
    delete node.argument;
    node.parser = parser;
    if (Object.keys(properties).length) node.properties = properties;
  }
  for (const child of Object.values(node.children ?? {})) normalizeTree(child);
  return node;
}
