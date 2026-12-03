import { describe, it, expect } from "vitest";
import { Datapack } from "../../ir/datapack";
import type { ProfileDump } from ".";
import { v1_21_4 } from "../../../versions/profiles";

/** The line this is called from, in the same (source-mapped) numbering capture uses. */
const here = () =>
  Number(/:(\d+):\d+\)?$/.exec(new Error().stack!.split("\n")[2])![1]);

describe("profile report", () => {
  const dp = new Datapack("prof", v1_21_4, undefined, {
    debug: { sources: true },
  });
  let sayHeavy = 0;
  const heavy = dp.public("heavy");
  heavy.build((asCaller) => {
    sayHeavy = here() + 1;
    asCaller.say("heavy");
    asCaller.say("second");
  });
  dp.tick((asServer) => {
    asServer.say("tick");
    heavy.run();
  });

  // A hand-written mod dump: tick calls heavy (2 of 3 ticks), plus another pack's function.
  const frame = (
    stack: string[],
    command: string,
    selfNs: number,
    entries = 1,
  ) => ({ stack, command, entries, selfNs });
  const raw: ProfileDump = {
    version: 1,
    mc: "26.2",
    ticks: 3,
    wallNs: 150e6,
    calls: [
      { stack: ["prof:tick"], count: 3 },
      { stack: ["prof:tick", "prof:heavy"], count: 2 },
      { stack: ["other:thing"], count: 1 },
    ],
    frames: [
      frame(["prof:tick"], "say tick", 1_000),
      frame(["prof:tick"], "function prof:heavy", 500, 4),
      frame(["prof:tick", "prof:heavy"], "say heavy", 9_000),
      frame(["prof:tick", "prof:heavy"], "say second", 2_000),
      frame(["other:thing"], "say; not ours", 300),
      frame([], "helixprof stop", 50),
    ],
    worstTick: {
      index: 1,
      ns: 12_000,
      calls: [{ stack: ["prof:tick", "prof:heavy"], count: 1 }],
      frames: [frame(["prof:tick", "prof:heavy"], "say heavy", 8_000)],
    },
  };

  it("splits self and total time per function, with calls and static command counts", () => {
    const report = dp.profileReport(raw);
    expect(report.totalNs).toBe(12_850);
    expect(report.worstCaseCommandsPerTick).toBe(4);
    const byFn = Object.fromEntries(report.functions.map((profiled) => [profiled.fn, profiled]));
    expect(byFn.tick).toMatchObject({
      calls: 3,
      selfNs: 1_500,
      totalNs: 12_500,
      commands: 2,
    });
    expect(byFn.heavy).toMatchObject({
      calls: 2,
      selfNs: 11_000,
      totalNs: 11_000,
      commands: 2,
    });
    expect(byFn["other:thing"]).toMatchObject({ calls: 1, selfNs: 300 });
    expect(byFn["other:thing"].commands).toBeUndefined();
    expect(report.functions[0].fn).toBe("tick"); // heaviest total first
  });

  it("maps the hottest commands back to their file line and TS source", () => {
    const report = dp.profileReport(raw);
    const hot = report.commands[0];
    expect(hot).toMatchObject({
      fn: "heavy",
      command: "say heavy",
      selfNs: 9_000,
      line: 1,
    });
    expect(hot.source).toMatch(new RegExp(`profile\\.test\\.ts:${sayHeavy}:`));
    expect(
      report.commands.find((command) => command.fn === "other:thing")!.line,
    ).toBeUndefined();
    expect(report.worstTick.commands[0]).toMatchObject({
      fn: "heavy",
      selfNs: 8_000,
    });
  });

  it("splits the capture at each player change and mark, each with its own timings", () => {
    const player = {
      name: "Sam",
      itemName: "",
      using: false,
      sneaking: false,
      sprinting: false,
    };
    const seg = (
      from: number,
      to: number,
      ns: number,
      frames = raw.frames,
    ) => ({ from, to, ns, calls: [], frames });
    const report = dp.profileReport({
      ...raw,
      tickNs: [100, 100, 900, 700, 100],
      players: [
        { ...player, tick: 0, held: "" },
        {
          ...player,
          tick: 2,
          held: "minecraft:crossbow",
          itemName: "Scoped",
          sneaking: true,
        },
      ],
      marks: [{ tick: 4, label: "put away" }],
      segments: [seg(0, 2, 200, []), seg(2, 4, 1600), seg(4, 5, 100, [])],
    });
    expect(
      report.activity.map((stretch) => [stretch.from, stretch.to, stretch.avgNs, stretch.peakTick]),
    ).toEqual([
      [0, 2, 100, 0],
      [2, 4, 800, 2],
      [4, 5, 100, 4],
    ]);
    expect(report.activity[1].commands[0]).toMatchObject({
      fn: "heavy",
      command: "say heavy",
    });
    expect(report.activity[1].changes[0]).toMatchObject({
      held: "minecraft:crossbow",
      sneaking: true,
    });
  });

  it("rejects an unknown dump version", () => {
    expect(() => dp.profileReport({ ...raw, version: 2 as 1 })).toThrow(
      /unsupported version/,
    );
  });
});
