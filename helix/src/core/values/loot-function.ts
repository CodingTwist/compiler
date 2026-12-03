import { hasStructuredData } from "./item/state";
import { normalizeId } from "../../versions/registry";
import type { NbtInput, NbtPath } from "./nbt";
import type { Id } from "./id";
import type { Enchantment } from "./resource.generated";
import { asItem, type ItemLike } from "./item/like";
import type { TextLike } from "./schema/shape";
import { resolveItems } from "./schema/resolve";
import {
  LOOT_FUNCTIONS,
  type LootFunctionArgs,
} from "./schema/vanilla.generated";

/** A line of lore: plain text, one span, or spans run together. */
export type LoreLine = TextLike;

/** Which entity of a loot context a function reads from. */
export type LootEntity =
  | "this"
  | "attacker"
  | "direct_attacker"
  | "attacking_player";

/** A roll/count value: an exact int or an inclusive `{min,max}` range. */
export type NumberProvider = number | { min: number; max: number };

/** A loot function's input: a vanilla function's typed arguments, or one of the shortcuts below. */
export type LootFunctionSpec =
  | { kind: "vanilla"; id: keyof LootFunctionArgs; args: object }
  | { kind: "raw"; json: Record<string, unknown> }
  | { kind: "set_lore"; lines: LoreLine[]; entity: LootEntity }
  | { kind: "enchant_with_levels"; levels: NumberProvider; treasure: boolean };

/**
 * A loot function: a transform on a generated item stack. Shared by loot tables and
 * {@link ItemModifier}s.
 *
 *   LootFunction.setCount(4)
 *   LootFunction.of("set_name", { name: text("Excalibur"), target: "item_name" })
 */
export class LootFunction {
  private constructor(readonly spec: LootFunctionSpec) {}

  /**
   * Any vanilla loot function, with its arguments typed from vanilla-mcdoc. Keys are camelCase;
   * renamed keys and changed forms are written per version, and one the target lacks throws.
   */
  static of<K extends keyof LootFunctionArgs>(
    id: K | `minecraft:${K}`,
    ...args: object extends LootFunctionArgs[K]
      ? [LootFunctionArgs[K]?]
      : [LootFunctionArgs[K]]
  ): LootFunction {
    const bare = id.replace(/^minecraft:/, "") as K;
    if (!(bare in LOOT_FUNCTIONS))
      throw new Error(
        `no vanilla loot function ${id}; use LootFunction.raw for others`,
      );
    return new LootFunction({
      kind: "vanilla",
      id: bare,
      args: resolveItems(args[0] ?? {}),
    });
  }

  /** A function by id with prebuilt JSON fields, for ones vanilla doesn't have. */
  static raw(fn: string, fields: Record<string, unknown> = {}): LootFunction {
    return new LootFunction({
      kind: "raw",
      json: { function: normalizeId(fn), ...fields },
    });
  }

  /** `minecraft:set_count` - set (or, with `add`, increment) the stack size. */
  static setCount(count: NumberProvider, add = false): LootFunction {
    return LootFunction.of("set_count", { count, add: add || undefined });
  }

  /** `minecraft:set_components`: applies `item`'s components, the same ones `give` would. */
  static setComponents(item: ItemLike): LootFunction {
    return LootFunction.of("set_components", { components: item });
  }

  /**
   * `minecraft:set_enchantments`: sets each enchantment to a level; level 0 removes it.
   * With `add`, levels add to the current ones.
   */
  static setEnchantments(
    levels: [Enchantment, number][],
    add = false,
  ): LootFunction {
    return LootFunction.of("set_enchantments", {
      enchantments: Object.fromEntries(levels.map(([ench, level]) => [ench.render(), level])),
      add: add || undefined,
    });
  }

  /** `minecraft:set_custom_data`: merges `tag` into the stack's `custom_data`. */
  static setCustomData(tag: NbtInput): LootFunction {
    return LootFunction.of("set_custom_data", { tag });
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
   * @internal
   */
  static copyCustomData(
    id: Id,
    paths: [from: NbtPath, to: NbtPath][],
    op: "replace" | "append" | "merge" = "replace",
  ): LootFunction {
    return LootFunction.of("copy_custom_data", {
      source: { type: "minecraft:storage", source: id.render() },
      ops: paths.map(([from, to]) => ({ source: from, target: to, op })),
    });
  }

  /** `minecraft:enchant_with_levels` - enchant as if at `levels` (optionally `treasure`). */
  static enchantWithLevels(
    levels: NumberProvider,
    treasure = false,
  ): LootFunction {
    return new LootFunction({ kind: "enchant_with_levels", levels, treasure });
  }

  /**
   * `minecraft:set_item`: changes the stack's item type, keeping its count and components.
   * Takes a bare item: the function sets only the type, so components on `item` would be lost.
   */
  static setItem(like: ItemLike): LootFunction {
    const item = asItem(like);
    if (
      hasStructuredData(item.state) ||
      item.state.subPredicates.length ||
      item.state.present.length
    )
      throw new Error(
        `LootFunction.setItem sets only the item type; drop the components from ${item.baseId()} and add them with setComponents`,
      );
    return LootFunction.of("set_item", { item: item.baseId() });
  }

  /** `minecraft:furnace_smelt` - replace with the item's smelting result. */
  static furnaceSmelt(): LootFunction {
    return LootFunction.of("furnace_smelt");
  }
}
