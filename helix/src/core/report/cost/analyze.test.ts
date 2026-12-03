import { describe, it, expect } from "vitest";
import { Datapack } from "../../ir/datapack";
import { Selector } from "../../frontend/nodes/selector";
import { v1_21_4 } from "../../../versions/profiles";

describe("cost report", () => {
  it("counts worst-case commands reachable from tick across called functions", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const helper = dp.public("helper");
    helper.build((asCaller) => {
      asCaller.say("a");
      asCaller.say("b");
    });
    dp.tick((asServer) => {
      asServer.say("hi");
      helper.run(); // one call line + helper's two commands
    });

    const report = dp.report();
    const tickRoot = report.tickRoots.find((root) => root.root === "tick")!;

    // tick: `say hi` + `function ...:helper` = 2; helper: 2 -> 4 total
    expect(tickRoot.worstCaseCommands).toBe(4);
    expect(tickRoot.reachableFunctions).toBe(2);
    expect(report.totalWorstCaseCommandsPerTick).toBe(4);
  });

  it("partitions a tick root's cost across its direct call sites, with guards", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const cheap = dp.public("cheap");
    cheap.build((asCaller) => asCaller.say("a"));
    const heavy = dp.public("heavy");
    heavy.build((asCaller) => {
      asCaller.say("a");
      asCaller.say("b");
      asCaller.say("c");
    });
    dp.tick((asServer) => {
      asServer.say("dispatch"); // the root's own (self) line
      cheap.run(); // unconditional
      asServer
        .execute()
        .as(Selector.allPlayers())
        .run(() => heavy.run()); // guarded
    });

    const root = dp.report().tickRoots.find((entry) => entry.root === "tick")!;

    // self = `say dispatch` + the two call lines = 3.
    expect(root.selfCommands).toBe(3);
    // Heaviest first; numbers partition the subtree (self + breakdown = worst case).
    expect(root.breakdown.map((cost) => cost.callee)).toEqual(["heavy", "cheap"]);
    expect(root.breakdown[0]).toMatchObject({
      callee: "heavy",
      commands: 3,
      functions: 1,
    });
    expect(root.breakdown[1]).toMatchObject({
      callee: "cheap",
      commands: 1,
      functions: 1,
    });
    expect(root.breakdown[0].guard).toBe("as @a");
    expect(root.breakdown[1].guard).toBe("");
    expect(
      root.selfCommands + root.breakdown.reduce((sum, cost) => sum + cost.commands, 0),
    ).toBe(root.worstCaseCommands);
  });

  it("flags an unbounded @e scan but not a narrowed one", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.tick((asServer) => {
      asServer.say("x"); // benign
      Selector.allEntities().kill(); // unbounded scan: bare @e
      Selector.allEntities().tag("registered").limit(1).kill(); // narrowed - not flagged
    });

    const report = dp.report();
    const allScans = report.unboundedScanners.flatMap((fn) => fn.unboundedScans);

    expect(allScans).toContain("@e");
    expect(allScans.some((scan) => scan.includes("limit="))).toBe(false);
    expect(allScans.some((scan) => scan.includes("tag="))).toBe(false);
  });

  it("reports no scanners for a clean tick", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.tick((asServer) => asServer.say("clean"));

    const report = dp.report();
    expect(report.unboundedScanners).toHaveLength(0);
  });
});
