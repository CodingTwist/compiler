import { describe, it, expect } from "vitest";
import { Datapack, Id, Selector, postEffects } from "../../../index";
import { v26_3 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

describe("postEffects", () => {
  it("set clears before adding, into the ambient context", () => {
    const dp = new Datapack("t", v26_3);
    dp.public("f").build(() => {
      postEffects(Selector.self()).set(Id("t:roll")).remove(Id("t:roll"));
    });
    expect(buildDatapack(dp).get("data/t/function/f.mcfunction")!.trim()).toBe(
      "posteffect clear @s\nposteffect add @s t:roll\nposteffect remove @s t:roll",
    );
  });
});
