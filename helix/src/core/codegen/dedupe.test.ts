import { expect, test } from "vitest";
import { Datapack, Selector } from "../../index";
import { v1_21_4 } from "../../versions/profiles";
import { buildDatapack } from "./codegen";

/** Four `as` loops over the same two-line body, as spool's gui builds per bench. */
function pack(optimize = {}) {
  const dp = new Datapack("p", v1_21_4, undefined, { optimize });
  const o = dp.objective("o");
  dp.public("f").build((c) => {
    for (const tag of ["a", "b", "c", "d"])
      Selector.allEntities()
        .tag(tag)
        .forEach(() => {
          o.score(Selector.self()).add(1);
          o.score(Selector.self()).add(2);
        });
  });
  buildDatapack(dp);
  return dp;
}

test("identical private bodies share one file", () => {
  const dp = pack();
  const execs = [...dp.files.keys()].filter((n) => n.includes("exec_"));
  expect(execs).toEqual(["zzzprivate/f/exec_0"]);
  expect(
    dp.files
      .get("f")!
      .split("\n")
      .every((l) => l.endsWith("p:zzzprivate/f/exec_0")),
  ).toBe(true);
});

test("dedupe: false keeps every copy", () => {
  const execs = [...pack({ dedupe: false }).files.keys()].filter((n) =>
    n.includes("exec_"),
  );
  expect(execs).toHaveLength(4);
});
