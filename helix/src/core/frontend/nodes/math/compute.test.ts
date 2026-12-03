import { describe, it, expect } from "vitest";
import { Datapack } from "../../../ir/datapack";
import { v1_21_4, v26_3 } from "../../../../versions/profiles";
import { Objective } from "../objective";
import { ScoreVec3 } from "../score_vec3";
import { math } from ".";
import { ScoreTarget } from "../../../values/score_target";
import { ContextFloat } from "../../../values/context-provider";
import { VersionProfile } from "../../../../versions/profile";
import { Selector } from "../selector";
import { currentContext } from "../../context/ambient";

const work = new Objective("work");
const sc = (label: string) => work.score(ScoreTarget(`#${label}`));
const vec = (label: string) => ScoreVec3.from((axis) => sc(`${label}_${axis}`));

/** Build one function body and return its rendered command lines. */
function emit(build: () => void, version: VersionProfile = v1_21_4): string[] {
  // Interning would swap repeated reads for ids; these tests check the lowering itself.
  const dp = new Datapack("test", version, undefined, {
    optimize: { internReads: false },
  });
  dp.public("f").build(() => build());
  dp.report();
  return dp.files.get("f")!.split("\n").filter(Boolean);
}

const bad2 = (build: () => void) => {
  try {
    build();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected math`` to reject this");
};

describe("math`` sums", () => {
  it("flatten a long chain into one add, since deep nesting overflows the game's parser", () => {
    const terms = Array.from({ length: 300 }, (_, i) => sc(`p${i}`));
    const [line] = emit(
      () =>
        terms
          .slice(1)
          .reduce((acc, score) => math`${acc} + ${score}`, math`${terms[0]}`)
          .into(sc("sum")),
      v26_3,
    );
    expect(line.match(/"type":"add"/g)).toHaveLength(1);
  });

  it("keep integer factors exact on scoreboards, however many", () => {
    const score = work.score(ScoreTarget("#v")).scaled(1000);
    expect(emit(() => math`${score} * 2 * 3`.into(score))).toEqual([
      "scoreboard players set #_t0 work 2",
      "scoreboard players operation #v work *= #_t0 work",
      "scoreboard players set #_t0 work 3",
      "scoreboard players operation #v work *= #_t0 work",
    ]);
  });
});

describe("math`` on /compute (26.3+)", () => {
  // The grapple rope constraint:
  //   coef = -dot + min((dist^2 - ropeLen^2) / BAUM_DIV, baumMax)
  const coef = () =>
    math`-${sc("dot")} + min((${sc("dist_sq")} - ${sc("rope_len_sq")}) / ${sc("baum_div")}, ${sc("baum_max")})`.into(
      sc("coef"),
    );

  it("is one /compute command on 26.3", () => {
    const [line, ...rest] = emit(coef, v26_3);
    expect(rest).toEqual([]);
    expect(line).toBe(
      "execute store result score #coef work run compute default integer " +
        '{"type":"add","inputs":[{"type":"negate","input":' +
        '{"type":"score","target":{"type":"fixed","name":"#dot"},"score":"work"}},' +
        '{"type":"min","inputs":[{"type":"floor_div","left":{"type":"sub","left":' +
        '{"type":"score","target":{"type":"fixed","name":"#dist_sq"},"score":"work"},"right":' +
        '{"type":"score","target":{"type":"fixed","name":"#rope_len_sq"},"score":"work"}},"right":' +
        '{"type":"score","target":{"type":"fixed","name":"#baum_div"},"score":"work"}},' +
        '{"type":"score","target":{"type":"fixed","name":"#baum_max"},"score":"work"}]}]}',
    );
  });

  it("crosses to the float side and back for sqrt on 26.3", () => {
    const [line, ...rest] = emit(
      () => math`sqrt(len2(${vec("v")}))`.into(sc("speed")),
      v26_3,
    );
    expect(rest).toEqual([]);
    expect(line).toContain(
      'compute default integer {"type":"from_float","input":' +
        '{"type":"sqrt","input":{"type":"from_int","input":{"type":"add","inputs":[{"type":"mul"',
    );
  });

  it("keeps a float subexpression in floats until the destination", () => {
    // `/` after a sqrt is real division, not floor_div, and `from_float`
    // truncates exactly once - at the outside.
    const [line] = emit(() => math`sqrt(${sc("a")}) / 2`.into(sc("d")), v26_3);
    expect(line).toContain(
      'compute default integer {"type":"from_float","input":' +
        '{"type":"div","left":{"type":"sqrt","input":' +
        '{"type":"from_int","input":{"type":"score"',
    );
    expect(line).not.toContain("floor_div");
  });

  it("keeps an int-only formula off the float side entirely", () => {
    const [line] = emit(
      () => math`${sc("a")} / 2 + ${sc("b")}`.into(sc("d")),
      v26_3,
    );
    expect(line).toContain("floor_div");
    expect(line).not.toContain("from_int");
    expect(line).not.toContain("from_float");
  });

  it("crosses two vectors per axis, one /compute each", () => {
    const lines = emit(
      () => math`cross(${vec("a")}, ${vec("b")})`.into(vec("c")),
      v26_3,
    );
    expect(lines).toHaveLength(3);
    // x = a.y*b.z - a.z*b.y
    expect(lines[0]).toContain("store result score #c_x work");
    expect(lines[0]).toMatch(
      /"name":"#a_y".*"name":"#b_z".*"name":"#a_z".*"name":"#b_y"/,
    );
    expect(bad2(() => math`cross(${vec("a")}, ${sc("k")})`)).toContain(
      "vector on both sides",
    );
    const vecA = vec("a");
    expect(
      bad2(() => emit(() => math`cross(${vecA}, ${vec("b")})`.into(vecA))),
    ).toContain("reads its own destination");
  });

  it("lowers len(v) to one `length` node", () => {
    const [line] = emit(() => math`len(${vec("v")})`.into(sc("d")), v26_3);
    expect(line).toContain('{"type":"length","inputs":[{"type":"from_int"');
  });

  it("takes scalar legs in len(), as the hypotenuse", () => {
    const [line] = emit(
      () => math`len(${sc("a")}, ${sc("b")})`.into(sc("d")),
      v26_3,
    );
    expect(line).toContain('{"type":"length","inputs":[{"type":"from_int"');
    expect(bad2(() => math`len(${vec("v")}, ${sc("a")})`)).toContain(
      "argument 1 is a vector",
    );
  });

  it("splices a provider hole in as a leaf", () => {
    const [line] = emit(
      () =>
        math`round(${ContextFloat.uniform(0, 1)} * ${sc("k")})`.into(sc("d")),
      v26_3,
    );
    expect(line).toContain(
      '{"type":"round","input":{"type":"mul","inputs":' +
        '[{"type":"uniform","min":0,"max":1},{"type":"from_int"',
    );
  });

  it("makes a fractional literal float, so the coefficient survives", () => {
    // `* 0.5` used to emit `0.5` as an integer constant, which the server rejects.
    const [line] = emit(() => math`${sc("a")} * 0.5 + 1`.into(sc("d")), v26_3);
    expect(line).toContain(
      'compute default integer {"type":"from_float","input":' +
        '{"type":"add","inputs":[{"type":"mul","inputs":' +
        '[{"type":"from_int","input":{"type":"score"',
    );
    expect(line).toContain("0.5");
    // A whole-number literal still never forces a crossing.
    const [intOnly] = emit(() => math`${sc("a")} * 2 + 1`.into(sc("d")), v26_3);
    expect(intOnly).not.toContain("from_int");
    expect(intOnly).not.toContain("from_float");
  });

  it("uses a scoreboard chain of up to two commands, even on 26.3", () => {
    const on26 = (build: () => void) => emit(build, v26_3);
    expect(on26(() => math`${sc("a")} + 5`.into(sc("a")))).toEqual([
      "scoreboard players add #a work 5",
    ]);
    expect(on26(() => math`5 + ${sc("a")}`.into(sc("a")))).toEqual([
      "scoreboard players add #a work 5",
    ]);
    expect(on26(() => math`${sc("a")} - 5`.into(sc("a")))).toEqual([
      "scoreboard players remove #a work 5",
    ]);
    expect(on26(() => math`max(${sc("a")}, ${sc("b")})`.into(sc("a")))).toEqual(
      ["scoreboard players operation #a work > #b work"],
    );
    expect(on26(() => math`max(${sc("b")}, ${sc("a")})`.into(sc("a")))).toEqual(
      ["scoreboard players operation #a work > #b work"],
    );
    expect(on26(() => math`${sc("b")} + 5`.into(sc("a")))).toEqual([
      "scoreboard players operation #a work = #b work",
      "scoreboard players add #a work 5",
    ]);
    // Three commands, or an op only /compute has: /compute.
    const [long, ...rest] = on26(() =>
      math`${sc("b")} * ${sc("c")} + 5`.into(sc("a")),
    );
    expect(rest).toEqual([]);
    expect(long).toContain("compute default integer");
    expect(on26(() => math`sqrt(${sc("a")})`.into(sc("a")))[0]).toContain(
      "compute default integer",
    );
  });

  it("reads @s through the context, and other selectors via the chain", () => {
    const self = work.score(Selector.self());
    const [line] = emit(() => math`sqrt(${self})`.into(sc("a")), v26_3);
    expect(line).toContain('"target":{"type":"context","target":"this"}');

    const near = work.score(Selector.nearest());
    expect(
      emit(() => math`${near} * ${sc("b")} + ${sc("c")}`.into(sc("a")), v26_3),
    ).toEqual([
      "scoreboard players operation #a work = @p work",
      "scoreboard players operation #a work *= #b work",
      "scoreboard players operation #a work += #c work",
    ]);
    expect(
      bad2(() => emit(() => math`sqrt(${near})`.into(sc("a")), v26_3)),
    ).toContain("sqrt()");
  });

  it("hands a formula to a non-score destination as a provider", () => {
    const lines = emit(
      () =>
        currentContext()!
          .compute()
          .entityFloat(
            Selector.self(),
            math`len(${vec("v")}) * 0.05`.floatProvider,
          ),
      v26_3,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("compute entity @s float");
    expect(lines[0]).toContain('{"type":"mul","inputs":[{"type":"length"');
    expect(bad2(() => math`vec(1, 2, 3)`.floatProvider)).toContain(
      "this formula is a vector",
    );
  });
});
