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
export function lowerNbt(x: unknown, version: VersionProfile): NbtInput | undefined {
  if (x instanceof EntityNbtValue) {
    const out = renderFields(x.schema, x.fields, version);
    // Last, so a passenger reads as "the NBT, then what it is".
    if (x.withId && x.entity) out.id = x.entity;
    return out;
  }
  if (x instanceof BlockEntityNbtValue)
    return renderFields(x.schema, x.fields, version);
  if (x instanceof NbtValue) return x.value;
  if (x instanceof NestedNbt) return renderFields(x.schema, x.fields, version);
  if (x instanceof NbtText)
    return atLeast(version, "1.21.5")
      ? (textObj(x.text) as NbtInput)
      : JSON.stringify(textObj(x.text));
  if (x instanceof BlockStateNbt) return blockStateJson(x.block, version);
  if (x instanceof EffectIdNbt) return effectId(x, version);
  if (x instanceof PotDecorations) {
    const sides = x.sides;
    return atLeast(version, "26.3")
      ? { ...sides }
      : [sides.back, sides.left, sides.right, sides.front].filter(
          (id): id is string => id !== undefined,
        );
  }
  return undefined;
}

function effectId(x: EffectIdNbt, version: VersionProfile): NbtInput {
  const id = x.effect.render();
  if (atLeast(version, "1.20.2")) return id;
  const numeric = LEGACY_EFFECT_IDS[id.replace(/^minecraft:/, "")];
  if (numeric === undefined)
    throw new Error(
      `${id} has no pre-1.20.2 numeric id - it did not exist on that version`,
    );
  return numeric;
}

/** The top-level keys `n` renders on `v`, or `undefined` for raw SNBT or anything else. */
export function nbtKeys(nbt: NbtValue, version: VersionProfile): string[] | undefined {
  if (nbt instanceof EntityNbtValue || nbt instanceof BlockEntityNbtValue)
    return Object.keys(renderFields(nbt.schema, nbt.fields, version));
  return nbt.keys();
}
