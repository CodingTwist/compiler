import { describe, expect, it } from "vitest";
import { Datapack, Interaction, ItemDisplay, Selector, Tnt } from "../../../../index";
import { v1_20_1, v26_3 } from "../../../../versions/profiles";
import { buildDatapack } from "../../../codegen/codegen";
import type { VersionProfile } from "../../../../versions/profile";

/** The lines of public function `f` built for `version`. */
function lines(body: () => void, version: VersionProfile = v26_3): string[] {
  const dp = new Datapack("t", version, undefined, { optimize: { inline: false } });
  dp.public("f").build(body);
  return buildDatapack(dp).get(`data/t/${version === v1_20_1 ? "functions" : "function"}/f.mcfunction`)!.trim().split("\n");
}

describe("holder.as(factory)", () => {
  it("names a nested list element and writes the schema's number type", () => {
    expect(
      lines(() =>
        Selector.self().data.as(ItemDisplay).transformation.translation.index(1).set(-2.025),
      ),
    ).toEqual(["data modify entity @s transformation.translation[1] set value -2.025f"]);
  });

  it("uses the NBT key, not the field name", () => {
    expect(
      lines(() => Selector.self().data.as(ItemDisplay).startInterpolation.set(0)),
    ).toEqual(["data modify entity @s start_interpolation set value 0"]);
    expect(
      lines(() => Selector.self().data.as(Interaction).width.set(2)),
    ).toEqual(["data modify entity @s width set value 2.0f"]);
  });

  it("picks a renamed key per version", () => {
    const body = () => void Selector.self().data.as(Tnt).fallDistance.remove();
    expect(lines(body)).toEqual(["data remove entity @s fall_distance"]);
    expect(lines(body, v1_20_1)).toEqual(["data remove entity @s FallDistance"]);
  });

  it("rejects a key the schema lacks", () => {
    const view = Selector.self().data.as(ItemDisplay) as unknown as Record<string, unknown>;
    expect(() => view.nope).toThrow(/No NBT field "nope"/);
  });
});
