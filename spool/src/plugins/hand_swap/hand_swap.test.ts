import { describe, expect, it } from "vitest";
import { Datapack, Item, v26_3 } from "@helix-mc/helix";
import { handSwap } from ".";

describe("handSwap", () => {
  it("runs beforeFlip, swaps the hands through the cursor, then runs onTap", () => {
    const dp = new Datapack("test", v26_3);
    const swap = handSwap(dp.group("wand"), "wand", {
      item: Item.STICK,
      beforeFlip: (asPlayer) => {
        asPlayer.say("before");
        return "tap";
      },
      onTap: (asPlayer, before) => asPlayer.say(before),
      onChange: (asPlayer) => asPlayer.say("change"),
    });
    dp.report();
    expect(swap.tag).toBe("wand.in_off");
    const flip = [...dp.files]
      .find(([file]) => file.endsWith("wand/flip"))![1]
      .split("\n")
      .filter((line) => !line.startsWith("#"));
    expect(flip[0]).toBe("say before");
    expect(flip[1]).toBe(
      "item replace entity @s player.cursor from entity @s weapon.mainhand",
    );
    expect(flip.at(-1)).toBe("say tap");
    const all = [...dp.files.values()].join("\n");
    expect(all).toContain("unless entity @s[tag=wand.in_off]");
    expect(all).toContain("say change");
  });
});
