import { describe, it, expect } from "vitest";
import { declaredSymbols, isDeclaredByPack } from "./symbols";

describe("pack-declared symbols", () => {
  it("treats the pack's own registry entries, functions and objectives as declared", () => {
    const declared = declaredSymbols(
      new Map([
        ["data/p/enchantment/fire_bolts.json", "{}"],
        [
          "data/p/function/a/b.mcfunction",
          "scoreboard objectives add hp dummy",
        ],
      ]),
    );
    expect(
      isDeclaredByPack("Cannot find enchantment “p:fire_bolts”", declared),
    ).toBe(true);
    expect(isDeclaredByPack("Cannot find function “p:a/b”", declared)).toBe(
      true,
    );
    expect(isDeclaredByPack("Cannot find objective “hp”", declared)).toBe(true);
    expect(
      isDeclaredByPack("Cannot find enchantment “p:missing”", declared),
    ).toBe(false);
  });
});
