import { expect, test } from "vitest";
import {
  Block,
  Datapack,
  EntityType,
  Marker,
  Pos,
  Range,
  Selector,
} from "../../../index";
import type { FunctionContext } from "../../frontend/context";
import { v1_21_4 } from "../../../versions/profiles";
import { buildDatapack } from "../codegen";

/** Builds pack `p` with one function `f` and returns every function file. */
function build(body: (c: FunctionContext) => void): Record<string, string> {
  const dp = new Datapack("p", v1_21_4);
  dp.public("f").build(body);
  buildDatapack(dp);
  return Object.fromEntries(dp.files);
}

const camps = (...tags: string[]) => {
  const s = Selector.allEntities().type(EntityType.INTERACTION).tag("camp");
  for (const t of tags) s.tag(t);
  return s;
};
const markers = () => Selector.allEntities().type(EntityType.MARKER);

test("a fork folds when its lines never change what it picks", () => {
  const files = build((c) => {
    c.execute()
      .as(camps())
      .at(Selector.self())
      .ifBlock(Pos.here(), Block.STONE)
      .run((b) => b.say("lit"));
    c.execute()
      .as(camps())
      .at(Selector.self())
      .run((b) => {
        b.kill(markers().distance(Range.atMost(1)));
        b.summon(Marker({ tags: ["memory"] }), Pos(0, 0, 0));
        b.tag().add(Selector.self(), "seen");
      });
    // Narrowed to `if entity @s[tag=warp]` so it can join.
    c.execute()
      .as(camps("warp"))
      .at(Selector.self())
      .run((b) => b.say("warp"));
  });
  expect(files["f"]).toBe(
    "execute as @e[tag=camp,type=minecraft:interaction] at @s run function p:zzzprivate/f/group_0",
  );
  expect(files["zzzprivate/f/group_0"]).toBe(
    [
      "execute if block ~ ~ ~ minecraft:stone run say lit",
      "function p:zzzprivate/f/exec_1",
      "execute if entity @s[tag=warp] run say warp",
    ].join("\n"),
  );
});

test("a line that changes the picked tag splits the fold", () => {
  const files = build((c) => {
    for (const s of ["a", "b"])
      c.execute()
        .as(camps())
        .at(Selector.self())
        .run((b) => b.say(s));
    c.execute()
      .as(camps())
      .at(Selector.self())
      .run((b) => b.tag().remove(Selector.allEntities(), "camp"));
    c.execute()
      .as(camps())
      .at(Selector.self())
      .run((b) => b.say("c"));
  });
  // The split leaves `say c` alone, so it stays as written.
  expect(files["f"].split("\n").slice(1)).toEqual([
    "execute as @e[tag=camp,type=minecraft:interaction] at @s run say c",
  ]);
  expect(files["zzzprivate/f/group_0"]).toContain("tag @e remove camp");
});

test("a narrowed line that ends up alone keeps its own selector", () => {
  const files = build((c) => {
    c.execute()
      .as(camps())
      .at(Selector.self())
      .run((b) => b.kill(Selector.allEntities()));
    c.execute()
      .as(camps("warp"))
      .at(Selector.self())
      .run((b) => b.say("warp"));
  });
  expect(files["f"]).toContain(
    "execute as @e[tag=camp,tag=warp,type=minecraft:interaction] at @s run say warp",
  );
});

test("@s checks share their common tags, as or if entity", () => {
  const files = build((c) => {
    c.execute()
      .as(Selector.self().tag("spawn"))
      .ifEntity(markers().limit(1))
      .run((b) => b.tag().add(Selector.self(), "burn"));
    c.execute()
      .as(Selector.self().tag("spawn").tag("burn"))
      .run((b) => b.say("burn"));
    c.execute()
      .ifEntity(Selector.self().tag("spawn").tag("!vessel"))
      .run((b) => b.say("sync"));
  });
  expect(files["f"]).toBe(
    "execute as @s[tag=spawn] run function p:zzzprivate/f/group_0",
  );
  expect(files["zzzprivate/f/group_0"]).toBe(
    [
      "execute if entity @e[limit=1,type=minecraft:marker] run tag @s add burn",
      "execute if entity @s[tag=burn] run say burn",
      "execute if entity @s[tag=!vessel] run say sync",
    ].join("\n"),
  );
});
