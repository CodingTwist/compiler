// Seeds the level once and dispatches bodies on it.
import { describe, expect, it } from "vitest";
import { Datapack, buildDatapack, v26_3 } from "@helix-mc/helix";
import { byDifficulty, difficulty } from ".";

describe("difficulty", () => {
  it("seeds only once per pack and builds one body per level", () => {
    const dp = new Datapack("test", v26_3);
    difficulty(dp);
    difficulty(dp);
    const fn = byDifficulty(dp, "hit", (asCaller, level) => asCaller.say(level));
    dp.public("go").build(() => fn.run());
    const files = buildDatapack(dp);
    const text = (path: string) => String(files.get(`data/test/${path}`));
    expect(
      text("function/load.mcfunction").match(/run difficulty/g),
    ).toHaveLength(1);
    // One-command level bodies inline into the dispatch, which ends `go`, so it lands there.
    expect(text("function/go.mcfunction")).toContain(
      "matches 3 run return run say hard",
    );
    expect(text("function/go.mcfunction")).toContain(
      "matches 1 run return run say easy",
    );
  });
});
