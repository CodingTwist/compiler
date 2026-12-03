import { describe, expect, it } from "vitest";
import { Datapack, Item, Trigger, buildDatapack, v26_3 } from "@helix-mc/helix";
import { itemEvent } from ".";

describe("itemEvent", () => {
  it("skips the body while it's already running", () => {
    const dp = new Datapack("test", v26_3);
    itemEvent(dp, "bag", Trigger.inventoryChanged(Item.CROSSBOW), (asPlayer) =>
      asPlayer.say("hi"),
    );
    const fn = [...buildDatapack(dp).entries()].find(([file]) =>
      file.endsWith("/bag.mcfunction"),
    )![1];
    expect(fn).toContain("execute unless entity @s[tag=test.bag.busy] run");
  });
});
