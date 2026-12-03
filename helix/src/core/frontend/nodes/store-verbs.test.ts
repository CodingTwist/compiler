import { NbtPath } from "../../values/nbt/path";
import { describe, it, expect } from "vitest";
import {
  Bossbar,
  BossbarColor,
  bossbarCount,
  Component,
  Datapack,
  Detect,
  Id,
  Range,
  Relation,
  ScoreTarget,
  Selector,
  and,
  or,
} from "../../../index";
import { v26_2 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

function lines(build: (asCaller: any, dp: Datapack) => void): string[] {
  const dp = new Datapack("t", v26_2, undefined, {
    optimize: { inline: false },
  });
  dp.public("f").build((asCaller) => build(asCaller, dp));
  buildDatapack(dp);
  return dp.files.get("f")!.split("\n");
}

describe("store verbs", () => {
  it("sets a score from a condition, one line when it.s one check", () => {
    expect(
      lines((_, dp) => {
        const flag = dp.objective("o").score(ScoreTarget("#f"));
        flag.set(Detect.entity(Selector.allPlayers().tag("x")));
      }),
    ).toEqual(["execute store success score #f o if entity @a[tag=x]"]);
  });

  it("falls back to set 0 then 1 for an or", () => {
    const out = lines((_, dp) => {
      const obj = dp.objective("o");
      const flag = obj.score(ScoreTarget("#f"));
      flag.set(
        or(
          obj.score(ScoreTarget("#a")).equal(1),
          obj.score(ScoreTarget("#b")).equal(1),
        ),
      );
    });
    expect(out[0]).toBe("scoreboard players set #f o 0");
    expect(out[1]).toMatch(/^function .*_chain$/);
  });

  it("falls back for an and, since a failed first clause would skip the store", () => {
    const out = lines((_, dp) => {
      const obj = dp.objective("o");
      obj
        .score(ScoreTarget("#f"))
        .set(
          and(
            obj.score(ScoreTarget("#a")).equal(1),
            obj.score(ScoreTarget("#b")).equal(1),
          ),
        );
    });
    expect(out.slice(0, 2)).toEqual([
      "scoreboard players set #f o 0",
      "execute if score #a o matches 1 if score #b o matches 1 run scoreboard players set #f o 1",
    ]);
  });

  it("counts entities, and refuses a check that doesn't count", () => {
    expect(
      lines((_, dp) =>
        dp
          .objective("o")
          .score(ScoreTarget("#n"))
          .setCount(Detect.entity(Selector.allPlayers())),
      ),
    ).toEqual(["execute store result score #n o if entity @a"]);
    expect(() =>
      lines((_, dp) => {
        const score = dp.objective("o").score(ScoreTarget("#n"));
        score.setCount(score.equal(1));
      }),
    ).toThrow(/counts one entity or items check/);
  });

  it("stores a command's result or success", () => {
    expect(
      lines((_, dp) => {
        const obj = dp.objective("o");
        obj
          .score(ScoreTarget("#t"))
          .setResult((asStoring: any) => asStoring.time().queryGametime());
        obj
          .score(ScoreTarget("#s"))
          .setSuccess(() => Selector.self().tags.add("x"));
      }),
    ).toEqual([
      "execute store result score #t o run time query gametime",
      "execute store success score #s o run tag @s add x",
    ]);
  });

  it("stores a command's result into NBT", () => {
    expect(
      lines((asCaller) =>
        asCaller
          .storage(Id("t:s"))
          .view(NbtPath("n"))
          .setResult((asStoring: any) => asStoring.time().queryGametime()),
      ),
    ).toEqual([
      "execute store result storage t:s n int 1 run time query gametime",
    ]);
  });

  it("filters related entities in sel.on", () => {
    expect(
      lines(() =>
        Selector.self().on(
          Relation.PASSENGERS,
          (asRider: any) => asRider.say("x"),
          Selector.self().tag("seat"),
        ),
      )[0],
    ).toBe("execute on passengers if entity @s[tag=seat] run say x");
  });

  it("drives a boss bar", () => {
    expect(
      lines((_, dp) => {
        const bar = Bossbar(Id("t:hp"));
        bar.create(Component("Boss"));
        bar.max.set(100);
        bar.value.set(dp.objective("o").score(ScoreTarget("#hp")));
        bar.color.set(BossbarColor.RED);
        bar.players.set(Selector.allPlayers());
        bar.players.set();
        bar.visible.set(false);
        bar.remove();
      }),
    ).toEqual([
      'bossbar add t:hp {"text":"Boss"}',
      "bossbar set t:hp max 100",
      "execute store result bossbar t:hp value run scoreboard players get #hp o",
      "bossbar set t:hp color red",
      "bossbar set t:hp players @a",
      "bossbar set t:hp players",
      "bossbar set t:hp visible false",
      "bossbar remove t:hp",
    ]);
  });

  it("reads a boss bar's players, visibility and the bar count", () => {
    const out = lines(() => {
      const bar = Bossbar(Id("t:hp"));
      bar.players.get();
      bar.visible.get();
      bossbarCount();
    });
    expect(out.filter((line) => line.startsWith("execute"))).toEqual([
      "execute store result score #f.0 helix.var run bossbar get t:hp players",
      "execute store result score #f.1 helix.var run bossbar get t:hp visible",
      "execute store result score #f.2 helix.var run bossbar list",
    ]);
  });
});
