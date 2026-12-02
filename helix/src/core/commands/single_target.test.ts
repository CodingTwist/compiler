import { describe, it, expect } from "vitest";
import { DamageType, Datapack, Selector } from "../../index";
import { v26_2 } from "../../versions/profiles";
import { buildDatapack } from "../codegen/codegen";

/** The rendered body of one function built with `body`. */
function build(
  body: Parameters<ReturnType<Datapack["createFunction"]>["build"]>[0],
): string {
  const dp = new Datapack("t", v26_2);
  dp.public("f").build(body);
  return buildDatapack(dp).get("data/t/function/f.mcfunction")!.trim();
}

describe("single-target arguments", () => {
  it("throws on a selector that can pick many, and allows one that picks one", () => {
    expect(() =>
      build(
        () =>
          void Selector.allPlayers().health.damage(2, DamageType.MOB_ATTACK, {
            by: Selector.self(),
          }),
      ),
    ).toThrow("`health.damage` takes one entity");
    expect(
      build(
        () =>
          void Selector.allEntities()
            .limit(1)
            .health.damage(2, DamageType.MOB_ATTACK, {
              by: Selector.nearest(),
            }),
      ),
    ).toBe("damage @e[limit=1] 2 minecraft:mob_attack by @p");
  });
});
