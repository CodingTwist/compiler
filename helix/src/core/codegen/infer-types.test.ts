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
  first: (asCaller: FunctionContext) => void,
  second: (asCaller: FunctionContext) => void,
  opts: ConstructorParameters<typeof Datapack>[3] = {},
): string {
  const dp = new Datapack("p", v1_21_4, undefined, opts);
  dp.public("f").build(first);
  dp.public("g").build(second);
  buildDatapack(dp);
  return dp.files.get("f")!;
}

const camp = (...tags: string[]) => {
  const selector = Selector.allEntities();
  for (const tag of tags) selector.tag(tag);
  return selector;
};
const typed = (type: EntityType, tag: string) =>
  Selector.allEntities().type(type).tag(tag);
const kill = (selector: Selector) => () => selector.kill();

test("an untyped tag selector takes the only type the pack pairs with that tag", () => {
  expect(
    build(kill(camp("camp")), kill(typed(EntityType.INTERACTION, "camp"))),
  ).toBe("kill @e[tag=camp,type=minecraft:interaction]");
});

test("a summon counts as evidence", () => {
  expect(
    build(kill(camp("m")), (asCaller) =>
      asCaller.summon(Marker({ tags: ["m"] }), Pos(0, 0, 0)),
    ),
  ).toBe("kill @e[tag=m,type=minecraft:marker]");
});

test("a tag seen with two types is left alone", () => {
  expect(
    build(kill(camp("camp")), (asCaller) => {
      typed(EntityType.INTERACTION, "camp").kill();
      asCaller.summon(Marker({ tags: ["camp"] }), Pos(0, 0, 0));
    }),
  ).toBe("kill @e[tag=camp]");
});

test("tagging an untyped selector makes the tag unsure", () => {
  expect(
    build(kill(camp("camp")), () => {
      typed(EntityType.INTERACTION, "camp").kill();
      Selector.self().tags.add("camp");
    }),
  ).toBe("kill @e[tag=camp]");
});

test("one resolved tag is enough, but two that disagree are not", () => {
  const body = () => {
    typed(EntityType.INTERACTION, "a").kill();
    typed(EntityType.MARKER, "c").kill();
  };
  expect(build(kill(camp("a", "b")), body)).toBe(
    "kill @e[tag=a,tag=b,type=minecraft:interaction]",
  );
  expect(build(kill(camp("a", "c")), body)).toBe("kill @e[tag=a,tag=c]");
});

test("inferTypes: false turns it off", () => {
  expect(
    build(kill(camp("camp")), kill(typed(EntityType.INTERACTION, "camp")), {
      optimize: { inferTypes: false },
    }),
  ).toBe("kill @e[tag=camp]");
});

test("a grouped prefix gets the type in its caller", () => {
  const body = (asCaller: FunctionContext) => {
    for (const y of [0, 1, 2])
      asCaller.execute()
        .at(camp("camp"))
        .run((asCallerThere) => asCallerThere.setblock(Pos.rel(0, y, 0), Block.STONE));
  };
  expect(build(body, kill(typed(EntityType.INTERACTION, "camp")))).toBe(
    "execute at @e[tag=camp,type=minecraft:interaction] run function p:zzzprivate/f/group_0",
  );
});
