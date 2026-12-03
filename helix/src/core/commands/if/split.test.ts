import { describe, expect, it } from "vitest";
import { Datapack, ScoreTarget, Sim } from "../../../index";
import { v26_3 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

/** A chain over `values` on `#x`, each setting `#hit`; else adds 1000 to `#else`. */
function pack(
  values: number[],
  opts: { optimize?: object; withElse?: boolean } = {},
) {
  const dp = new Datapack("p", v26_3, undefined, {
    optimize: opts.optimize ?? {},
  });
  const objective = dp.objective("o");
  const x = objective.score(ScoreTarget("#x"));
  const hit = objective.score(ScoreTarget("#hit"));
  const other = objective.score(ScoreTarget("#else"));
  dp.public("f").build((asCaller) => {
    let chain = asCaller.if(x.equal(values[0]), () => hit.set(values[0]));
    for (const value of values.slice(1))
      chain = chain.elif(x.equal(value), () => hit.set(value));
    if (opts.withElse) chain.else(() => other.add(1000));
  });
  return { dp, files: buildDatapack(dp) };
}

const fns = (files: Map<string, string>) =>
  [...files.keys()].filter((file) => file.endsWith(".mcfunction"));
// 20 branches with gaps (odd numbers missing), so some values fall between ranges.
const EVENS = Array.from({ length: 20 }, (_, i) => i * 2);

describe("split if/elif chains", () => {
  it("searches ranges and hits the right branch, else exactly once, for every value", () => {
    const { files } = pack(EVENS, { withElse: true });
    const top = files.get("data/p/function/f.mcfunction")!;
    expect(top).toMatch(
      /matches 0\.\.18 run return run function p:\S+_split_\d+/,
    );
    for (let value = -2; value <= 42; value++) {
      const sim = new Sim(files);
      sim.setScore("#x", "o", value);
      sim.setScore("#hit", "o", -1);
      sim.setScore("#else", "o", 0);
      sim.run("function p:f");
      const even = value >= 0 && value <= 38 && value % 2 === 0;
      expect([value, sim.score("#hit", "o")]).toEqual([value, even ? value : -1]);
      expect([value, sim.score("#else", "o")]).toEqual([value, even ? 0 : 1000]);
    }
  });

  it("keeps a flat chain below 16 branches, with splitChains off, or when ranges overlap", () => {
    const flat = (files: Map<string, string>) =>
      !fns(files).some((file) => file.includes("_split_"));
    expect(flat(pack(EVENS.slice(0, 15)).files)).toBe(true);
    expect(flat(pack(EVENS, { optimize: { splitChains: false } }).files)).toBe(
      true,
    );
    expect(flat(pack([...EVENS, 4]).files)).toBe(true);
  });
});
