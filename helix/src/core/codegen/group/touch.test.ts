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
function build(body: (asCaller: FunctionContext) => void): Record<string, string> {
  const dp = new Datapack("p", v1_21_4);
  dp.public("f").build(body);
  buildDatapack(dp);
  return Object.fromEntries(dp.files);
}

const camps = (...tags: string[]) => {
  const selector = Selector.allEntities().type(EntityType.INTERACTION).tag("camp");
  for (const tag of tags) selector.tag(tag);
  return selector;
};
const markers = () => Selector.allEntities().type(EntityType.MARKER);

test("a fork folds when its lines never change what it picks", () => {
  const files = build((asCaller) => {
    asCaller.execute()
      .as(camps())
      .at(Selector.self())
      .ifBlock(Pos.here(), Block.STONE)
      .run((asTarget) => asTarget.say("lit"));
    asCaller.execute()
      .as(camps())
      .at(Selector.self())
      .run((asTarget) => {
        markers().distance(Range.atMost(1)).kill();
        asTarget.summon(Marker({ tags: ["memory"] }), Pos(0, 0, 0));
        Selector.self().tags.add("seen");
      });
    // Narrowed to `if entity @s[tag=warp]` so it can join.
    asCaller.execute()
      .as(camps("warp"))
      .at(Selector.self())
      .run((asTarget) => asTarget.say("warp"));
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
  const files = build((asCaller) => {
    for (const word of ["a", "b"])
      asCaller.execute()
        .as(camps())
        .at(Selector.self())
        .run((asTarget) => asTarget.say(word));
    asCaller.execute()
      .as(camps())
      .at(Selector.self())
      .run(() => Selector.allEntities().tags.remove("camp"));
    asCaller.execute()
      .as(camps())
      .at(Selector.self())
      .run((asTarget) => asTarget.say("c"));
  });
  // The split leaves `say c` alone, so it stays as written.
  expect(files["f"].split("\n").slice(1)).toEqual([
    "execute as @e[tag=camp,type=minecraft:interaction] at @s run say c",
  ]);
  expect(files["zzzprivate/f/group_0"]).toContain("tag @e remove camp");
});

test("a narrowed line that ends up alone keeps its own selector", () => {
  const files = build((asCaller) => {
    asCaller.execute()
      .as(camps())
      .at(Selector.self())
      .run(() => Selector.allEntities().kill());
    asCaller.execute()
      .as(camps("warp"))
      .at(Selector.self())
      .run((asTarget) => asTarget.say("warp"));
  });
  expect(files["f"]).toContain(
    "execute as @e[tag=camp,tag=warp,type=minecraft:interaction] at @s run say warp",
  );
});

test("@s checks share their common tags, as or if entity", () => {
  const files = build((asCaller) => {
    asCaller.execute()
      .as(Selector.self().tag("spawn"))
      .ifEntity(markers().limit(1))
      .run(() => Selector.self().tags.add("burn"));
    asCaller.execute()
      .as(Selector.self().tag("spawn").tag("burn"))
      .run((asTarget) => asTarget.say("burn"));
    asCaller.execute()
      .ifEntity(Selector.self().tag("spawn").tag("!vessel"))
      .run((asCallerIf) => asCallerIf.say("sync"));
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
