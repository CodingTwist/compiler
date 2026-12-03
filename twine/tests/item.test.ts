import "reflect-metadata";
import { describe, it, expect } from "vitest";
// Import everything from the "helix" barrel - the same specifier twine's src uses -
// so test-built Items share one class identity with the give handler (vitest loads
// a deep `helix/dist/...` path as a separate copy, breaking `instanceof ItemValue`).
import {
  buildDatapack,
  Selector,
  Item,
  RecipeDef,
  v26_3,
} from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import { Module } from "../src/core/module.decorator";
import { DatapackFactory } from "../src/core/factory";
import { CustomItem, Upgrade } from "../src/item/decorators";
import {
  OnAttack,
  OnRightClick,
  OnTap,
  OnUse,
  WhileHeld,
} from "../src/item/handlers";
import { itemOf, withUpgrades } from "../src/item/pack";

function compile(root: new () => object) {
  const dp = DatapackFactory.create(root as never, {
    name: "test",
    env: "dev",
    version: v26_3,
  });
  const files = buildDatapack(dp);
  // root tick + each module's own `<name>/tick`
  const tick = [...files]
    .filter(([path]) => path.endsWith("/tick.mcfunction"))
    .map(([, text]) => text)
    .join("\n");
  const file = (suffix: string) =>
    [...files].find(([path]) => path.endsWith(suffix))?.[1];
  return { files, all: [...files.values()].join("\n"), tick, file };
}

@CustomItem({
  name: "frost_wand",
  item: Item.STICK.named("Frost Wand").modelData(7),
})
class FrostWand {}

@Upgrade({
  name: "scope",
  look: "minecraft:spyglass",
  label: "Scope",
  lore: "",
})
class Scope {}
@Upgrade({ name: "stock", look: "minecraft:stick", label: "Stock", lore: "" })
class Stock {}

@CustomItem({
  name: "bow",
  item: Item.CROSSBOW,
  upgrades: { 2: Scope, 3: Stock },
})
class Bow {}
@CustomItem({ name: "longbow", item: Item.BOW, upgrades: { 4: Scope } })
class Longbow {}

