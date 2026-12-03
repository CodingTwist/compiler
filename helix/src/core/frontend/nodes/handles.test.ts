import { NbtPath } from "../../values/nbt/path";
import { describe, expect, it } from "vitest";
import {
  Advancement,
  Datapack,
  EntityType,
  Gamemode,
  LootTable,
  Component,
  Time,
  Pos,
  Recipe,
  MobEffect,
  Selector,
  Team,
  Color,
  DamageType,
  Nbt,
  SoundEvent,
  SoundSource,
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
    dp.public("f").build((asCaller) => {
      asCaller.if(zombies.tags.has("boss"), () => asCaller.self.tags.add("x"));
      asCaller.if(asCaller.self.gamemode.is(Gamemode.CREATIVE), () =>
        asCaller.self.gamemode.set(Gamemode.SURVIVAL),
      );
      asCaller.if(asCaller.self.advancements.has(Advancement("t:a")), () =>
        asCaller.self.advancements.revoke(Advancement("t:a")),
      );
      asCaller.if(asCaller.self.team.is(Team.of("red")), () =>
        asCaller.self.team.leave(),
      );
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

  it("checks the executor's effects with an inline predicate", () => {
    const dp = new Datapack("t", v26_3);
    dp.public("f").build((asCaller) =>
      asCaller.if(asCaller.self.effects.has(MobEffect.SPEED), () =>
        asCaller.self.effects.clear(MobEffect.SPEED),
      ),
    );
    dp.report();
    expect([...dp.files.values()].join("\n")).toContain(
      'execute if predicate {type:"minecraft:entity_properties",entity:"this",predicate:{effects:{"minecraft:speed":{}}}} run effect clear @s minecraft:speed',
    );
    expect(() => Selector.allPlayers().effects.has(MobEffect.SPEED)).toThrow();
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

  it("gives and takes recipes and xp", () => {
    const text = out(() => {
      Selector.allPlayers().recipes.give(Recipe("minecraft:iron_pickaxe"));
      Selector.self().recipes.take();
      Selector.allPlayers().xp.setLevels(0);
      Selector.self().xp.addPoints(5);
      Selector.self().xp.getLevels();
    });
    expect(text).toContain("recipe give @a minecraft:iron_pickaxe");
    expect(text).toContain("recipe take @s *");
    expect(text).toContain("experience set @a 0 levels");
    expect(text).toContain("experience add @s 5 points");
    expect(text).toContain("experience query @s levels");
    expect(() => out(() => Selector.allPlayers().xp.getLevels())).toThrow(
      /one entity/,
    );
  });

  it("gives loot and timed titles", () => {
    const text = out(() => {
      const me = Selector.self();
      me.inventory.giveLoot(LootTable("minecraft:chests/simple_dungeon"));
      me.inventory.giveMine(Pos(0, 64, 0));
      me.sendTitle(Component("hi"), undefined, {
        fadeIn: Time(10),
        stay: Time(40),
        fadeOut: Time(10),
      });
    });
    expect(text).toContain("loot give @s loot minecraft:chests/simple_dungeon");
    expect(text).toContain("loot give @s mine 0 64 0");
    expect(text).toMatch(/title @s times 10t? 40t? 10t?\ntitle @s title/);
  });

  it("declares teams at load", () => {
    const dp = new Datapack("t", v26_3);
    const red = dp.team("red", { color: Color.RED, collision: "never" });
    expect(dp.team("red", { color: Color.RED, collision: "never" })).toEqual(
      red,
    );
    expect(() => dp.team("red")).toThrow();
    dp.public("f").build((asCaller) => asCaller.self.team.join(red));
    dp.report();
    const text = [...dp.files.values()].join("\n");
    expect(text).toContain(
      "team add red\nteam modify red color red\nteam modify red collisionRule never",
    );
    expect(text).toContain("team join red @s");
  });

  it("mounts, dismounts and damages", () => {
    const pig = Selector.allEntities().type(EntityType.PIG).limit(1);
    const text = out(() => {
      Selector.self().vehicle.set(pig);
      Selector.self().vehicle.clear();
      Selector.self().health.damage(2);
      pig.health.damage(3, DamageType.FALL, { at: Pos(0, 64, 0) });
      pig.health.damage(4, DamageType.ARROW, {
        by: Selector.nearest(),
        from: Selector.self(),
      });
    });
    expect(text).toContain("ride @s mount @e[limit=1,type=minecraft:pig]");
    expect(text).toContain("ride @s dismount");
    expect(text).toContain("damage @s 2");
    expect(text).toContain(
      "damage @e[limit=1,type=minecraft:pig] 3 minecraft:fall at 0 64 0",
    );
    expect(text).toContain(
      "damage @e[limit=1,type=minecraft:pig] 4 minecraft:arrow by @p from @s",
    );
  });

  it("merges block and entity NBT, and views one path", () => {
    const text = out(() => {
      Pos.here().data.mergeAll(Nbt({ CustomName: "x" }));
      Selector.self().data.view(NbtPath("Air"), "short").set(5);
    });
    expect(text).toContain('data merge block ~ ~ ~ {CustomName:"x"}');
    expect(text).toContain("data modify entity @s Air set value 5");
  });

  it("kills and plays sounds to chosen players", () => {
    const text = out(() => {
      Selector.allEntities().type(EntityType.ZOMBIE).kill();
      Selector.self().playSound(SoundEvent.UI_BUTTON_CLICK, {
        source: SoundSource.MASTER,
        pitch: 2,
      });
    });
    expect(text).toContain("kill @e[type=minecraft:zombie]");
    expect(text).toContain(
      "playsound minecraft:ui.button.click master @s ~ ~ ~ 1 2",
    );
    expect(() =>
      out(() =>
        Selector.allEntities().playSound(SoundEvent.UI_BUTTON_CLICK, {
          source: SoundSource.MASTER,
        }),
      ),
    ).toThrow("only players");
  });
});
