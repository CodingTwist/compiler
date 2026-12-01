// Lowers a `Block` to its command text, predicate JSON and block-state compound per version.
import type { VersionProfile } from "../../../versions/profile";
import type { BlockValue } from "../../values/block";
import { DV } from "../../values/entity-versions.generated";
import { toSnbt } from "./nbt/snbt";

/** 26.3: block state compounds use `id`/`properties`. ponytail: gated after 26.2; the exact 26.3 snapshot is unchecked. */
const BLOCK_STATE_ID_DATA_VERSION = 4904;

const blockData = (b: BlockValue, v: VersionProfile): string =>
  typeof b.nbt === "string" ? b.nbt : toSnbt(b.nbt!, v);

/** `minecraft:furnace[facing=north]{...}`: id, states and block-entity data. */
export function blockString(b: BlockValue, v: VersionProfile): string {
  let out = b.baseId();
  const entries = Object.entries(b.states);
  if (entries.length > 0) {
    out += `[${entries.map(([k, s]) => `${k}=${s}`).join(",")}]`;
  }
  if (b.nbt !== undefined) out += blockData(b, v);
  return out;
}

/** `b` as `block_predicate` JSON: id or tag, state values and block-entity data. */
export function blockPredicate(
  b: BlockValue,
  v: VersionProfile,
): Record<string, unknown> {
  const id = b.baseId();
  const tag = id.startsWith("#");
  let out: Record<string, unknown>;
  if (v.dataVersion >= DV["1.20.5"]) out = { blocks: id };
  else if (tag) out = { tag: id.slice(1) };
  else if (v.dataVersion >= DV["1.17"]) out = { blocks: [id] };
  else out = { block: id };
  const entries = Object.entries(b.states);
  if (entries.length > 0) {
    out.state = Object.fromEntries(entries.map(([k, s]) => [k, String(s)]));
  }
  if (b.nbt !== undefined) out.nbt = blockData(b, v);
  return out;
}

/**
 * The compound form for `block_display` and `block_state` fields: `{Name, Properties}`,
 * or `{id, properties}` from 26.3, which rejects the old keys.
 */
export function blockStateJson(
  b: BlockValue,
  v: VersionProfile,
): Record<string, string | Record<string, string>> {
  const [name, props] =
    v.dataVersion >= BLOCK_STATE_ID_DATA_VERSION
      ? ["id", "properties"]
      : ["Name", "Properties"];
  const entries = Object.entries(b.states);
  const state: Record<string, string | Record<string, string>> = {
    [name]: b.baseId(),
  };
  if (entries.length > 0)
    state[props] = Object.fromEntries(entries.map(([k, s]) => [k, String(s)]));
  return state;
}
