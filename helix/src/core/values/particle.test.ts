import { describe, it, expect } from "vitest";
import { Trail } from "./particle";
import { macroArg } from "./macro";
import { particleString } from "../ir/lower/particle";
import { v1_20_4, v26_2 } from "../../versions/profiles";

describe("Trail", () => {
  it("renders color, target and duration", () => {
    expect(particleString(Trail(0xff0000, [1, 2, 3], 20), v26_2)).toBe(
      "minecraft:trail{color:[1.0f,0.0f,0.0f],target:[1.0d,2.0d,3.0d],duration:20}",
    );
  });

  it("takes a macro arg as the target", () => {
    expect(particleString(Trail(0, macroArg("Pos"), 5), v26_2)).toBe(
      "minecraft:trail{color:[0.0f,0.0f,0.0f],target:$(Pos),duration:5}",
    );
  });

  it("throws before 1.21.4", () => {
    expect(() => particleString(Trail(0, [0, 0, 0], 5), v1_20_4)).toThrow(
      "until Minecraft 1.21.4",
    );
  });
});
