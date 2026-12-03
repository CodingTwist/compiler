import { describe, it, expect } from "vitest";
import { Datapack, Selector, v1_21_4 } from "@helix-mc/helix";
import { renderValue } from "@helix-mc/helix/internal";
import { installKit } from "../../kit";
import { entitySet } from "./index";

installKit([entitySet]);

describe("dp.entitySet (kit)", () => {
  it("all() is a bounded @e[tag=…] scan, not a full sweep", () => {
    const dp = new Datapack("test", v1_21_4);
    const guards = dp.entitySet("guard");
    expect(renderValue(guards.all(), v1_21_4)).toBe("@e[tag=guard]");
  });

  it("nearest() narrows to a single sorted member", () => {
    const dp = new Datapack("test", v1_21_4);
    expect(renderValue(dp.entitySet("guard").nearest(), v1_21_4)).toBe(
      "@e[tag=guard,limit=1,sort=nearest]",
    );
  });

  it("add() tags entities via the vanilla tag command", () => {
    const dp = new Datapack("test", v1_21_4);
    const ref = dp.public("mark");
    ref.build((asCaller) => dp.entitySet("guard").add(asCaller, Selector.self()));
    // Render the function and assert the emitted tag-add line.
    dp.report();
    expect(dp.files.get("mark")).toContain("tag @s add guard");
  });
});
