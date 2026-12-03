import { describe, it, expect } from "vitest";
import {
  Datapack,
  Pos,
  Relation,
  Selector,
  not,
} from "../../../index";
import { v26_2 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

function line(build: (asCaller: any) => void): string {
  const dp = new Datapack("t", v26_2);
  dp.public("f").build(build);
  buildDatapack(dp);
  return dp.files.get("f")!.split("\n")[0];
}

const prey = () => Selector.allPlayers().limit(1);

describe("execute aim clauses", () => {
  it("levels, steps ahead and centres on the block", () => {
    expect(
      line((asCaller) =>
        asCaller
          .execute()
          .level()
          .ahead(2)
          .blockCenter(1)
          .run((asInside: any) => asInside.say("x")),
      ),
    ).toBe(
      "execute rotated ~ 0 positioned ^ ^ ^2 align xyz positioned ~0.5 ~1 ~0.5 run say x",
    );
  });

  it("moves to the eyes", () => {
    expect(
      line((asCaller) =>
        asCaller
          .execute()
          .eyes()
          .run((asInside: any) => asInside.say("x")),
      ),
    ).toBe("execute anchored eyes positioned ^ ^ ^ run say x");
  });

  it("turns toward a target by at most the given angle", () => {
    expect(
      line((asCaller) =>
        asCaller
          .execute()
          .turnToward(prey(), { maxDegrees: 14 })
          .run((asTurned: any) =>
            asTurned.self.pos.set(Pos.here(), { rotation: Pos.rel(0, 0) }),
          ),
      ),
    ).toBe(
      "execute rotated ~ 0 positioned ^ ^ ^1 facing entity @a[limit=1] feet rotated ~ 0 positioned ^ ^ ^0.2493 facing entity @s feet rotated ~180 0 positioned as @s run teleport @s ~ ~ ~ ~ ~",
    );
  });

  it("checks facing within an angle, at a position target", () => {
    expect(
      line((asCaller) =>
        asCaller
          .execute()
          .ifFacing(Pos(0, 64, 0), { degrees: 11.5 })
          .run((asInside: any) => asInside.say("x")),
      ),
    ).toBe(
      "execute facing 0 64 0 rotated ~ 0 positioned ^ ^ ^1 rotated as @s rotated ~ 0 positioned ^ ^ ^-1 if entity @s[distance=..0.2004] positioned as @s run say x",
    );
  });

  it("checks the run's rotation against @s, keeping a tiny tolerance", () => {
    expect(
      line((asCaller) =>
        asCaller
          .execute()
          .ifRotationMatches({ degrees: 0.000573 })
          .run((asInside: any) => asInside.say("x")),
      ),
    ).toBe(
      "execute positioned ^ ^ ^1 rotated as @s positioned ^ ^ ^-1 if entity @s[distance=..0.00001] run say x",
    );
  });

  it("teleports to an entity", () => {
    expect(
      line(() => Selector.self().pos.set(prey())),
    ).toBe("teleport @s @a[limit=1]");
  });

  it("levels and copies rotation with rotate", () => {
    const dp = new Datapack("t", v26_2);
    dp.public("f").build(() => {
      Selector.self().rotation.level();
      Selector.allEntities().tag("shot").limit(1).rotation.set(Selector.self().rotation);
    });
    buildDatapack(dp);
    expect(dp.files.get("f")!.split("\n").slice(0, 2)).toEqual([
      "execute rotated as @s run rotate @s ~ 0",
      "execute rotated as @s run rotate @e[tag=shot,limit=1] ~ ~",
    ]);
  });

  it("filters related entities in on", () => {
    expect(
      line((asCaller) =>
        asCaller
          .execute()
          .on(Relation.PASSENGERS, Selector.self().tag("seat"))
          .run((asInside: any) => asInside.say("x")),
      ),
    ).toBe("execute on passengers if entity @s[tag=seat] run say x");
  });

  it("runs forEach without moving", () => {
    expect(
      line(() =>
        Selector.allEntities()
          .tag("a")
          .forEach((asA: any) => asA.say("x"), { at: false }),
      ),
    ).toBe("execute as @e[tag=a] run say x");
  });
});


describe("Selector.forEach on @s", () => {
  it("keeps the as for a filtered @s, so the filter still applies", () => {
    expect(
      line(() =>
        Selector.self()
          .tag("busy")
          .forEach((asBusy: any) => asBusy.say("x"), { at: false }),
      ),
    ).toBe("execute as @s[tag=busy] run say x");
  });
});

describe("Score.isSet", () => {
  it("tests a score against itself, so not() means it has no value yet", () => {
    const id = new Datapack("t", v26_2).objective("id").score(Selector.self());
    expect(
      line((asCaller) =>
        asCaller.if(not(id.isSet()), (asUnset: any) => id.set(1, asUnset)),
      ),
    ).toBe("execute unless score @s id = @s id run scoreboard players set @s id 1");
  });
});
