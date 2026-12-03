import { describe, expect, it } from "vitest";
import { Advancement, Datapack, Objective, Selector } from "../../index";
import { v26_3 } from "../../versions/profiles";
import { buildDatapack } from "../codegen/codegen";

describe("generated verbs default their leading target to @s", () => {
  it("works inside forEach", () => {
    const dp = new Datapack("t", v26_3);
    const game = new Objective("game");
    dp.public("f").build(() => {
      Selector.allPlayers().forEach((asCaller) => {
        game.score(Selector.self()).add(1);
        asCaller.say("tick!");
        asCaller.advancement().grantEverything();
        asCaller.advancement().grantOnly(Advancement("t:a"), "c");
        asCaller.advancement().revokeEverything(Selector.allPlayers());
      });
    });
    const out = [...buildDatapack(dp)]
      .filter(([file]) => file.endsWith(".mcfunction"))
      .map(([, text]) => text)
      .join("\n");
    expect(out).toContain("advancement grant @s everything");
    expect(out).toContain("advancement grant @s only t:a c");
    expect(out).toContain("advancement revoke @a everything");
  });
});
