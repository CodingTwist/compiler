import { describe, it, expect } from "vitest";
import { Datapack } from "../../ir/datapack";
import { Selector } from "../../frontend/nodes/selector";
import { Nbt, Byte } from "../../values/nbt";
import { v1_21_4 } from "../../../versions/profiles";

describe("nbt read warnings", () => {
  const read = (asCaller: any) =>
    asCaller
      .execute()
      .as(
        Selector.allEntities()
          .tag("x")
          .nbt(Nbt({ OnGround: Byte(1) })),
      )
      .run((asTarget: any) => asTarget.say("landed"));

  it("warns on an ungated read every tick", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.tick(read);
    const report = dp.report();
    expect(report.warnings).toHaveLength(1);
    expect(report.warnings[0]).toMatchObject({ fn: "tick", period: 1 });
  });

  it("reads the cadence off clock gates, nested ones by lcm", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const inner = dp.public("inner");
    inner.build(read);
    const outer = dp.public("outer");
    outer.build((asCaller) => asCaller.if(dp.timing.phaseGate(dp, 2), () => inner.run()));
    const slow = dp.public("slow");
    slow.build(read);
    dp.tick((asServer) => {
      asServer.if(dp.timing.phaseGate(dp, 10), () => outer.run());
      asServer.if(dp.timing.phaseGate(dp, 2), () => slow.run());
    });
    const report = dp.report();
    expect(report.nbtReads.find((entry) => entry.fn === "inner")!.period).toBe(10);
    expect(report.warnings.map((warning) => [warning.fn, warning.period])).toEqual([["slow", 2]]);
  });

  it("allowNbtRead moves a read out of the warnings, down through what it calls", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const child = dp.public("child");
    child.build(read);
    const hot = dp.public("hot");
    hot.build((asCaller) => {
      read(asCaller);
      child.run();
    });
    dp.tick(() => hot.run());
    dp.allowNbtRead(hot, "landing check");
    const report = dp.report();
    expect(report.warnings).toEqual([]);
    expect(report.nbtReads.find((entry) => entry.fn === "child")!.allowed).toBe(
      "landing check",
    );
  });

  it("ctx.allow silences its own function from inside a nested body", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const hot = dp.public("hot");
    hot.build((asCaller) => {
      read(asCaller);
      asCaller.if(dp.timing.phaseGate(dp, 2), (asCallerIf) =>
        asCallerIf.allow("nbt-read", "landing check"),
      );
    });
    dp.tick(() => hot.run());
    const report = dp.report();
    expect(report.warnings).toEqual([]);
    expect(report.staleAllows).toEqual([]);
    expect(report.nbtReads.find((entry) => entry.fn === "hot")!.allowed).toBe(
      "landing check",
    );
  });

  it("still warns on a callee reached another way without the allow", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const shared = dp.public("shared");
    shared.build(read);
    const hot = dp.public("hot");
    hot.build(() => shared.run());
    dp.tick(() => {
      hot.run();
      shared.run();
    });
    dp.allowNbtRead(hot, "fine");
    expect(dp.report().warnings.map((warning) => warning.fn)).toEqual(["shared"]);
  });
});
