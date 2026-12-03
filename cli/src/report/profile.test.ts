import { describe, it, expect } from "vitest";
import { Datapack, v1_21_4, type ProfileDump } from "@helix-mc/helix";
import { formatProfileReport, toFoldedStacks } from "./profile.js";

describe("formatProfileReport", () => {
  const dp = new Datapack("prof", v1_21_4, undefined, {
    debug: { sources: true },
  });
  const heavy = dp.public("heavy");
  heavy.build((asCaller) => {
    asCaller.say("heavy");
    asCaller.say("second");
  });
  dp.tick((asServer) => {
    asServer.say("tick");
    asServer.call(heavy);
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

  it("prints the average and worst tick with lines and TS sources", () => {
    const text = formatProfileReport(dp.profileReport(raw));
    expect(text).toContain("worst tick #1");
    expect(text).toContain("heavy:1  say heavy");
    expect(text).toContain(`↳ `);
    expect(text).not.toContain("what happened");
  });

  it("emits folded stacks for flame-graph viewers", () => {
    expect(toFoldedStacks(raw).split("\n")).toContain(
      "prof:tick;prof:heavy;say heavy 9000",
    );
    expect(toFoldedStacks(raw)).toContain("other:thing;say, not ours 300");
  });

  it("prints each stretch with what changed and its hottest function", () => {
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
    const text = formatProfileReport(
      dp.profileReport({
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
      }),
    );
    expect(text).toContain('Sam: crossbow "Scoped", sneaking  hottest heavy');
    expect(text).toContain('mark "put away"');
  });
});
