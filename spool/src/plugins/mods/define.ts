import {
  CONDITION_PROPERTIES,
  Item,
  ItemModel,
  ItemModifier,
  LootFunction,
} from "@helix-mc/helix";
import type { Datapack, EnchantmentDef } from "@helix-mc/helix";
import { inertItem } from "../../inert";
import type { ModDef, ModParts, Mods, ModSetSpec, ModsSpec } from "./types";

/**
 * Registers one mod: its enchantment `name` (default the mod's id), its item, and the modifiers
 * that install and remove it. `supportedItems` is every item it fits, so one mod can go on several.
 */
export function defineMod(
  dp: Datapack,
  def: ModDef,
  opts: { name?: string; supportedItems: EnchantmentDef["supportedItems"] },
): ModParts {
  const name = opts.name ?? def.id;
  const enchantment = dp.enchantment(name, {
    description: def.name,
    supportedItems: opts.supportedItems,
    slots: ["mainhand", "offhand"],
    effects: def.effects ?? {},
  });
  // The custom_data key is what existing mod items in a world are matched by; keep it.
  const item = inertItem(def.look)
    .itemName(def.name)
    .lore(def.lore)
    .customData({ workbench_mod: def.id });
  const set = (level: number) =>
    new ItemModifier().apply(
      LootFunction.setEnchantments([[enchantment, level]]),
    );
  return {
    def,
    item,
    enchantment,
    install: dp.itemModifier(`${name}_install`, set(1)),
    remove: dp.itemModifier(`${name}_remove`, set(0)),
  };
}

/** One item's mods: which registered mods go on `base`, and their bench slots. Registers nothing. */
export function modSet(spec: ModSetSpec): Mods {
  const all = spec.slots.map((slot) => slot.part);
  const get = (id: string) => {
    const mod = all.find((part) => part.def.id === id);
    if (!mod) throw new Error(`No mod "${id}"`);
    return mod;
  };
  const conflicts = (spec.conflicts ?? []).map(
    ([first, second]) => [get(first), get(second)] as const,
  );
  const fitted = (mod: ModParts) =>
    spec.base.copy().hasEnchantment(mod.enchantment);

  return {
    base: spec.base,
    all,
    conflicts,
    get,
    slotOf: (mod) => spec.slots.find((slot) => slot.part === mod)!.at,
    fitted,
    stack: (...ids) => {
      const pair = conflicts.find(
        ([first, second]) => ids.includes(first.def.id) && ids.includes(second.def.id),
      );
      if (pair)
        throw new Error(
          `Mods "${pair[0].def.id}" and "${pair[1].def.id}" don't fit together`,
        );
      return ids.reduce(
        (item, id) => item.enchant(get(id).enchantment, 1),
        spec.base.copy(),
      );
    },
    overlays: (model) =>
      all.map((mod) =>
        ItemModel.condition(
          CONDITION_PROPERTIES.COMPONENT,
          model(mod),
          ItemModel.empty(),
          {
            predicate: "minecraft:enchantments",
            value: [{ enchantments: mod.enchantment.render() }],
          },
        ),
      ),
  };
}

/** Registers mods only `spec.base` takes, each named `<prefix>_<id>`, and returns them as its set. */
export function defineMods<S extends string>(
  dp: Datapack,
  spec: ModsSpec<S>,
): Mods {
  return modSet({
    base: spec.base,
    slots: spec.mods.map((def) => ({
      part: defineMod(dp, def, {
        name: `${spec.prefix ?? "mod"}_${def.id}`,
        supportedItems: spec.base,
      }),
      at: spec.sockets[def.socket],
    })),
    conflicts: spec.conflicts,
  });
}
