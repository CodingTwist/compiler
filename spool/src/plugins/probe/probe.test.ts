import { describe, expect, it } from "vitest";
import {
  Datapack,
  Detect,
  EntityType,
  Pos,
  Selector,
  buildDatapack,
  v1_21_4,
} from "@helix-mc/helix";
import { installKit } from "../../kit";
import { probe } from "./index";

// Inlining off: these tests check the plugin's own functions by name.
const pack = () =>
  new Datapack("art", v1_21_4, undefined, { optimize: { inline: false } });

installKit([probe]);

function build(enabled: boolean): Map<string, string> {
  const dp = pack();
  const suite = dp.probe({ enabled });
  suite.case("tnt exists", {
    setup: (asCaller) => void asCaller.summon(EntityType.TNT, Pos.here()),
    after: 40,
    expect: Detect.entity(Selector.allEntities().type(EntityType.TNT)),
    teardown: () => void Selector.allEntities().type(EntityType.TNT).kill(),
  });
  suite.case("second", { expect: Detect.entity(Selector.allPlayers()) });
  suite.run();
  return new Map(buildDatapack(dp));
}

const text = (files: Map<string, string>): string =>
  [...files.values()].join("\n");

describe("probe", () => {
  it("captures the condition as a 0/1 score with no run clause", () => {
    expect(text(build(true))).toContain(
      "execute store success score #ok Probe if entity @e[type=minecraft:tnt]",
    );
  });

  it("chains the cases and ends at the report", () => {
    const all = text(build(true));
    expect(all).toContain(
      "schedule function art:zzzprivate/probe/tnt_exists/check 40",
    );
    expect(all).toContain(
      "schedule function art:zzzprivate/probe/second/setup 1",
    );
    expect(all).toContain("schedule function art:zzzprivate/probe/report 1");
    expect(all).toContain("function art:zzzprivate/probe/tnt_exists/setup"); // probe/run entry
  });

  it("reports both branches", () => {
    const all = text(build(true));
    expect(all).toContain("if score #ok Probe matches 1");
    expect(all).toContain("if score #ok Probe matches 0");
  });

  it("emits nothing when disabled", () => {
    const files = [...build(false).keys()].filter((path) => path.includes("probe"));
    expect(files).toEqual([]);
  });
});
