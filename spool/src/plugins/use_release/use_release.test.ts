import { describe, expect, it } from "vitest";
import { Datapack, Item, Selector, v26_3 } from "@helix-mc/helix";
import { useRelease } from ".";

describe("useRelease", () => {
  it("runs onRelease for players tagged using but not using now, then moves now to using", () => {
    const dp = new Datapack("test", v26_3);
    const scope = useRelease(dp, "scope", {
      item: Item.SPYGLASS,
      onRelease: (asPlayer) => asPlayer.say("let go"),
    });
    dp.public("tick").build((asPlayer) => scope.tick(asPlayer));
    dp.report();
    const all = [...dp.files.values()].join("\n");
    expect(scope.using).toBe("scope.using");
    expect(all).toContain(
      "execute as @a[tag=scope.using,tag=!scope.using_now] run",
    );
    expect(all).toContain("say let go");
    expect(all).toContain("tag @s add scope.using_now");
  });

  it("runs onPress only on a use tick before the player is tagged using", () => {
    const dp = new Datapack("test", v26_3);
    const wand = useRelease(dp, "wand", {
      item: Item.STICK,
      onPress: (asPlayer) => asPlayer.say("press"),
    });
    dp.public("tick").build((asPlayer) => wand.tick(asPlayer));
    dp.report();
    const all = [...dp.files.values()].join("\n");
    expect(all).toContain(
      "execute unless entity @s[tag=wand.using] unless entity @s[tag=wand.using_now] run say press",
    );
  });

  it("checks only who `who` picks, e.g. the player running it", () => {
    const dp = new Datapack("test", v26_3);
    const scope = useRelease(dp, "scope", { item: Item.SPYGLASS });
    dp.public("held").build((asPlayer) => scope.tick(asPlayer, Selector.self));
    dp.report();
    const all = [...dp.files.values()].join("\n");
    expect(all).toContain(
      "tag @s[tag=scope.using,tag=!scope.using_now] remove scope.using",
    );
    expect(all).not.toContain("@a");
  });
});
