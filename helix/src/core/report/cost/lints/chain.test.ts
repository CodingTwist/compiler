import { describe, it, expect } from "vitest";
import { Datapack } from "../../../ir/datapack";
import { analyzeCost, type LintRule } from "..";
import { v1_21_4 } from "../../../../versions/profiles";

/** Chain-limit findings for hand-written rendered functions. */
const chainLints = (
  files: Record<string, string>,
  allow?: [LintRule, string, string],
) => {
  const dp = new Datapack("p", v1_21_4);
  dp.files = new Map(Object.entries(files));
  if (allow) dp.allow(...allow);
  const report = analyzeCost(dp);
  return {
    open: report.lints.filter((lint) => lint.rule === "chain-limit"),
    allowed: report.allowedLints.filter((lint) => lint.rule === "chain-limit"),
  };
};

/** 1,000 commands, so 1,001 with the call. */
const leaf = Array(1000).fill("say x").join("\n");

describe("chain-limit", () => {
  it("flags an entry whose calls add up past the limit", () => {
    const { open } = chainLints({
      root: Array(70).fill("function p:zzz/leaf").join("\n"),
      "zzz/leaf": leaf,
    });
    expect(open.map((lint) => lint.fn)).toEqual(["root"]);
    expect(open[0].hint).toContain("can run 70071 commands");
    expect(open[0].hint).toContain("p:zzz/leaf");
  });

  it("counts a guarded return-run dispatch as its heaviest branch", () => {
    const branches = Array.from(
      { length: 100 },
      (_, i) =>
        `execute if score #s o matches ${i} run return run function p:zzz/leaf`,
    );
    expect(
      chainLints({ root: branches.join("\n"), "zzz/leaf": leaf }).open,
    ).toEqual([]);
  });

  it("treats a scheduled function as its own chain", () => {
    const { open } = chainLints({
      root: "schedule function p:zzz/heavy 1t",
      "zzz/heavy": Array(70).fill("function p:zzz/leaf").join("\n"),
      "zzz/leaf": leaf,
    });
    expect(open.map((lint) => lint.fn)).toEqual(["zzz/heavy"]);
  });

  it("is silenced by dp.allow", () => {
    const files = {
      root: Array(70).fill("function p:zzz/leaf").join("\n"),
      "zzz/leaf": leaf,
    };
    const { open, allowed } = chainLints(files, [
      "chain-limit",
      "root",
      "guards never all pass",
    ]);
    expect(open).toEqual([]);
    expect(allowed).toHaveLength(1);
  });

  it("counts a function allowed further down as one call", () => {
    const { open } = chainLints(
      {
        root: "function p:zzz/heavy",
        "zzz/heavy": Array(70).fill("function p:zzz/leaf").join("\n"),
        "zzz/leaf": leaf,
      },
      ["chain-limit", "zzz/heavy", "the plugin's worst case can't happen"],
    );
    expect(open).toEqual([]);
  });
});
