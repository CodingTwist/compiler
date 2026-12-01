import { describe, expect, it } from "vitest";
import { Datapack, v26_3 } from "@helix-mc/helix";
import { hideCarts, HIDDEN } from ".";

describe("hideCarts", () => {
  it("blanks the cart texture, keeps a copy for the body, and redraws carts not tagged hidden", () => {
    const dp = new Datapack("test", v26_3);
    hideCarts(dp.group("a"));
    hideCarts(dp.group("b"));
    expect(
      dp.vanillaTextureDefs.get("minecraft:entity/minecart/minecart")?.opacity,
    ).toBe(0);
    expect(dp.vanillaTextureDefs.has("block/minecart")).toBe(true);
    expect(dp.resourceFileDefs.get("lang/en_us")).toEqual({
      "entity.minecraft.chest_minecart": "",
    });
    dp.report();
    const tick = dp.files.get("zzzplugin/hidden_carts/tick")!;
    expect(tick).toContain(`tag=!${HIDDEN}`);
    // The every-entity scan runs once a second; a placed cart is drawn by the event at once.
    expect(tick).toMatch(/^execute if score t20 clock matches 0 as @e/m);
    expect(dp.files.get("zzzplugin/hidden_carts/placed")).toContain(
      "distance=..8",
    );
  });
});
