import { describe, expect, it } from "vitest";
import {
  Advancement,
  Datapack,
  EntityType,
  Gamemode,
  MobEffect,
  Selector,
  v26_3,
} from "../../../index";

function out(body: () => void): string {
  const dp = new Datapack("t", v26_3);
  dp.public("f").build(body);
  dp.report();
  return [...dp.files.values()].join("\n");
}

describe("selector handles", () => {
  it("adds, removes and checks tags without changing the target", () => {
    const zombies = Selector.allEntities().type(EntityType.ZOMBIE);
    const text = out(() => {
      zombies.tags.add("seen");
      Selector.self().tags.remove("seen");
    });
    expect(text).toContain("tag @e[type=minecraft:zombie] add seen");
    expect(text).toContain("tag @s remove seen");
    expect(zombies.toString()).toBe("@e[type=minecraft:zombie]");
  });

  it("builds has() detectors on a copy", () => {
    const zombies = Selector.allEntities().type(EntityType.ZOMBIE);
    const dp = new Datapack("t", v26_3);
    dp.public("f").build((ctx) => {
      ctx.if(zombies.tags.has("boss"), () => ctx.self.tags.add("x"));
      ctx.if(ctx.self.gamemode.is(Gamemode.CREATIVE), () =>
        ctx.self.gamemode.set(Gamemode.SURVIVAL),
      );
      ctx.if(ctx.self.advancements.has(Advancement("t:a")), () =>
        ctx.self.advancements.revoke(Advancement("t:a")),
      );
      ctx.if(ctx.self.team.is("red"), () => ctx.self.team.leave());
    });
    dp.report();
    const text = [...dp.files.values()].join("\n");
    expect(text).toContain(
      "execute if entity @e[tag=boss,limit=1,type=minecraft:zombie] run tag @s add x",
    );
    expect(text).toContain(
      "execute if entity @s[gamemode=creative] run gamemode survival",
    );
    expect(text).toContain(
      "execute if entity @s[advancements={t:a=true}] run advancement revoke @s only t:a",
    );
    expect(text).toContain("execute if entity @s[team=red] run team leave @s");
    expect(zombies.toString()).toBe("@e[type=minecraft:zombie]");
  });

  it("gives and clears effects", () => {
    const text = out(() => {
      Selector.self().effects.give(MobEffect.SPEED, 5, 1, true);
      Selector.self().effects.giveInfinite(MobEffect.GLOWING);
      Selector.self().effects.clear();
    });
    expect(text).toContain("effect give @s minecraft:speed 5 1 true");
    expect(text).toContain("effect give @s minecraft:glowing infinite");
    expect(text).toContain("effect clear @s");
  });

  it("refuses players-only verbs for selectors that can match non-players", () => {
    out(() => {
      const any = Selector.allEntities();
      expect(() => any.gamemode.set(Gamemode.SURVIVAL)).toThrow(/only players/);
      expect(() => any.advancements.grant(Advancement("t:a"))).toThrow(
        /only players/,
      );
      expect(() => any.sendActionbar(undefined as never)).toThrow(
        /only players/,
      );
    });
  });
});
