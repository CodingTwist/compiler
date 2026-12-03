import { describe, it, expect } from "vitest";
import { renderValue } from "../render";
import { itemPredicate } from "../item/forms";
import { predicateJson } from ".";
import { Predicate, PredicateRef } from "../../../values/predicate";
import { Nbt, Short } from "../../../values/nbt";
import { Item } from "../../../values/item";
import { Datapack } from "../../datapack";
import { buildDatapack } from "../../../codegen/codegen";
import { Selector } from "../../../frontend/nodes/selector";
import { Dispatcher, CodegenContext } from "../../commandhandler";
import { createHandlerMap } from "../../../codegen/codegen";
import { IfElseNode, predicateCheck } from "../../../commands/if";
import { FunctionNode } from "../../node";
import { Objective } from "../../../frontend/nodes/objective";
import { ScoreTarget } from "../../../values/score_target";
import { FunctionContext } from "../../../frontend/context";
import { v1_21_4 } from "../../../../versions/profiles";
import { v1_20_1, v26_3 } from "../../../../versions/profiles";

describe("Predicate builder", () => {
  it("renders scoreValue as value_check before 26.3 and int_value_check since", () => {
    const predicate = Predicate.scoreValue(
      new Objective("obj").score(ScoreTarget("#x")),
      1,
    );
    expect(predicateJson(predicate, v1_21_4)).toMatchObject({
      condition: "minecraft:value_check",
      range: 1,
    });
    expect(predicateJson(predicate, v26_3)).toMatchObject({
      type: "minecraft:int_value_check",
      test: 1,
    });
  });

  it("scoreValue rejects a selector holder", () => {
    expect(() =>
      Predicate.scoreValue(new Objective("obj").score(Selector.self()), 1),
    ).toThrow(/fake-player/);
  });

  it("renders an entity_properties check with an embedded NBT match", () => {
    const predicate = Predicate.entity({
      type: "zombie",
      nbt: Nbt({ SleepTimer: Short(100) }),
    });
    expect(predicateJson(predicate, v1_21_4)).toEqual({
      condition: "minecraft:entity_properties",
      entity: "this",
      predicate: {
        type: "minecraft:zombie",
        nbt: "{SleepTimer:100s}",
      },
    });
  });

  it("composes all_of / any_of / inverted", () => {
    const onFire = Predicate.entity({ flags: { is_on_fire: true } });
    const sneaking = Predicate.entity({ flags: { is_sneaking: true } });
    const combined = onFire.and(sneaking.not());
    const json = predicateJson(combined, v1_21_4) as Record<string, unknown>;
    expect(json.condition).toBe("minecraft:all_of");
    const terms = json.terms as Record<string, unknown>[];
    expect(terms[0].condition).toBe("minecraft:entity_properties");
    expect(terms[1].condition).toBe("minecraft:inverted");
  });

  it("gates newer flags by version", () => {
    const grounded = Predicate.entity({ flags: { is_on_ground: true } });
    expect((predicateJson(grounded, v1_21_4) as any).predicate.flags).toEqual({
      is_on_ground: true,
    });
    expect(() => predicateJson(grounded, v1_20_1)).toThrow(
      "is_on_ground isn't supported until Minecraft 1.21",
    );
  });

  it("renders entity_scores bounds", () => {
    const predicate = Predicate.scores({ kills: { min: 5 }, deaths: 0 });
    expect(predicateJson(predicate, v1_21_4)).toEqual({
      condition: "minecraft:entity_scores",
      entity: "this",
      scores: { kills: { min: 5, max: undefined }, deaths: 0 },
    });
  });
});

