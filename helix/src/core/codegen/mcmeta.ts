// Builds `pack.mcmeta`.
import { Datapack } from "../ir/datapack";
import { PackFormatSpec } from "../../versions/profile";
import { textJson } from "../ir/lower/item/text";

// Newer versions require a min/max pack format range instead of a single number.
// `spec` picks the datapack or resource pack format; the filter is the datapack's only.
export function buildPackMcmeta(
  dp: Datapack,
  spec: PackFormatSpec = dp.version.pack,
): { pack: Record<string, unknown>; filter?: { block: unknown[] } } {
  const { description, filter } = dp.packMeta;
  // Only the default carries the credit; an author-set description is left as written.
  const desc =
    description === undefined
      ? `${dp.name}\nCreated using Helix`
      : textJson(description);
  const pack =
    spec.kind === "scalar"
      ? { pack_format: spec.value, description: desc }
      : { description: desc, min_format: spec.min, max_format: spec.max };
  return filter.length && spec === dp.version.pack
    ? { pack, filter: { block: filter } }
    : { pack };
}
