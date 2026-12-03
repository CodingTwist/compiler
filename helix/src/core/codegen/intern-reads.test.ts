import { describe, it, expect } from "vitest";
import { Datapack } from "../ir/datapack";
import { buildDatapack } from "./codegen";
import { v26_3 } from "../../versions/profiles";
import { ScoreTarget } from "../values/score_target";
import { math } from "../frontend/nodes/math";
import { Sim } from "../sim";

/** A pack whose `f` sets `#out` to `#a * #a * 0.5 + #b`, with `#a` read twice. */
function pack(internReads?: boolean) {
  const dp = new Datapack("p", v26_3, undefined, { optimize: { internReads } });
  const obj = dp.objective("x");
  const [score, other, out] = ["#a", "#b", "#out"].map((holder) =>
    obj.score(ScoreTarget(holder)),
  );
  dp.public("f").build(() => math`${score} * ${score} * 0.5 + ${other}`.into(out));
  return buildDatapack(dp);
}

describe("internReads", () => {
  it("swaps a read used twice for one provider file's id, and leaves a single read inline", () => {
    const files = pack();
    const line = files.get("data/p/function/f.mcfunction")!;
    expect(line.match(/"p:zzz\/0"/g)).toHaveLength(2);
    expect(line).toContain('"name":"#b"');
    expect(
      JSON.parse(files.get("data/p/context_float_provider/zzz/0.json")!),
    ).toEqual({
      type: "from_int",
      input: {
        type: "score",
        target: { type: "fixed", name: "#a" },
        score: "x",
      },
    });
  });

  it("computes the same value as the inline formula", () => {
    const results = [true, false].map((on) => {
      const sim = new Sim(pack(on));
      sim.setScore("#a", "x", 6);
      sim.setScore("#b", "x", 4);
      sim.run("function p:f");
      expect(sim.errors).toEqual([]);
      return sim.score("#out", "x");
    });
    expect(results).toEqual([22, 22]);
  });
});
