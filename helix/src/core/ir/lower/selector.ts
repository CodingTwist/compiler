// Renders selectors to text; an `nbt=` filter is the version-dependent part.
import type { VersionProfile } from "../../../versions/profile";
import type { SelectorNode } from "../../commands/selector";
import { renderValue } from "./render";

/** A selector string value, quoted when it holds characters an unquoted word can't. */
function quoteWord(word: string): string {
  return /^[0-9A-Za-z_\-.+]+$/.test(word)
    ? word
    : `"${word.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * Renders a selector to text, e.g. `@e[scores={x=1..},tag=y]`. Shared by the handler,
 * argument rendering and `Selector.toString`.
 */
export function renderSelector(
  node: SelectorNode,
  version?: VersionProfile,
  opts: { existence?: boolean } = {},
): string {
  const args: string[] = [];

  if (node.scores.size > 0) {
    const scoreStr = Array.from(node.scores.entries())
      .map(([obj, range]) => `${obj.objective}=${range}`)
      .join(",");
    args.push(`scores={${scoreStr}}`);
  }

  if (node.volume && node.yBand) {
    // Both set `y`/`dy`; vanilla rejects a selector with a repeated key.
    throw new Error(
      "Selector has both a volume/span and a yBand - they both set y/dy, pick one.",
    );
  }

  if (node.origin && (node.volume?.x !== undefined || node.yBand)) {
    throw new Error(
      "Selector has both near() and a volume/yBand - they both set x/y/z, pick one.",
    );
  }
  if (node.origin)
    args.push(
      `x=${node.origin[0]}`,
      `y=${node.origin[1]}`,
      `z=${node.origin[2]}`,
    );

  if (node.volume) {
    const volume = node.volume;
    if (volume.x !== undefined) args.push(`x=${volume.x}`, `y=${volume.y}`, `z=${volume.z}`);
    args.push(`dx=${volume.dx}`, `dy=${volume.dy}`, `dz=${volume.dz}`);
  }

  if (node.distance) args.push(`distance=${node.distance}`);
  if (node.xRotation) args.push(`x_rotation=${node.xRotation}`);
  if (node.yRotation) args.push(`y_rotation=${node.yRotation}`);
  if (node.gamemode) args.push(`gamemode=${node.gamemode}`);
  for (const mode of node.notGamemodes) args.push(`gamemode=!${mode}`);
  if (node.yBand) args.push(`y=${node.yBand.y}`, `dy=${node.yBand.dy}`);

  if (node.advancements.size > 0) {
    const done = [...node.advancements].map(([id, isDone]) => `${id}=${isDone}`);
    args.push(`advancements={${done.join(",")}}`);
  }
  for (const tag of node.tags) args.push(`tag=${tag}`);
  for (const predicate of node.predicates) args.push(`predicate=${predicate}`);
  if (node.team) args.push(`team=${node.team}`);
  if (node.playerName) args.push(`name=${quoteWord(node.playerName)}`);
  // An existence test only needs one match, so `limit=1` lets the engine stop early.
  const limit =
    node.limit ?? (opts.existence && !node.picksOne() ? 1 : undefined);
  if (limit !== undefined) args.push(`limit=${limit}`);
  if (node.sort !== undefined) args.push(`sort=${node.sort}`);
  if (node.nbt) {
    // Only the version-less `Selector.toString()` path gets here without one.
    if (!version)
      throw new Error(
        "Selector.nbt() requires a version to render; use it via a version-aware command (e.g. atEntity), not toString().",
      );
    args.push(`nbt=${renderValue(node.nbt, version)}`);
  }
  // Last only to satisfy Spyglass's key-order lint; vanilla applies `type` before any other filter.
  if (node.entityType) args.push(`type=${node.entityType}`);

  return args.length > 0 ? `${node.base}[${args.join(",")}]` : node.base;
}

/**
 * Renders a selector for `if`/`unless entity`, adding `limit=1` to unbounded `@e`/`@a`.
 *
 * Only safe when the count isn't read, i.e. the chain goes on to `run`. Raw strings pass
 * through.
 */
export function renderExistence(
  sel: { build(): SelectorNode } | string,
  version?: VersionProfile,
): string {
  return typeof sel === "string"
    ? sel
    : renderSelector(sel.build(), version, { existence: true });
}
