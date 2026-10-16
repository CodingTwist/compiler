import { CONDITION_PROPERTIES, Item, ItemModel, ItemModifier, LootFunction } from "helix";
import type { Datapack } from "helix";
import type { ModParts, Mods, ModsSpec } from "./types";

/** Registers each mod's enchantment, item, and the modifiers that install and remove it. */
export function defineMods<S extends string>(dp: Datapack, spec: ModsSpec<S>): Mods<S> {
  const base = spec.base.baseId();
  const all = spec.mods.map((def): ModParts<S> => {
    const name = `${spec.prefix ?? "mod"}_${def.id}`;
    const enchantment = dp.enchantment(name, {
      description: def.name,
      supportedItems: base,
      slots: ["mainhand", "offhand"],
      effects: def.effects ?? {},
    });
    // The custom_data key is what existing mod items in a world are matched by; keep it.
    const item = Item("minecraft:iron_nugget").itemName(def.name).lore(def.lore).model(def.look).customData({ workbench_mod: def.id });
    const set = (level: number) => new ItemModifier().apply(LootFunction.setEnchantments([[enchantment, level]]));
    return {
      def,
      item,
      enchantment,
      install: dp.itemModifier(`${name}_install`, set(1)),
      remove: dp.itemModifier(`${name}_remove`, set(0)),
    };
  });

  const get = (id: string) => {
    const m = all.find((p) => p.def.id === id);
    if (!m) throw new Error(`No mod "${id}"`);
    return m;
  };
  for (const pair of spec.conflicts ?? []) pair.forEach(get);
  const clash = (ids: readonly string[]) => spec.conflicts?.find(([a, b]) => ids.includes(a) && ids.includes(b));

  return {
    spec,
    all,
    get,
    fitted: (m) => spec.base.copy().hasEnchantment(m.enchantment),
    stack: (...ids) => {
      const pair = clash(ids);
      if (pair) throw new Error(`Mods "${pair[0]}" and "${pair[1]}" don't fit together`);
      return ids.reduce((item, id) => item.enchant(get(id).enchantment, 1), spec.base.copy());
    },
    overlays: (model) =>
      all.map((m) =>
        ItemModel.condition(CONDITION_PROPERTIES.COMPONENT, model(m), ItemModel.empty(), {
          predicate: "minecraft:enchantments",
          value: [{ enchantments: m.enchantment.render() }],
        }),
      ),
  };
}
