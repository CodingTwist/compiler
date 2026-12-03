import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { buildDatapack, Item, Selector, Slot, v26_3 } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import type { BenchCarry as CarryOptions } from "@helix-mc/spool/plugins/mods";
import { Module } from "../src/core/module.decorator";
import { DatapackFactory } from "../src/core/factory";
import { Bench, CustomItem, Upgrade } from "../src/item/decorators";
import { BenchCarry, OnTap } from "../src/item/handlers";
import { fitted } from "../src/item/pack";

const compile = (root: new () => object) =>
  buildDatapack(
    DatapackFactory.create(root as never, {
      name: "test",
      env: "dev",
      version: v26_3,
    }),
  );

@Upgrade({
  name: "fire_core",
  look: "minecraft:blaze_powder",
  label: "Fire Core",
  lore: "Burns",
})
class FireCore {}

@CustomItem({ name: "wand", item: Item.STICK, upgrades: { 2: FireCore } })
class Wand {}

const benchOpts = {
  title: "Wandsmith",
  filler: Item.STONE,
  base: 11,
  out: 15,
  strip: 24,
};

describe("Bench", () => {
  it("builds its menu, gives, and opens from an off-hand item tapped with @OnTap", () => {
    @Bench({ name: "wandsmith", for: Wand, ...benchOpts, carry: {} })
    class Wandsmith {}
    @Module({ name: "wands", imports: [Wand, Wandsmith] })
    class Wands {
      @OnTap(Wand)
      cast(asCaller: FunctionContext) {
        asCaller
          .execute()
          .ifItems(Selector.self(), Slot.MAINHAND, fitted(Wand, FireCore))
          .run((asCallerReady) => asCallerReady.say("fire"));
      }
    }
    @Module({ name: "root", imports: [Wands] })
    class Root {}

    const files = compile(Root);
    const names = [...files.keys()];
    // Imported only by `wands`, so its folder nests there.
    expect(names).toContain(
      "data/test/function/wands/wandsmith/give.mcfunction",
    );
    expect(names).toContain("data/test/function/wand/give_upgrades.mcfunction");
    expect(names.some((name) => name.endsWith("wands/flip.mcfunction"))).toBe(true);
    const all = [...files.values()].join("\n");
    expect(all).toContain('custom_data={gui:"wands.wandsmith.bench"}');
    expect(all).toContain("test:fire_core");
    expect(all).toContain("unless entity @s[tag=wand.in_off]");
  });

  it("lets a module add to the carried menu, built after its register", () => {
    @Bench({
      name: "wandsmith",
      for: Wand,
      ...benchOpts,
      carry: { background: "test:gui/edit.png" },
    })
    class Wandsmith {}
    @Module({ name: "wands", imports: [Wand, Wandsmith] })
    class Wands {
      private said = "";
      register() {
        this.said = "loaded by the module";
      }
      @BenchCarry(Wandsmith)
      menu(): Partial<CarryOptions> {
        return { tag: "wands.editing", load: (asCaller) => asCaller.say(this.said) };
      }
    }
    @Module({ name: "root", imports: [Wands] })
    class Root {}

    const all = [...compile(Root).values()].join("\n");
    expect(all).toContain("say loaded by the module");
    expect(all).toContain("tag=wands.editing");
  });
});
