// Lowers a `Block` to its command text, predicate JSON and block-state compound per version.
import type { VersionProfile } from "../../../versions/profile";
import type { BlockValue } from "../../values/block";
import { DV } from "../../values/entity-versions.generated";
import { toSnbt } from "./nbt/snbt";

/** 26.3: block state compounds use `id`/`properties`. ponytail: gated after 26.2; the exact 26.3 snapshot is unchecked. */
const BLOCK_STATE_ID_DATA_VERSION = 4904;

const blockData = (block: BlockValue, version: VersionProfile): string =>
  typeof block.nbt === "string" ? block.nbt : toSnbt(block.nbt!, version);

/** `minecraft:furnace[facing=north]{...}`: id, states and block-entity data. */
export function blockString(block: BlockValue, version: VersionProfile): string {
  let out = block.baseId();
  const entries = Object.entries(block.states);
  if (entries.length > 0) {
    out += `[${entries.map(([key, value]) => `${key}=${value}`).join(",")}]`;
  }
  if (block.nbt !== undefined) out += blockData(block, version);
  return out;
}

/** `b` as `block_predicate` JSON: id or tag, state values and block-entity data. */
export function blockPredicate(
  block: BlockValue,
  version: VersionProfile,
): Record<string, unknown> {
  const id = block.baseId();
  const tag = id.startsWith("#");
  let out: Record<string, unknown>;
  if (version.dataVersion >= DV["1.20.5"]) out = { blocks: id };
  else if (tag) out = { tag: id.slice(1) };
  else if (version.dataVersion >= DV["1.17"]) out = { blocks: [id] };
  else out = { block: id };
  const entries = Object.entries(block.states);
  if (entries.length > 0) {
    out.state = Object.fromEntries(entries.map(([key, value]) => [key, String(value)]));
  }
  if (block.nbt !== undefined) out.nbt = blockData(block, version);
  return out;
}

/**
 * The compound form for `block_display` and `block_state` fields: `{Name, Properties}`,
 * or `{id, properties}` from 26.3, which rejects the old keys.
 */
export function blockStateJson(
  block: BlockValue,
  version: VersionProfile,
): Record<string, string | Record<string, string>> {
  const [name, props] =
    version.dataVersion >= BLOCK_STATE_ID_DATA_VERSION
      ? ["id", "properties"]
      : ["Name", "Properties"];
  const entries = Object.entries(block.states);
  const state: Record<string, string | Record<string, string>> = {
    [name]: block.baseId(),
  };
  if (entries.length > 0)
    state[props] = Object.fromEntries(entries.map(([key, value]) => [key, String(value)]));
  return state;
}
