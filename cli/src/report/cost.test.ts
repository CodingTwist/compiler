import type { CostReport } from "@helix-mc/helix";
import { describe, expect, it } from "vitest";
import { formatCostReport } from "./cost.js";

const report = (over: Partial<CostReport>): CostReport => ({
  tickRoots: [],
  totalWorstCaseCommandsPerTick: 0,
  unboundedScanners: [],
  perFunction: new Map(),
  nbtReads: [],
  warnings: [],
  lints: [],
  allowedLints: [],
  staleAllows: [],
  ...over,
});

describe("formatCostReport", () => {
  it("prints an nbt read with its period, count and TS line", () => {
    const warning = {
      fn: "tick",
      period: 1,
      line: "data get entity @s Rotation[0]",
      count: 2,
      source: "src/a.ts:3:5",
    };
    const text = formatCostReport(report({ warnings: [warning], nbtReads: [warning] }));
    expect(text).toContain("WARN nbt read every 1 tick(s) in tick");
    expect(text).toContain("(×2)");
    expect(text).toContain("↳ src/a.ts:3:5");
  });

  it("names allowed reads with why", () => {
    const text = formatCostReport(
      report({
        nbtReads: [
          { fn: "hot", period: 1, line: "", allowed: "landing check" },
        ],
      }),
    );
    expect(text).toContain("hot (landing check)");
  });

  it("prints a guarded lint as 'up to', and a repeated one as a count", () => {
    const lint = {
      rule: "missing-type" as const,
      fn: "leave",
      line: "kill @e[tag=a]",
      hint: "add type=",
      period: 1,
      guarded: true,
      count: 3,
    };
    const text = formatCostReport(report({ lints: [lint] }));
    expect(text).toContain("(up to every 1 tick(s))");
    expect(text).toContain("(+2 similar)");
  });

  it("lists allowed lints by rule, and warns on an allow that names nothing", () => {
    const lint = {
      rule: "missing-type" as const,
      fn: "hot",
      line: "",
      hint: "",
      allowed: "tags span types",
    };
    const text = formatCostReport(
      report({
        allowedLints: [lint, { ...lint, fn: "child" }],
        staleAllows: [{ rule: "nbt-read", fn: "mob/state/gone" }],
      }),
    );
    expect(text).toContain(
      "allowed missing-type: hot (tags span types), child (tags span types)",
    );
    expect(text).toContain(
      'dp.allow("nbt-read", "mob/state/gone") names no function',
    );
  });
});
