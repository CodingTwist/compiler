// Registers each item once per build, in its own folder: upgrades, then the items that take them,
// then their benches. Items register before modules, so any module can use them.
import {
  Color,
  Item,
  ItemModel,
  ItemUseAnimation,
  Model,
  Selector,
  asItem,
  holdingPredicate,
} from "@helix-mc/helix";
import { text } from "@helix-mc/helix";
import type { Datapack, ItemClassRef } from "@helix-mc/helix";
import { inertItem, installKit } from "@helix-mc/spool";
import { gui, guiPlacer } from "@helix-mc/spool/plugins/gui";
import {
  defineMod,
  modBench,
  modSet,
  type BenchCarry,
} from "@helix-mc/spool/plugins/mods";
import { raycast } from "@helix-mc/spool/plugins/raycast";
import { modulePath } from "../core/module-fn";
import type { ModuleRef } from "../core/module.interface";
import { guardedRecipe } from "./guarded-recipe";
import { registerVariantRecipes } from "./variant-recipes";
import { currentBuild, declOf, getItemHandlers, itemName } from "./state";
import type {
  BenchMeta,
  CustomItemMeta,
  ItemParts,
  Rarity,
  UpgradeMeta,
  VariantParts,
} from "./types";

/** `cls`'s parts, registering it first if it hasn't been. Throws if it isn't in the build. */
export function ensureItem(cls: ItemClassRef): ItemParts {
  const build = currentBuild();
  const done = build.parts.get(cls);
  if (done) return done;
  const decl = declOf(cls);
  if (!decl)
    throw new Error(
      `${cls.name} isn't an item: decorate it with @CustomItem, @Upgrade or @Bench`,
    );
  if (!build.graph.nodes.has(asRef(cls)))
    throw new Error(
      `${decl.meta.name} isn't in this build: add it to some module's imports`,
    );
  const dp = groupOf(cls);
  const parts =
    decl.kind === "upgrade"
      ? registerUpgrade(dp, cls, decl.meta)
      : decl.kind === "bench"
        ? registerBench(dp, cls, decl.meta)
        : registerItem(dp, cls, decl.meta);
  build.parts.set(cls, parts);
  return parts;
}

// An item class is a module too; its type just can't say so.
const asRef = (cls: ItemClassRef) => cls as unknown as ModuleRef;

/** `cls`'s folder, wherever it's registered from. */
const groupOf = (cls: ItemClassRef): Datapack => {
  const { dp } = currentBuild();
  return dp.group(modulePath(dp, asRef(cls)));
};

const fail = (message: string): never => {
  throw new Error(message);
};
const giveFn = (dp: Datapack, item: Item) =>
  dp.public("give").build((asPlayer) => asPlayer.self.inventory.give(item));
const holders = (dp: Datapack, item: Item, exact?: boolean) => () =>
  Selector.allPlayers().predicate(holdingPredicate(dp, item, { exact }));

/** A fresh copy of the item `meta` declares, before its id and model. */
const baseOf = (meta: CustomItemMeta): Item =>
  meta.item
    ? meta.item.copy()
    : inertItem(meta.look.baseId()).itemName(meta.label);

/** The colour vanilla draws each rarity's name in. */
export const RARITY_COLOR: Record<Rarity, Color> = {
  common: Color.WHITE,
  uncommon: Color.YELLOW,
  rare: Color.AQUA,
  epic: Color.LIGHT_PURPLE,
};

/** Sets `item`'s rarity and adds a lore line naming it. */
const withRarity = (item: Item, rarity: Rarity): Item =>
  item.set("rarity", rarity).lore(
    text(rarity[0].toUpperCase() + rarity.slice(1))
      .color(RARITY_COLOR[rarity])
      .italic(false),
  );

/** True if some module in the build has an item handler of `kind` for `cls`. */
const hasHandler = (cls: ItemClassRef, kind: string) =>
  [...currentBuild().graph.nodes.values()].some((node) =>
    getItemHandlers(node.instance).some((handler) => handler.kind === kind && handler.item === cls),
  );

/** Base items whose own `use` ignores `consumable`, so `@OnRightClick` can't fire on them. */
const STICK_ITEMS = new Set([
  "minecraft:carrot_on_a_stick",
  "minecraft:warped_fungus_on_a_stick",
]);

