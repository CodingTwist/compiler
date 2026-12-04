import { NbtPath } from "../../values/nbt/path";
import { describe, it, expect } from "vitest";
import { Datapack, Pos, Selector } from "../../../index";
import { v26_2 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

function render(build: (asCaller: any) => void): string {
  const dp = new Datapack("t", v26_2);
  dp.public("f").build(build);
  const files = buildDatapack(dp);
  return files.get("data/t/function/f.mcfunction")!.trim();
}

describe("data modify entity/block cross-transfer", () => {
  it("entitySetFromBlock renders `data modify entity ... set from block ...`", () => {
    const line = render((asCaller) =>
      asCaller
        .data()
        .modify()
        .entitySetFromBlock(
          Selector.allEntities().tag("TunnelStorageEntity").limit(1),
          NbtPath("Items"),
          Pos(2850, 41, 2773),
          NbtPath("Items"),
        ),
    );
    expect(line).toBe(
      "data modify entity @e[tag=TunnelStorageEntity,limit=1] Items set from block 2850 41 2773 Items",
    );
  });

  it("blockSetFromEntity renders `data modify block ... set from entity ...`", () => {
    const line = render((asCaller) =>
      asCaller
        .data()
        .modify()
        .blockSetFromEntity(
          Pos(2859, 41, 2776),
          NbtPath("Items"),
          Selector.allEntities().tag("TunnelStorageEntity").limit(1),
          NbtPath("Items"),
        ),
    );
    expect(line).toBe(
      "data modify block 2859 41 2776 Items set from entity @e[tag=TunnelStorageEntity,limit=1] Items",
    );
  });
});

describe("sel.data", () => {
  it("throws on a selector that can pick more than one entity", () => {
    expect(() => Selector.allEntities().tag("x").data).toThrow(/takes one entity/);
    expect(() => Selector.allEntities().tag("x").limit(1).data).not.toThrow();
  });
});