describe("Datapack.predicate registration", () => {
  it("emits a predicate JSON file under the 1.21 singular folder and returns a ref", () => {
    const dp = new Datapack("mypack", v1_21_4);
    const ref = dp.predicate(
      "sleeping",
      Predicate.entity({ nbt: Nbt({ SleepTimer: Short(1) }) }),
    );
    expect(ref).toBeInstanceOf(PredicateRef);
    expect(ref.id).toBe("mypack:sleeping");

    const files = buildDatapack(dp);
    const path = "data/mypack/predicate/sleeping.json";
    expect(files.has(path)).toBe(true);
    expect(JSON.parse(files.get(path)!)).toMatchObject({
      condition: "minecraft:entity_properties",
    });
  });

  it("uses the plural `predicates` folder on pre-1.21 versions", () => {
    const dp = new Datapack("mypack", v1_20_1);
    dp.predicate("foo", Predicate.randomChance(0.5));
    const files = buildDatapack(dp);
    expect(files.has("data/mypack/predicates/foo.json")).toBe(true);
  });

  it("rejects re-registering a name with a different definition", () => {
    const dp = new Datapack("mypack", v1_21_4);
    dp.predicate("foo", Predicate.randomChance(0.5));
    expect(() => dp.predicate("foo", Predicate.randomChance(0.25))).toThrow();
  });
});

describe("Item as single source of truth (give <-> predicate)", () => {
  it("renders one Item definition to both a give stack and a match_tool predicate", () => {
    const excalibur = Item.DIAMOND_SWORD.named("Excalibur")
      .enchant("sharpness", 5)
      .modelData(1234);

    // Give form: the item-stack string.
    expect(renderValue(excalibur, v1_21_4)).toBe(
      `minecraft:diamond_sword[custom_name='{"text":"Excalibur"}',custom_model_data={floats:[1234]},enchantments={"minecraft:sharpness":5}]`,
    );

    // Predicate form: built from the SAME components, no redefinition.
    expect(predicateJson(Predicate.matchTool(excalibur), v1_21_4)).toEqual({
      condition: "minecraft:match_tool",
      predicate: {
        items: "minecraft:diamond_sword",
        components: {
          "minecraft:custom_name": { text: "Excalibur" },
          "minecraft:custom_model_data": { floats: [1234] },
          "minecraft:enchantments": { "minecraft:sharpness": 5 },
        },
      },
    });
  });

  it("lowers the same Item to NBT-era give + predicate on pre-1.21", () => {
    const item = Item.DIAMOND_SWORD.named("Excalibur").enchant("sharpness", 5);
    expect(renderValue(item, v1_20_1)).toBe(
      `minecraft:diamond_sword{display:{Name:'{"text":"Excalibur"}'},Enchantments:[{id:"minecraft:sharpness",lvl:5}]}`,
    );
    expect(itemPredicate(item, v1_20_1)).toEqual({
      items: ["minecraft:diamond_sword"],
      nbt: `{display:{Name:'{"text":"Excalibur"}'},Enchantments:[{id:"minecraft:sharpness",lvl:5}]}`,
    });
  });
});

describe("Selector.predicate integration", () => {
  it("adds a predicate=<id> arm from a PredicateRef", () => {
    const dp = new Datapack("mypack", v1_21_4);
    const ref = dp.predicate(
      "hider",
      Predicate.entity({ flags: { is_sneaking: true } }),
    );
    const sel = Selector.allPlayers().predicate(ref);
    expect(renderValue(sel, v1_21_4)).toBe("@a[predicate=mypack:hider]");
  });

  it("accepts a raw id string and normalizes the namespace", () => {
    const sel = Selector.allEntities().predicate("mypack:hider");
    expect(renderValue(sel, v1_21_4)).toBe("@e[predicate=mypack:hider]");
  });
});

describe("predicateCheck in ctx.if", () => {
  function env() {
    const dp = new Datapack("mypack", v1_21_4);
    const dispatcher = new Dispatcher(createHandlerMap());
    const codegen = new CodegenContext(dp, dispatcher);
    return { dp, dispatcher, ctx: codegen };
  }

  it("compiles to `execute if predicate <id> run ...`", () => {
    const { dp, dispatcher, ctx } = env();
    const ref = dp.predicate(
      "hider",
      Predicate.entity({ flags: { is_sneaking: true } }),
    );

    const thenBody = new FunctionNode("__scratch");
    const innerCtx = new FunctionContext(thenBody, v1_21_4);
    innerCtx.say("hi");

    dispatcher.dispatch(new IfElseNode(predicateCheck(ref), thenBody), ctx);
    expect(ctx.lines[0]).toContain("execute if predicate mypack:hider run");
  });
});
