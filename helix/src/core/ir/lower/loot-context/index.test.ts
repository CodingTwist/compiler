import { describe, it, expect } from "vitest";
import { checkLootContext } from "./index";
import {
  ContextFloat as f,
  Datapack,
  ItemModifier,
  LootFunction,
  Objective,
  Selector,
  Slot,
  math,
} from "../../../../index";
import { v26_3, v26_4_snapshot_8 } from "../../../../versions/profiles";
import { buildDatapack } from "../../../codegen/codegen";

const snapshot = v26_4_snapshot_8;
const MODIFIER = "minecraft:command_modifier";
const TOOL = { type: "minecraft:match_tool", predicate: {} };
const BONUS = {
  type: "minecraft:apply_bonus",
  enchantment: "minecraft:fortune",
  formula: "minecraft:ore_drops",
};
const check =
  (json: unknown, context = MODIFIER) =>
  () =>
    checkLootContext(json, context, snapshot);

// Each case matches what the 26.4-snapshot-8 server did with the same inline value.
describe("checkLootContext", () => {
  it("rejects functions and providers that read a missing param", () => {
    expect(check(BONUS)).toThrow(/"apply_bonus" reads .*"tool"/);
    expect(check({ type: "copy_name", source: "block_entity" })).toThrow(
      /block_entity/,
    );
    expect(check({ type: "set_name", name: "a", entity: "attacker" })).toThrow(
      /attacking_entity/,
    );
    expect(check({ type: "set_name", name: "a", entity: "killer" })).toThrow(
      /attacking_entity/,
    );
    expect(
      check({ type: "filtered", item_filter: {}, on_pass: BONUS }),
    ).toThrow(/tool/);
    expect(check([{ type: "set_count", count: 2 }, BONUS])).toThrow(/tool/);
    const attacker = {
      type: "score",
      target: { type: "context", target: "attacker" },
      score: "x",
    };
    expect(check(attacker, "minecraft:command_compute_default")).toThrow(
      /attacking_entity/,
    );
    const level = { type: "minecraft:enchantment_level", amount: 1 };
    expect(check(level, "minecraft:command_compute_entity")).toThrow(
      /enchantment_level/,
    );
  });

  it("allows params the context gives", () => {
    expect(
      check({ type: "set_name", name: "a", entity: "this" }),
    ).not.toThrow();
    const self = {
      type: "score",
      target: { type: "context", target: "this" },
      score: "x",
    };
    expect(check(self, "minecraft:command_compute_default")).not.toThrow();
  });

  it("skips what sits behind a condition that can never pass", () => {
    expect(check({ ...BONUS, condition: TOOL })).not.toThrow();
    expect(
      check({
        ...BONUS,
        condition: {
          type: "all_of",
          terms: [TOOL, { type: "random_chance", chance: 0.5 }],
        },
      }),
    ).not.toThrow();
    expect(
      check({
        ...BONUS,
        condition: {
          type: "any_of",
          terms: [TOOL, { type: "random_chance", chance: 0.5 }],
        },
      }),
    ).toThrow();
    expect(
      check({ ...BONUS, condition: { type: "inverted", term: TOOL } }),
    ).toThrow();
    const level = { type: "enchantment_level", amount: 1 };
    const cond = (condition: unknown) => ({
      type: "conditional",
      condition,
      on_true: level,
      on_false: 0,
    });
    expect(
      check(cond(TOOL), "minecraft:command_compute_default"),
    ).not.toThrow();
    expect(
      check(
        cond({ type: "random_chance", chance: 0.5 }),
        "minecraft:command_compute_default",
      ),
    ).toThrow();
  });
});

describe("loot-context check in commands", () => {
  const build = (version: typeof snapshot, body: (asCaller: any) => void) => {
    const dp = new Datapack("t", version);
    dp.public("fn").build(body);
    buildDatapack(dp);
    return dp.files.get("fn")!;
  };
  const bonus = new ItemModifier().apply(
    LootFunction.raw("apply_bonus", {
      enchantment: "minecraft:fortune",
      formula: "minecraft:ore_drops",
    }),
  );

  it("fails the build on 26.4 and leaves 26.3 alone", () => {
    const body = (asCaller: any) =>
      Selector.self().slot(Slot.MAINHAND).modify(bonus, asCaller);
    expect(() => build(snapshot, body)).toThrow(
      /"apply_bonus" reads .*"tool".*command_modifier/,
    );
    expect(build(v26_3, body)).toContain(
      "item modify entity @s weapon.mainhand",
    );
  });

  it("checks generated /compute arguments", () => {
    const level = f.raw({ type: "minecraft:enchantment_level", amount: 1 });
    expect(() =>
      build(snapshot, (asCaller) => asCaller.compute().entityFloat(Selector.self(), level)),
    ).toThrow(/enchantment_level/);
  });

  it("keeps math reading @s building", () => {
    const x = new Objective("x");
    const self = x.score(Selector.self());
    expect(build(snapshot, () => math`sqrt(${self})`.into(self))).toContain(
      "compute default integer",
    );
  });
});
