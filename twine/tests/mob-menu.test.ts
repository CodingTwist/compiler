import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { Block, buildDatapack, Display, Husk, v26_3 } from "@helix-mc/helix";
import { Module } from "../src/core/module.decorator";
import { DatapackFactory } from "../src/core/factory";
import { defineMob } from "../src/mob/builder";

const rig = () => Display(Block.STONE);
const ghoul = defineMob(Husk({}), rig()).toModule("ghoul", {
  group: "Undead",
  tags: ["boss"],
});
const imp = defineMob(Husk({}), rig()).toModule("imp");
const hidden = defineMob(Husk({}), rig()).toModule("hidden", { menu: false });
@Module({ name: "root", imports: [ghoul, imp, hidden] })
class Root {}

describe("mob menu", () => {
  const files = buildDatapack(
    DatapackFactory.create(Root as never, {
      name: "test",
      env: "dev",
      version: v26_3,
    }),
  );
  const dialog = (name: string) =>
    JSON.parse(files.get(`data/test/dialog/${name}.json`)!);
  const labels = (name: string) =>
    dialog(name).actions.map((action: { label: { text: string } }) => action.label.text);

  it("lists groups, then tags, leaving out menu: false", () => {
    expect(files.get("data/test/function/mobs.mcfunction")).toContain(
      "dialog show @s test:mobs",
    );
    expect(labels("mobs")).toEqual(["Other (1)", "Undead (1)", "#boss (1)"]);
  });

  it("summons each mob from its pages", () => {
    const [btn] = dialog("mobs/undead").actions;
    expect(btn.label.text).toBe("Ghoul");
    expect(btn.action.command).toMatch(/^function test:.*ghoul\/summon$/);
    expect(labels("mobs/tag_boss")).toEqual(["Ghoul"]);
  });
});