function registerItem(
  dp: Datapack,
  cls: ItemClassRef,
  meta: CustomItemMeta,
): ItemParts {
  const model =
    meta.model instanceof Model
      ? dp.model(meta.name, meta.model)
      : meta.model instanceof ItemModel
        ? dp.itemDefinition(meta.name, meta.model)
        : meta.model;
  const item = baseOf(meta);
  if (!meta.vanilla)
    item
      .customData({ smithed: { id: `${currentBuild().dp.name}:${meta.name}` } })
      .matchByData();
  if (model) item.model(model);
  if (hasHandler(cls, "rightClick")) {
    if (STICK_ITEMS.has(item.baseId()))
      throw new Error(
        `${meta.name}: @OnRightClick needs an item vanilla doesn't use itself; declare it with \`look\` instead of a ${item.baseId()}`,
      );
    // Held in use but never finished, so `using_item` fires with no animation, sound or eating.
    item.consumable({
      consumeSeconds: 1e6,
      animation: ItemUseAnimation.NONE,
      hasConsumeParticles: false,
    });
  }
  // Each matches on its whole custom_data, so variants with different data stay apart.
  const variants = new Map<string, VariantParts>(
    Object.entries(meta.variants ?? {}).map(([key, make]) => {
      const made = make(item.copy());
      if (meta.rarity) withRarity(made, meta.rarity);
      return [
        key,
        {
          get item() {
            return made.copy();
          },
          give: giveFn(dp.group(key), made),
          holders: holders(dp, made, true),
        },
      ];
    }),
  );
  const variant = (key: string | number) =>
    variants.get(String(key)) ?? fail(`${meta.name} has no variant ${key}`);
  // Added after the variants copy it, so the rarity line stays last even if a variant replaces the lore.
  if (meta.rarity) withRarity(item, meta.rarity);
  const upgrades = Object.entries(meta.upgrades ?? {});
  const mods =
    upgrades.length > 0
      ? modSet({
          base: item,
          slots: upgrades.map(([at, up]) => ({
            part: ensureItem(up).mod,
            at: Number(at),
          })),
          conflicts: meta.conflicts?.map(
            ([first, second]) => [itemName(first), itemName(second)] as const,
          ),
        })
      : undefined;
  if (meta.recipe) dp.recipe(meta.name, meta.recipe(item));
  registerVariantRecipes(dp, meta, variant);
  if (meta.craft)
    guardedRecipe(dp, meta.name, meta.craft.from, item, meta.craft.count);
  if (mods)
    dp.public("give_upgrades").build((asPlayer) =>
      mods.all.forEach((mod) => asPlayer.self.inventory.give(mod.item)),
    );
  return {
    get item() {
      return item.copy();
    },
    give: giveFn(dp, item),
    holders: holders(dp, item),
    get mods() {
      return mods ?? fail(`${meta.name} takes no upgrades`);
    },
    get mod() {
      return fail(`${meta.name} isn't an @Upgrade`);
    },
    variant,
  };
}

function registerUpgrade(
  dp: Datapack,
  cls: ItemClassRef,
  meta: UpgradeMeta,
): ItemParts {
  // Every item in the build that takes it, so one enchantment serves them all.
  const bases = new Map<string, Item>();
  for (const ref of currentBuild().graph.nodes.keys()) {
    const decl = declOf(ref);
    if (
      decl?.kind === "item" &&
      Object.values(decl.meta.upgrades ?? {}).includes(cls)
    ) {
      const base = baseOf(decl.meta);
      bases.set(base.baseId(), base);
    }
  }
  const takers = [...bases.values()];
  const supportedItems =
    takers.length === 1 ? takers[0] : dp.itemTag(`${meta.name}_takers`, takers);
  const mod = defineMod(
    dp,
    {
      id: meta.name,
      look: meta.look,
      name: meta.label,
      lore: meta.lore,
      effects: meta.effects,
      ghost: meta.ghost,
    },
    { supportedItems },
  );
  if (meta.rarity) withRarity(mod.item, meta.rarity);
  return {
    get item() {
      return mod.item.copy();
    },
    give: giveFn(dp, mod.item),
    holders: holders(dp, mod.item),
    get mods() {
      return fail(`${meta.name} is an upgrade; it takes no upgrades`);
    },
    mod,
    variant: () => fail(`${meta.name} is an upgrade; it has no variants`),
  };
}

function registerBench(
  dp: Datapack,
  cls: ItemClassRef,
  meta: BenchMeta,
): ItemParts {
  const placer = guiPlacer(dp, "bench", meta);
  if (meta.rarity) withRarity(placer, meta.rarity);
  if (meta.recipe) dp.recipe(meta.name, meta.recipe(placer));
  // A module adding to the carried menu builds it in its own register, once its parts exist.
  const carried = [...currentBuild().graph.nodes.values()].some((node) =>
    getItemHandlers(node.instance).some(
      (handler) => handler.kind === "benchCarry" && handler.item === cls,
    ),
  );
  if (!carried) buildBench(cls, {});
  const give = giveFn(dp, placer);
  dp.allow("leaky-item", give, "a bench placer is meant to be placed");
  return {
    get item() {
      return placer.copy();
    },
    give,
    holders: holders(dp, placer),
    get mods() {
      return ensureItem(meta.for).mods;
    },
    get mod() {
      return fail(`${meta.name} isn't an @Upgrade`);
    },
    variant: () => fail(`${meta.name} is a bench; it has no variants`),
  };
}

/** Builds bench `cls`'s menu in its folder, with `extra` added to its carried menu. */
export function buildBench(
  cls: ItemClassRef,
  extra: Partial<BenchCarry>,
): void {
  const decl = declOf(cls);
  if (decl?.kind !== "bench") throw new Error(`${cls.name} isn't a @Bench`);
  const meta = decl.meta;
  const mods = ensureItem(meta.for).mods;
  installKit([raycast, gui]);
  // The tag `@OnTap` gives a player whose item stayed in the off hand.
  const carry = (meta.carry || Object.keys(extra).length) && {
    tag: `${itemName(meta.for)}.in_off`,
    ...meta.carry,
    ...extra,
  };
  const { title, background, look, base, out, strip, worn } = meta;
  modBench(groupOf(cls), mods, {
    title,
    background,
    look,
    filler: asItem(meta.filler),
    base,
    out,
    strip,
    worn,
    carry: carry || undefined,
  });
}
