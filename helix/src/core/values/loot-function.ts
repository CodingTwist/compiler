import { ItemValue } from "./item";
import { hasStructuredData } from "./item/state";
import { normalizeId } from "../../versions/registry";
import type { NbtInput, NbtPath } from "./nbt";
import type { Id } from "./id";
import type { Enchantment } from "./resource.generated";
import type { TellrawPart } from "../frontend/nodes/tellraw_part";
import { asItem, type ItemLike } from "./item/like";

/** A line of lore: plain text, one span, or spans run together. */
export type LoreLine = string | TellrawPart | TellrawPart[];

/** Which entity of a loot context a function reads from. */
export type LootEntity = "this" | "attacker" | "direct_attacker" | "attacking_player";

/** A roll/count value: an exact int or an inclusive `{min,max}` range. */
export type NumberProvider = number | { min: number; max: number };

/** A loot function's input: fixed JSON, or `set_components` from an item. */
export type LootFunctionSpec =
  | { kind: "json"; json: Record<string, unknown> }
  | { kind: "set_components"; item: ItemValue }
  | { kind: "set_custom_data"; tag: NbtInput }
  | { kind: "set_lore"; lines: LoreLine[]; entity: LootEntity };

/**
 * A loot function: a transform on a generated item stack. Shared by loot tables and
 * {@link ItemModifier}s.
 *
 *   LootFunction.setCount(4)
 *   LootFunction.setComponents(Item.DIAMOND_SWORD.named("Excalibur"))
 */
export class LootFunction {
  private constructor(readonly spec: LootFunctionSpec) {}

  private static json(json: Record<string, unknown>): LootFunction {
    return new LootFunction({ kind: "json", json });
  }

  /** `minecraft:set_count` - set (or, with `add`, increment) the stack size. */
  static setCount(count: NumberProvider, add = false): LootFunction {
    return LootFunction.json({
      function: "minecraft:set_count",
      count,
      ...(add ? { add: true } : {}),
    });
  }

  /** `minecraft:set_components`: applies `item`'s components, the same ones `give` would. */
  static setComponents(item: ItemLike): LootFunction {
    return new LootFunction({ kind: "set_components", item: asItem(item) });
  }

  /**
   * `minecraft:set_enchantments`: sets each enchantment to a level; level 0 removes it.
   * With `add`, levels add to the current ones.
   */
  static setEnchantments(
    levels: [Enchantment, number][],
    add = false,
  ): LootFunction {
    return LootFunction.json({
      function: "minecraft:set_enchantments",
      enchantments: Object.fromEntries(levels.map(([e, l]) => [e.render(), l])),
      ...(add ? { add: true } : {}),
    });
  }

  /** `minecraft:set_custom_data`: merges `tag` into the stack's `custom_data`. */
  static setCustomData(tag: NbtInput): LootFunction {
    return new LootFunction({ kind: "set_custom_data", tag });
  }

  /**
   * `minecraft:set_lore`: replaces the lore with `lines`.
   *
   * Score, selector and NBT spans are filled in as `entity` when the function runs, so
   * `item modify` can write live values into a tooltip.
   */
  static setLore(lines: LoreLine[], entity: LootEntity = "this"): LootFunction {
    return new LootFunction({ kind: "set_lore", lines, entity });
  }

  /**
   * `minecraft:copy_custom_data` from storage `id`: copies each `[from, to]` path into the
   * stack's `custom_data`. The only way to write a runtime value onto a player's item.
   */
  static copyCustomData(
    id: Id,
    paths: [from: NbtPath, to: NbtPath][],
    op: "replace" | "append" | "merge" = "replace",
  ): LootFunction {
    return LootFunction.json({
      function: "minecraft:copy_custom_data",
      source: { type: "minecraft:storage", source: id.render() },
      ops: paths.map(([from, to]) => ({ source: from.render(), target: to.render(), op })),
    });
  }

  /** `minecraft:enchant_with_levels` - enchant as if at `levels` (optionally `treasure`). */
  static enchantWithLevels(
    levels: NumberProvider,
    treasure = false,
  ): LootFunction {
    return LootFunction.json({
      function: "minecraft:enchant_with_levels",
      levels,
      ...(treasure ? { options: "#minecraft:on_random_loot" } : {}),
    });
  }

  /**
   * `minecraft:set_item`: changes the stack's item type, keeping its count and components.
   * Takes a bare item: the function sets only the type, so components on `item` would be lost.
   */
  static setItem(like: ItemLike): LootFunction {
    const item = asItem(like);
    if (hasStructuredData(item.s) || item.s.subPredicates.length)
      throw new Error(`LootFunction.setItem sets only the item type; drop the components from ${item.baseId()} and add them with setComponents`);
    return LootFunction.json({ function: "minecraft:set_item", item: item.baseId() });
  }

  /** `minecraft:furnace_smelt` - replace with the item's smelting result. */
  static furnaceSmelt(): LootFunction {
    return LootFunction.json({ function: "minecraft:furnace_smelt" });
  }

  /**
   * Escape hatch: a function by id with prebuilt fields, e.g. `LootFunction.of("set_name",
   * { name: "Boss Loot" })`.
   */
  static of(fn: string, fields: Record<string, unknown> = {}): LootFunction {
    return LootFunction.json({ function: normalizeId(fn), ...fields });
  }
}
