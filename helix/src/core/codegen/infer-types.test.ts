import { expect, test } from "vitest";
import {
  Block,
  Datapack,
  EntityType,
  Marker,
  Pos,
  Selector,
} from "../../index";
import type { FunctionContext } from "../frontend/context";
import { v1_21_4 } from "../../versions/profiles";
import { buildDatapack } from "./codegen";

/** Builds pack `p` with public functions `f` (the one checked) and `g` (evidence), returning `f`. */
function build(
  f: (c: FunctionContext) => void,
  g: (c: FunctionContext) => void,
  opts: ConstructorParameters<typeof Datapack>[3] = {},
): string {
  const dp = new Datapack("p", v1_21_4, undefined, opts);
  dp.public("f").build(f);
  dp.public("g").build(g);
  buildDatapack(dp);
  return dp.files.get("f")!;
}

const camp = (...tags: string[]) => {
  const s = Selector.allEntities();
  for (const t of tags) s.tag(t);
  return s;
};
const typed = (type: EntityType, tag: string) =>
  Selector.allEntities().type(type).tag(tag);
const kill = (s: Selector) => (c: FunctionContext) => c.kill(s);

test("an untyped tag selector takes the only type the pack pairs with that tag", () => {
  expect(
    build(kill(camp("camp")), kill(typed(EntityType.INTERACTION, "camp"))),
  ).toBe("kill @e[tag=camp,type=minecraft:interaction]");
});

test("a summon counts as evidence", () => {
  expect(
    build(kill(camp("m")), (c) =>
      c.summon(Marker({ tags: ["m"] }), Pos(0, 0, 0)),
    ),
  ).toBe("kill @e[tag=m,type=minecraft:marker]");
});

test("a tag seen with two types is left alone", () => {
  expect(
    build(kill(camp("camp")), (c) => {
      c.kill(typed(EntityType.INTERACTION, "camp"));
      c.summon(Marker({ tags: ["camp"] }), Pos(0, 0, 0));
    }),
  ).toBe("kill @e[tag=camp]");
});

test("tagging an untyped selector makes the tag unsure", () => {
  expect(
    build(kill(camp("camp")), (c) => {
      c.kill(typed(EntityType.INTERACTION, "camp"));
      c.tag().add(Selector.self(), "camp");
    }),
  ).toBe("kill @e[tag=camp]");
});

test("one resolved tag is enough, but two that disagree are not", () => {
  const g = (c: FunctionContext) => {
    c.kill(typed(EntityType.INTERACTION, "a"));
    c.kill(typed(EntityType.MARKER, "c"));
  };
  expect(build(kill(camp("a", "b")), g)).toBe(
    "kill @e[tag=a,tag=b,type=minecraft:interaction]",
  );
  expect(build(kill(camp("a", "c")), g)).toBe("kill @e[tag=a,tag=c]");
});

test("inferTypes: false turns it off", () => {
  expect(
    build(kill(camp("camp")), kill(typed(EntityType.INTERACTION, "camp")), {
      optimize: { inferTypes: false },
    }),
  ).toBe("kill @e[tag=camp]");
});

test("a grouped prefix gets the type in its caller", () => {
  const f = (c: FunctionContext) => {
    for (const y of [0, 1, 2])
      c.execute()
        .at(camp("camp"))
        .run((b) => b.setblock(Pos.rel(0, y, 0), Block.STONE));
  };
  expect(build(f, kill(typed(EntityType.INTERACTION, "camp")))).toBe(
    "execute at @e[tag=camp,type=minecraft:interaction] run function p:zzzprivate/f/group_0",
  );
});
