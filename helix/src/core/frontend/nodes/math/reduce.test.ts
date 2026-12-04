import { describe, it, expect } from "vitest";
import { Datapack } from "../../../ir/datapack";
import { v1_21_4, v26_3 } from "../../../../versions/profiles";
import { VersionProfile } from "../../../../versions/profile";
import { Objective } from "../objective";
import { ScoreTarget } from "../../../values/score_target";
import { math } from ".";

const work = new Objective("work");
const sc = (label: string) => work.score(ScoreTarget(`#${label}`));
const list = (label: string, n: number) => Array.from({ length: n }, (_, i) => sc(`${label}${i}`));

/** Build one function body and return its rendered command lines. */
function emit(build: () => void, version: VersionProfile = v1_21_4): string[] {
  const dp = new Datapack("test", version, undefined, { optimize: { internReads: false } });
  dp.public("f").build(() => build());
  dp.report();
  return dp.files.get("f")!.split("\n").filter(Boolean);
}

describe("math list forms", () => {
  it("sum a list as one flat add", () => {
    const [line] = emit(() => math.sum(list("x", 200)).into(sc("out")), v26_3);
    expect(line.match(/"type":"add"/g)).toHaveLength(1);
  });

  it("take the max of a list as one flat max", () => {
    const [line] = emit(() => math.max(list("x", 128)).into(sc("out")), v26_3);
    expect(line.match(/"type":"max"/g)).toHaveLength(1);
  });

  it("lower to scoreboard operations below 26.3", () => {
    expect(emit(() => math.min(list("x", 3)).into(sc("out")))).toEqual([
      "scoreboard players operation #out work = #x0 work",
      "scoreboard players operation #out work < #x1 work",
      "scoreboard players operation #out work < #x2 work",
    ]);
  });

  it("dot scores with plain weights, which become literals", () => {
    const [line] = emit(() => math.dot(list("x", 2), new Float32Array([2, 3])).into(sc("out")), v26_3);
    expect(line.match(/"type":"add"/g)).toHaveLength(1);
    expect(line).toContain('"#x0"},"score":"work"},2]');
    expect(line).toContain('"#x1"},"score":"work"},3]');
  });

  it("match the same formula written out", () => {
    const [xs, ys] = [list("x", 3), list("y", 3)];
    const written = emit(() => math`${xs[0]} * ${ys[0]} + ${xs[1]} * ${ys[1]} + ${xs[2]} * ${ys[2]}`.into(sc("out")), v26_3);
    expect(emit(() => math.dot(xs, ys).into(sc("out")), v26_3)).toEqual(written);
  });

  it("refuse an empty list and lists of different lengths", () => {
    expect(() => math.sum([])).toThrow(/at least one term/);
    expect(() => math.dot(list("x", 2), [1])).toThrow(/differ in length/);
  });
});