describe("CustomItem", () => {
  it("is a declaration: a public give, its recipe, and no behaviour", () => {
    @CustomItem({
      name: "fire_arrow",
      item: Item.TIPPED_ARROW.named("Fire Arrow"),
      recipe: (self) =>
        RecipeDef.shapeless([Item.ARROW, Item.BLAZE_POWDER], self, 8),
    })
    class FireArrow {}
    @Module({ name: "root", imports: [FireArrow] })
    class Root {}

    const { all, file } = compile(Root);
    expect(file("fire_arrow/give.mcfunction")).toContain(
      "give @s minecraft:tipped_arrow",
    );
    expect(file("recipe/fire_arrow.json")).toContain('"count": 8');
    expect(all).not.toContain("advancement");
  });

  it("has variants with their own gives, and recipes that check the input", () => {
    @CustomItem({
      name: "trap",
      item: Item.IRON_NUGGET,
      variants: {
        1: (i) => i.customData({ lv: 1 }),
        2: (i) => i.customData({ lv: 2 }),
      },
      variantRecipes: { 2: { from: 1, with: [Item.IRON_INGOT] } },
    })
    class Trap {}
    @Module({ name: "root", imports: [Trap] })
    class Root {}

    const { files, file } = compile(Root);
    expect(file("trap/2/give.mcfunction")).toContain(
      'give @s minecraft:iron_nugget[custom_data={smithed:{id:"test:trap"},lv:2}]',
    );
    expect(file("recipe/trap_2.json")).toContain("minecraft:iron_ingot");
    const ok = [...files].find(([path]) =>
      path.endsWith("advancement/zzzprivate/trap/2/crafted_ok.json"),
    )?.[1];
    expect(ok).toContain('"recipes": "test:trap_2"');
    expect(ok).toContain("lv:1");
    expect(file("trap/2/check/exec_0/while_0/pass_0.mcfunction")).toContain(
      'clear @s minecraft:iron_nugget[custom_data~{smithed:{id:"test:trap"},lv:2}] 1',
    );
    expect(() => itemOf(Trap).variant(3)).toThrow("no variant 3");
  });

  it("stamps an id and matches by it; a look item is inert, a vanilla one is left alone", () => {
    @CustomItem({ name: "scrap", look: Item.ANCIENT_DEBRIS, label: "Scrap" })
    class Scrap {}
    @CustomItem({ name: "any_bow", item: Item.CROSSBOW, vanilla: true })
    class AnyBow {}
    @Module({ name: "check" })
    class Check {
      register(dp: import("@helix-mc/helix").Datapack) {
        dp.public("f").build((asCaller) => {
          asCaller.self.inventory.clear(Scrap);
          asCaller.self.inventory.clear(AnyBow);
        });
      }
    }
    @Module({ name: "root", imports: [Scrap, AnyBow, Check] })
    class Root {}

    const { file } = compile(Root);
    expect(file("scrap/give.mcfunction")).toBe(
      'give @s minecraft:recovery_compass[item_name={"text":"Scrap"},item_model="minecraft:ancient_debris",custom_data={smithed:{id:"test:scrap"}}] 1',
    );
    expect(file("check/f.mcfunction")).toBe(
      'clear @s minecraft:recovery_compass[custom_data~{smithed:{id:"test:scrap"}}]\nclear @s minecraft:crossbow',
    );
  });

  it("labels an item with its rarity", () => {
    @CustomItem({
      name: "relic",
      look: Item.ANCIENT_DEBRIS,
      label: "Relic",
      rarity: "epic",
    })
    class Relic {}
    @Module({ name: "root", imports: [Relic] })
    class Root {}

    const give = compile(Root).file("relic/give.mcfunction");
    expect(give).toContain('rarity="epic"');
    expect(give).toContain(
      'lore=[{"text":"Epic","color":"light_purple","italic":false}]',
    );
  });

  it("is passed as an item from a module registered first, with upgrades installed", () => {
    @Module({ name: "shop" })
    class Shop {
      register(dp: import("@helix-mc/helix").Datapack) {
        dp.public("sell").build((asCaller) => {
          asCaller.self.inventory.give(withUpgrades(Bow, Scope, Stock));
          asCaller.self.inventory.give(Scope, 2);
          asCaller.self.inventory.give(FrostWand);
        });
      }
    }
    // Shop is listed (and so walked) before the items.
    @Module({ name: "root", imports: [Shop, Bow, FrostWand] })
    class Root {}

    const sell = compile(Root).file("shop/sell.mcfunction")!;
    expect(sell).toMatch(
      /give @s minecraft:crossbow\[.*"test:scope":1.*"test:stock":1/,
    );
    expect(sell).toMatch(/give @s minecraft:recovery_compass\[.*Scope.*\] 2/);
    expect(sell).toContain("Frost Wand");
  });

  it("shares one upgrade's enchantment between every item that takes it", () => {
    @Module({ name: "root", imports: [Bow, Longbow] })
    class Root {}

    const { files, file } = compile(Root);
    expect(
      [...files.keys()].filter((path) => path.includes("enchantment/scope.json")),
    ).toHaveLength(1);
    expect(JSON.parse(file("enchantment/scope.json")!).supported_items).toBe(
      "#test:scope_takers",
    );
    expect(JSON.parse(file("tags/item/scope_takers.json")!).values).toEqual([
      "minecraft:crossbow",
      "minecraft:bow",
    ]);
  });

  it("throws when an item isn't in the build", () => {
    @Module({ name: "shop" })
    class Shop {
      register(dp: import("@helix-mc/helix").Datapack) {
        dp.public("sell").build((asCaller) =>
          asCaller.self.inventory.give(itemOf(FrostWand).item),
        );
      }
    }
    @Module({ name: "root", imports: [Shop] })
    class Root {}

    expect(() => compile(Root)).toThrow("frost_wand isn't in this build");
  });
});

describe("item handlers", () => {
  it("wires use and attack advancements into the declaring module, gated by it", () => {
    @Module({ name: "courtyard", imports: [FrostWand] })
    class Courtyard {
      @OnUse(FrostWand)
      glow() {
        Selector.self().sendMessage("use");
      }
      @OnAttack(FrostWand)
      zap() {
        Selector.self().sendMessage("zap");
      }
    }
    @Module({ name: "root", imports: [Courtyard] })
    class Root {}

    const { file } = compile(Root);
    expect(
      JSON.parse(file("zzzprivate/courtyard/frost_wand_use.json")!).criteria
        .trigger.trigger,
    ).toBe("minecraft:using_item");
    const attack = JSON.parse(
      file("zzzprivate/courtyard/frost_wand_attack.json")!,
    );
    expect(attack.criteria.trigger.trigger).toBe(
      "minecraft:player_hurt_entity",
    );
    // The module's off switch gates the reward.
    expect(attack.rewards.function).toBe(
      "test:zzzprivate/twine/reward/courtyard/frost_wand_attack",
    );
    expect(file("zzzprivate/courtyard/frost_wand_attack.mcfunction")).toContain(
      "zap",
    );
  });

  it("runs every @WhileHeld from one holding check, routed by item behind each module's gates", () => {
    @Module({ name: "chill", imports: [FrostWand] })
    class Chill {
      @WhileHeld(FrostWand)
      chill(asCaller: FunctionContext) {
        asCaller.say("cold");
      }
    }
    @Module({ name: "zone", area: true, imports: [Bow] })
    class Zone {
      @WhileHeld(Bow)
      aim(asCaller: FunctionContext) {
        asCaller.say("aim");
      }
      @WhileHeld(() => Item.SPYGLASS.named("Scoped"))
      look(asCaller: FunctionContext) {
        asCaller.say("look");
      }
    }
    @Module({ name: "root", imports: [Chill, Zone] })
    class Root {}

    const { all, file, tick } = compile(Root);
    expect(all.match(/execute as @a\b/g)).toHaveLength(1);
    expect(tick).toContain(
      "as @a if items entity @s weapon.mainhand #test:twine/held at @s",
    );
    expect(JSON.parse(file("tags/item/twine/held.json")!).values).toEqual([
      "minecraft:stick",
      "minecraft:crossbow",
      "minecraft:spyglass",
    ]);
    const route = file("zzzprivate/twine/held/route.mcfunction")!;
    expect(route).toMatch(
      /if predicate test:zzz\/holding\/stick_\w+ unless score #chill/,
    );
    expect(route).toMatch(
      /if predicate test:zzz\/holding\/crossbow_\w+ if score #zone \S+ matches 1/,
    );
    expect(route).toMatch(
      /if predicate test:zzz\/holding\/spyglass_\w+ if score #zone/,
    );
    expect(route).toContain("say look");
  });

  it("sweeps holders in the module's tick, and right-clicks via using_item once per press", () => {
    @CustomItem({
      name: "web_shooter",
      item: Item.STICK.named("Web Shooter"),
    })
    class WebShooter {}
    @Module({ name: "grapple", imports: [WebShooter, FrostWand] })
    class Grapple {
      @WhileHeld(FrostWand)
      chill() {
        Selector.self().sendMessage("held");
      }
      @OnRightClick(WebShooter)
      fire() {
        Selector.self().sendMessage("click");
        Selector.self().sendMessage("again"); // 2 cmds -> child fn, not inlined
      }
    }
    @Module({ name: "root", imports: [Grapple] })
    class Root {}

    const { file, tick, all } = compile(Root);
    expect(tick).toContain(
      "as @a if items entity @s weapon.mainhand #test:twine/held",
    );
    expect(file("zzzprivate/grapple/web_shooter_rc_load.mcfunction")).toBe(
      "scoreboard objectives add rc_web_shooter dummy",
    );
    expect(all).toContain('"trigger": "minecraft:using_item"');
    expect(all).toContain("consumable={consume_seconds:1000000.0f,animation:\"none\"");
    expect(all).toContain("time query gametime");
    expect(tick).not.toContain("rc_web_shooter");
    expect(all).toContain("click");
  });

  it("rejects @OnRightClick on a carrot on a stick", () => {
    @CustomItem({ name: "old", item: Item.CARROT_ON_A_STICK.named("Old") })
    class Old {}
    @Module({ name: "m", imports: [Old] })
    class ModuleM {
      @OnRightClick(Old)
      fire(asCaller: FunctionContext) {
        asCaller.say("x");
      }
    }
    expect(() => compile(ModuleM)).toThrow(/declare it with `look`/);
  });

  it("allows one @OnTap per item", () => {
    @Module({ name: "a", imports: [FrostWand] })
    class ModuleA {
      @OnTap(FrostWand)
      tap(asCaller: FunctionContext) {
        asCaller.say("a");
      }
    }
    @Module({ name: "b", imports: [FrostWand] })
    class ModuleB {
      @OnTap(FrostWand)
      tap(asCaller: FunctionContext) {
        asCaller.say("b");
      }
    }
    @Module({ name: "root", imports: [ModuleA, ModuleB] })
    class Root {}

    expect(() => compile(Root)).toThrow(
      "frost_wand already has an @OnTap handler",
    );
  });
});
