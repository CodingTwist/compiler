import { describe, it, expect } from "vitest";
import { Datapack, Selector } from "../../../index";
import { v26_3 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

describe("postEffects", () => {
  it("set clears before adding, into the ambient context", () => {
    const dp = new Datapack("t", v26_3);
    const roll = dp.postEffect("roll");
    dp.public("f").build(() => {
      Selector.self().postEffects.set(roll).remove(roll);
    });
    expect(buildDatapack(dp).get("data/t/function/f.mcfunction")!.trim()).toBe(
      "posteffect clear @s\nposteffect add @s t:roll\nposteffect remove @s t:roll",
    );
  });
});
