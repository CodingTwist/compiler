// A small dump for the TUI tests: `tick` runs one line that calls trap/tick, which runs one heavy line.
import type { ProfileDump, ProfileReport } from "@helix-mc/helix";
import type { Data } from "./model.js";

/** The dump, with `trapNs` spent in trap/tick's line; `stretches` adds two stretches of activity. */
export function data(trapNs: number, { stretches = false } = {}): Data {
  const span = {
    calls: [],
    frames: [
      {
        stack: ["demo:tick"],
        command: "function demo:trap/tick",
        entries: 100,
        selfNs: 1e5,
      },
      {
        stack: ["demo:tick", "demo:trap/tick"],
        command: "execute as @e[tag=trap] run say hi",
        entries: 100,
        selfNs: trapNs,
      },
    ],
  };
  const dump: ProfileDump = {
    version: 1,
    mc: "26.3",
    ticks: 100,
    wallNs: 5e9,
    ...span,
    worstTick: { ...span, index: 3, ns: 2e6 },
  };
  const rep = {
    totalNs: trapNs + 1e5,
    functions: [
      { fn: "tick", calls: 100, selfNs: 1e5, totalNs: trapNs + 1e5 },
      { fn: "trap/tick", calls: 100, selfNs: trapNs, totalNs: trapNs },
    ],
    commands: [
      {
        fn: "trap/tick",
        command: "execute as @e[tag=trap] run say hi",
        selfNs: trapNs,
        entries: 100,
        line: 4,
        source: "src/modules/trap/trap.module.ts:105:8",
      },
      {
        fn: "tick",
        command: "function demo:trap/tick",
        selfNs: 1e5,
        entries: 100,
        line: 1,
      },
    ],
  };
  const report: ProfileReport = {
    ...rep,
    mc: "26.3",
    ticks: 100,
    wallNs: 5e9,
    worstCaseCommandsPerTick: 9,
    worstTick: { ...rep, index: 3, ns: 2e6 },
    activity: [],
  };
  if (stretches) {
    const player = {
      tick: 40,
      name: "Sam",
      held: "minecraft:crossbow",
      itemName: "Crossbow",
      using: true,
      sneaking: false,
      sprinting: false,
    };
    dump.segments = [
      { ...span, from: 0, to: 40, ns: 4e6 },
      { ...span, from: 40, to: 100, ns: 6e7 },
    ];
    report.activity = [
      {
        ...rep,
        from: 0,
        to: 40,
        avgNs: 1e5,
        peakTick: 3,
        peakNs: 2e5,
        changes: [],
      },
      {
        ...rep,
        from: 40,
        to: 100,
        avgNs: 1e6,
        peakTick: 41,
        peakNs: 9e6,
        changes: [player],
      },
    ];
  }
  return { dump, report, ns: "demo" };
}
