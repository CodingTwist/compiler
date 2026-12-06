import type { CostReport, Lint } from "@helix-mc/helix";
import { render } from "ink-testing-library";
import { describe, expect, it } from "vitest";
import { here, root, rowsOf } from "./model.js";
import { press } from "./nav.js";
import { ReportView } from "./view.js";

const lint = (fn: string, source?: string, rule: Lint["rule"] = "redundant-as"): Lint => ({
  rule,
  fn,
  line: `execute as @e[tag=${fn}] run tag @s add x`,
  hint: "the command takes the selector directly",
  source,
});

const report: CostReport = {
  tickRoots: [
    {
      root: "tick",
      reachableFunctions: 3,
      worstCaseCommands: 40,
      selfCommands: 2,
      breakdown: [{ callee: "trap/tick", guard: "if score #trap on matches 1", commands: 38, functions: 2 }],
      recursive: false,
    },
  ],
  totalWorstCaseCommandsPerTick: 40,
  unboundedScanners: [],
  perFunction: new Map(),
  nbtReads: [],
  warnings: [],
  lints: [
    lint("spider/enable", "@twine/src/mob/builder.ts:49:53"),
    lint("sentinel/enable", "@twine/src/mob/builder.ts:49:53"),
    lint("trap/tick", "src/trap.ts:10:3", "missing-type"),
    lint("door/open"),
  ],
  allowedLints: [{ ...lint("grapple/drive"), allowed: "one tagged marker" }],
  staleAllows: [{ rule: "nbt-read", fn: "gone" }],
};

describe("report view", () => {
  it("groups warnings by rule and TS line, the pack's own before libraries", () => {
    const rows = rowsOf(report, root());
    expect(rows.map((row) => [row.label, row.amount, row.note])).toEqual([
      ["missing-type", "×1", "src/trap.ts:10:3"],
      ["redundant-as", "×1", "door/open"],
      ["stale-allow", "×1", "gone"],
      ["redundant-as", "×2", "@twine/src/mob/builder.ts:49:53"],
    ]);
    expect(rows[3]).toMatchObject({ library: true, drill: rows[3].key });
    expect(rows[0].drill).toBeUndefined();
  });

  it("goes into a group and a tick root, and Esc comes back", () => {
    const state = root();
    const go = (...keys: string[]) => keys.map((key) => press(state, key, report, 10));
    go("G", "return");
    expect(rowsOf(report, state).map((row) => row.label)).toEqual([
      "spider/enable",
      "sentinel/enable",
    ]);
    go("tab");
    expect(here(state).tab).toBe("warnings"); // tabs only switch at the top
    expect(go("return")).toEqual(["open"]);
    go("escape", "2", "return");
    expect(rowsOf(report, state).map((row) => [row.label, row.amount])).toEqual([
      ["self", "2"],
      ["trap/tick", "38"],
    ]);
    go("escape", "3", "return");
    expect(rowsOf(report, state)[0]).toMatchObject({
      label: "grapple/drive",
      note: "one tagged marker",
    });
  });

  it("shows the totals and the selected finding's hint", () => {
    const { lastFrame } = render(
      <ReportView report={report} state={root()} onEffect={() => {}} />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain("worst case 40 cmds/tick");
    expect(frame).toContain("5 warning(s) (2 in libraries)");
    expect(frame).toContain("↳ src/trap.ts:10:3");
  });
});
