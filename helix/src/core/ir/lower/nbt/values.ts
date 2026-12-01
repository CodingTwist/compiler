// Lowers NBT-shaped values (text, block states, effect ids, ...) to plain NBT for a version.
import type { VersionProfile } from "../../../../versions/profile";
import {
  BlockEntityNbtValue,
  PotDecorations,
} from "../../../values/block-entity-nbt";
import { EffectIdNbt } from "../../../values/effect";
import { LEGACY_EFFECT_IDS } from "./effect-ids";
import {
  BlockStateNbt,
  EntityNbtValue,
  NbtText,
  NestedNbt,
} from "../../../values/entity-nbt";
import { NbtValue, type NbtInput } from "../../../values/nbt";
import { atLeast } from "../since";
import { blockStateJson } from "../block";
import { renderFields } from "./fields";
import { textObj } from "../item/text";

/** `x` as plain NBT for `v`, or `undefined` if it isn't an NBT-shaped value. */
export function lowerNbt(x: unknown, v: VersionProfile): NbtInput | undefined {
  if (x instanceof EntityNbtValue) {
    const out = renderFields(x.schema, x.fields, v);
    // Last, so a passenger reads as "the NBT, then what it is".
    if (x.withId && x.entity) out.id = x.entity;
    return out;
  }
  if (x instanceof BlockEntityNbtValue)
    return renderFields(x.schema, x.fields, v);
  if (x instanceof NbtValue) return x.value;
  if (x instanceof NestedNbt) return renderFields(x.schema, x.fields, v);
  if (x instanceof NbtText)
    return atLeast(v, "1.21.5")
      ? (textObj(x.text) as NbtInput)
      : JSON.stringify(textObj(x.text));
  if (x instanceof BlockStateNbt) return blockStateJson(x.block, v);
  if (x instanceof EffectIdNbt) return effectId(x, v);
  if (x instanceof PotDecorations) {
    const s = x.sides;
    return atLeast(v, "26.3")
      ? { ...s }
      : [s.back, s.left, s.right, s.front].filter(
          (id): id is string => id !== undefined,
        );
  }
  return undefined;
}

function effectId(x: EffectIdNbt, v: VersionProfile): NbtInput {
  const id = x.effect.render();
  if (atLeast(v, "1.20.2")) return id;
  const numeric = LEGACY_EFFECT_IDS[id.replace(/^minecraft:/, "")];
  if (numeric === undefined)
    throw new Error(
      `${id} has no pre-1.20.2 numeric id - it did not exist on that version`,
    );
  return numeric;
}

/** The top-level keys `n` renders on `v`, or `undefined` for raw SNBT or anything else. */
export function nbtKeys(n: NbtValue, v: VersionProfile): string[] | undefined {
  if (n instanceof EntityNbtValue || n instanceof BlockEntityNbtValue)
    return Object.keys(renderFields(n.schema, n.fields, v));
  return n.keys();
}
