import "reflect-metadata";
import { describe, it, expect } from "vitest";
// Import everything from the "helix" barrel - the same specifier twine's src uses -
// so test-built Items share one class identity with the give handler (vitest loads
// a deep `helix/dist/...` path as a separate copy, breaking `instanceof ItemValue`).
import { buildDatapack, Selector, Item, v26_3 } from "helix";
import type { Datapack, FunctionContext } from "helix";
import { Module } from "../src/core/module.decorator";
import { DatapackFactory } from "../src/core/factory";
import { CustomItem } from "../src/item/decorator";
import { itemOf } from "../src/item/parts";

function compile(root: new () => object): {
  files: Map<string, string>;
  all: string;
  tick: string;
  file: (suffix: string) => string | undefined;
} {
  const dp = DatapackFactory.create(root as never, {
    name: "test",
    env: "dev",
    version: v26_3,
  });
  const files = buildDatapack(dp);
  // root tick + each module's own `<name>/tick`
  const tick = [...files]
    .filter(([p]) => p.endsWith("/tick.mcfunction"))
    .map(([, b]) => b)
    .join("\n");
  const file = (suffix: string) =>
    [...files].find(([p]) => p.endsWith(suffix))?.[1];
  return { files, all: [...files.values()].join("\n"), tick, file };
}

const wand = Item("stick").named("Frost Wand").modelData(7);

describe("CustomItem", () => {
  it("emits only a public give when no behaviours are attached", () => {
    @CustomItem({ name: "frost_wand", item: wand })
    class FrostWand {}
    @Module({ name: "root", imports: [FrostWand] })
    class Root {}

    const { files, all, file } = compile(Root);
    expect([...files.keys()].some((p) => p.includes("zzzprivate/frost_wand"))).toBe(false);
    expect(all).not.toContain("advancement");
    const give = file("frost_wand/give.mcfunction");
    expect(give).toContain("give @s minecraft:stick");
    expect(give).toContain("Frost Wand");
  });

  it("onAttack registers a player_hurt_entity advancement + self-revoking reward", () => {
    @CustomItem({ name: "frost_wand", item: wand })
    class FrostWand {
      onAttack(ctx: FunctionContext) {
        ctx.tellraw(Selector.self(), "zap");
      }
    }
    @Module({ name: "root", imports: [FrostWand] })
    class Root {}

    const { file } = compile(Root);

    const adv = file("zzzprivate/frost_wand/on_attack.json");
    expect(adv).toBeDefined();
    const json = JSON.parse(adv!);
    expect(json.criteria.trigger.trigger).toBe("minecraft:player_hurt_entity");
    // The item's off switch gates the reward, which then runs the item's own.
    expect(json.rewards.function).toBe("test:zzzprivate/twine/reward/frost_wand/on_attack");
    const reward = file("zzzprivate/frost_wand/on_attack.mcfunction");
    expect(reward).toContain("zap");
    expect(reward).toContain("advancement revoke @s only test:zzzprivate/frost_wand/on_attack");
  });

  it("onUse registers a using_item advancement", () => {
    @CustomItem({ name: "frost_wand", item: wand })
    class FrostWand {
      onUse(ctx: FunctionContext) {
        ctx.tellraw(Selector.self(), "use");
      }
    }
    @Module({ name: "root", imports: [FrostWand] })
    class Root {}

    const adv = compile(Root).file("zzzprivate/frost_wand/on_use.json");
    expect(JSON.parse(adv!).criteria.trigger.trigger).toBe("minecraft:using_item");
  });

  it("onRightClick detects right-clicks via the used:<item> statistic", () => {
    @CustomItem({ name: "web_shooter", item: Item("carrot_on_a_stick").named("Web Shooter") })
    class WebShooter {
      onRightClick(ctx: FunctionContext) {
        ctx.tellraw(Selector.self(), "click");
        ctx.tellraw(Selector.self(), "again"); // 2 cmds -> child fn, not inlined
      }
    }
    @Module({ name: "root", imports: [WebShooter] })
    class Root {}

    const { file, all, tick } = compile(Root);
    expect(file("zzzprivate/web_shooter/rc_load.mcfunction")).toBe(
      "scoreboard objectives add rc_web_shooter minecraft.used:minecraft.carrot_on_a_stick",
    );
    expect(tick).toContain("as @a[scores={rc_web_shooter=1..}] at @s run function test:zzzprivate/web_shooter/rc_tick/exec_0");
    // Inside: reset first, then the body only for holders.
    const exec = file("zzzprivate/web_shooter/rc_tick/exec_0.mcfunction")!;
    expect(exec.split("\n")[0]).toBe("scoreboard players set @s rc_web_shooter 0");
    expect(exec).toContain("if predicate test:zzz/holding/carrot_on_a_stick run function");
    expect(all).toContain("click");
  });

  it("onHeldTick sweeps holders each tick, before the class's own onTick", () => {
    @CustomItem({ name: "frost_wand", item: wand })
    class FrostWand {
      onHeldTick(ctx: FunctionContext) {
        ctx.tellraw(Selector.self(), "held");
      }
      onTick(ctx: FunctionContext) {
        ctx.say("own tick");
      }
    }
    @Module({ name: "root", imports: [FrostWand] })
    class Root {}

    const { tick, all } = compile(Root);
    expect(tick).toContain("as @a[predicate=test:zzz/holding/stick]");
    expect(all.indexOf("held")).toBeLessThan(all.indexOf("own tick"));
  });

  it("is readable from any module's register, even one registered first, with its mods stacked", () => {
    @CustomItem({
      name: "bow",
      item: Item("minecraft:crossbow"),
      mods: {
        sockets: { a: 2, b: 3 },
        mods: [
          { id: "scope", socket: "a", look: "minecraft:spyglass", name: "Scope", lore: "" },
          { id: "stock", socket: "b", look: "minecraft:stick", name: "Stock", lore: "" },
        ],
      },
    })
    class Bow {}
    @Module({ name: "shop" })
    class Shop {
      register(dp: Datapack) {
        const bow = itemOf(dp, Bow);
        dp.public("sell").build((ctx) => {
          ctx.playerGive(ctx.self, bow.stack("scope", "stock"));
          ctx.playerGive(ctx.self, bow.mod("scope"));
          ctx.call(bow.give);
        });
      }
    }
    // Shop is listed (and so walked) before Bow.
    @Module({ name: "root", imports: [Shop, Bow] })
    class Root {}

    const sell = compile(Root).file("shop/sell.mcfunction")!;
    expect(sell).toMatch(/give @s minecraft:crossbow\[.*"test:bow_scope":1.*"test:bow_stock":1/);
    expect(sell).toContain("give @s minecraft:iron_nugget");
    expect(sell).toContain("function test:bow/give");
  });

  it("throws from itemOf when the item isn't in the build", () => {
    @CustomItem({ name: "gone", item: wand, env: ["prod"] })
    class Gone {}
    @Module({ name: "shop" })
    class Shop {
      register(dp: Datapack) {
        itemOf(dp, Gone);
      }
    }
    @Module({ name: "root", imports: [Shop, Gone] })
    class Root {}

    expect(() => compile(Root)).toThrow("gone isn't in this build");
  });
});
