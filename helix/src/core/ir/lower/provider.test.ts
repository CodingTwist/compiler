import { describe, it, expect } from "vitest";
import { renderValue } from "./render";
import {
  ContextFloat as f,
  ContextInt as i,
  Datapack,
  Objective,
  ScoreTarget,
  Selector,
} from "../../../index";
import { v26_2, v26_3 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";
import { supportsCommand } from "../../../versions/capabilities";
import { float32Text } from "./provider";

const dummy = new Objective("d");
const dummyScore = (holder: string) => dummy.score(ScoreTarget(holder));

function render(build: (asCaller: any) => void, version = v26_3): string[] {
  // Interning would swap repeated reads for ids; these tests check the lowering itself.
  const dp = new Datapack("t", version, undefined, {
    optimize: { internReads: false },
  });
  dp.public("fn").build(build);
  buildDatapack(dp);
  return dp.files.get("fn")!.split("\n");
}

describe("compute capability", () => {
  it("exists in 26.3 and not in 26.2", () => {
    expect(supportsCommand(v26_3, ["compute"])).toBe(true);
    expect(supportsCommand(v26_2, ["compute"])).toBe(false);
  });
});

describe("float32Text", () => {
  it("writes the shortest decimal with the same 32-bit float", () => {
    expect(float32Text(-0.14074622094631195)).toBe("-0.14074622");
    expect(float32Text(0.1)).toBe("0.1");
    expect(float32Text(1000.0000000000001)).toBe("1000.0");
    for (const x of [Math.PI, 1e-7, -123.456, 0.012507463805377483])
      expect(Math.fround(+float32Text(x))).toBe(Math.fround(x));
    // Whole floats past int range keep `.0`, even for a double near a float32 rounding boundary.
    for (let i = 0; i < 10000; i++) {
      const x = 4418055680 + (Math.random() - 0.5) * 2048;
      const text = float32Text(x);
      expect(Math.fround(+text)).toBe(Math.fround(x));
      if (Number.isInteger(+text)) expect(text).toMatch(/\.0$/);
    }
  });
});

describe("context provider JSON", () => {
  it("renders a bare number operand as a constant, not a wrapper object", () => {
    expect(renderValue(f.mul(2, 3), v26_3)).toBe(
      '{"type":"mul","inputs":[2,3]}',
    );
  });

  it("nests recursively - the whole formula is one value", () => {
    const dist = f.sqrt(f.add(f.mul(3, 3), f.mul(4, 4)));
    expect(renderValue(dist, v26_3)).toBe(
      '{"type":"sqrt","input":{"type":"add","inputs":' +
        '[{"type":"mul","inputs":[3,3]},{"type":"mul","inputs":[4,4]}]}}',
    );
  });

  it("writes a whole number past int range as a float, which the game would reject bare", () => {
    expect(renderValue(f.mul(1e11, -3e9), v26_3)).toBe(
      '{"type":"mul","inputs":[100000000000.0,-3000000000.0]}',
    );
  });

  it("reads a score by its holder and objective", () => {
    expect(renderValue(i.score(dummyScore("#vx")), v26_3)).toBe(
      '{"type":"score","target":{"type":"fixed","name":"#vx"},"score":"d"}',
    );
  });

  it("reads @s through the context, since a fixed name is taken literally", () => {
    expect(renderValue(i.score(dummy.score(Selector.self())), v26_3)).toContain(
      '"target":{"type":"context","target":"this"}',
    );
  });

  it("rejects selectors other than @s", () => {
    expect(() =>
      renderValue(i.score(dummy.score(Selector.nearest())), v26_3),
    ).toThrow("can't read the score of `@p`");
  });

  it("carries a fallback only when one is given", () => {
    expect(renderValue(i.score(dummyScore("#vx"), 0), v26_3)).toContain('"fallback":0');
  });

  it("keeps the int-only and float-only vocabularies apart", () => {
    expect(renderValue(i.floorMod(-5, 2), v26_3)).toBe(
      '{"type":"floor_mod","left":-5,"right":2}',
    );
    expect(renderValue(f.length(1, 2, 3), v26_3)).toBe(
      '{"type":"length","inputs":[1,2,3]}',
    );
    // @ts-expect-error a float expression is not an int operand - from_int/from_float are the crossings
    i.add(f.sqrt(2));
    expect(renderValue(i.fromFloat(f.sqrt(2)), v26_3)).toBe(
      '{"type":"from_float","input":{"type":"sqrt","input":2}}',
    );
  });
});

describe("ctx.compute()", () => {
  it("stores a whole formula into a score in one command", () => {
    const speed = f.sqrt(
      f.add(f.mul(f.fromInt(i.score(dummyScore("#vx"))), f.fromInt(i.score(dummyScore("#vx"))))),
    );
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .storeResultScore(dummyScore("#speed"))
        .run((asCallerStoring: any) => asCallerStoring.compute().defaultFloat(speed, 100)),
    );
    expect(line).toBe(
      "execute store result score #speed d run compute default float " +
        '{"type":"sqrt","input":{"type":"add","inputs":[{"type":"mul","inputs":' +
        '[{"type":"from_int","input":{"type":"score","target":{"type":"fixed","name":"#vx"},"score":"d"}},' +
        '{"type":"from_int","input":{"type":"score","target":{"type":"fixed","name":"#vx"},"score":"d"}}]}]}} 100',
    );
  });

  it("is rejected when the target version has no compute command", () => {
    expect(() =>
      render((asCaller) => asCaller.compute().defaultInteger(i.add(1, 2)), v26_2),
    ).toThrow();
  });
});
