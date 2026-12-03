import { describe, it, expect } from "vitest";
import { AdvancementDef, Trigger } from ".";
import { Item } from "../item";
import { Datapack } from "../../ir/datapack";
import { buildDatapack } from "../../codegen/codegen";
import { v1_21_4 } from "../../../versions/profiles";
import { v1_20_1 } from "../../../versions/profiles";

describe("Datapack.advancement registration", () => {
  it("emits JSON under the 1.21 singular folder and returns a referenceable id", () => {
    const dp = new Datapack("mypack", v1_21_4);
    const ref = dp.advancement(
      "zzz/item/stick/on_use",
      new AdvancementDef().criterion("trigger", Trigger.usingItem(Item.STICK)),
    );
    expect(ref.render()).toBe("mypack:zzz/item/stick/on_use");

    const files = buildDatapack(dp);
    const path = "data/mypack/advancement/zzz/item/stick/on_use.json";
    expect(files.has(path)).toBe(true);
    expect(JSON.parse(files.get(path)!).criteria.trigger.trigger).toBe(
      "minecraft:using_item",
    );
  });

  it("uses the plural `advancements` folder on pre-1.21 versions", () => {
    const dp = new Datapack("mypack", v1_20_1);
    dp.advancement(
      "foo",
      new AdvancementDef().criterion("t", Trigger.of("minecraft:tick")),
    );
    const files = buildDatapack(dp);
    expect(files.has("data/mypack/advancements/foo.json")).toBe(true);
  });

  it("event emits the advancement, the reward function, and the re-arming revoke", () => {
    const dp = new Datapack("mypack", v1_21_4);
    const { advancement, fn } = dp
      .group("exit")
      .event("eat_chorus", Trigger.consumeItem(Item.CHORUS_FRUIT), (asCaller) => {
        asCaller.say("out you go");
      });
    const id = "mypack:zzzprivate/exit/eat_chorus";
    expect(advancement.render()).toBe(id);
    expect(dp.idOf(fn).render()).toBe(id);

    const files = buildDatapack(dp);
    const json = JSON.parse(
      files.get("data/mypack/advancement/zzzprivate/exit/eat_chorus.json")!,
    );
    expect(json.criteria.trigger.trigger).toBe("minecraft:consume_item");
    expect(json.rewards).toEqual({ function: id });

    const lines = files
      .get("data/mypack/function/zzzprivate/exit/eat_chorus.mcfunction")!
      .trim()
      .split("\n");
    expect(lines[0]).toBe(`advancement revoke @s only ${id}`);
  });

  it("event with several named triggers fires on any of them", () => {
    const dp = new Datapack("mypack", v1_21_4);
    dp.event(
      "click",
      {
        left: Trigger.of("minecraft:tick"),
        right: Trigger.of("minecraft:location"),
      },
      () => {},
    );
    const json = JSON.parse(
      buildDatapack(dp).get("data/mypack/advancement/zzzprivate/click.json")!,
    );
    expect(Object.keys(json.criteria)).toEqual(["left", "right"]);
    expect(json.requirements).toEqual([["left", "right"]]);
  });

  it("rejects re-registering a name with a different definition", () => {
    const dp = new Datapack("mypack", v1_21_4);
    dp.advancement(
      "foo",
      new AdvancementDef().criterion("t", Trigger.of("minecraft:tick")),
    );
    expect(() =>
      dp.advancement(
        "foo",
        new AdvancementDef().criterion("t", Trigger.of("minecraft:impossible")),
      ),
    ).toThrow();
  });
});
