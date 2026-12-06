import { describe, expect, it } from "vitest";
import {
  Datapack,
  EntityAnchor,
  EntityType,
  Pos,
  Selector,
} from "../../../../index";
import { v26_3 } from "../../../../versions/profiles";
import { buildDatapack } from "../../../codegen/codegen";
import { StorageData } from ".";
import { Storage } from "../../../values/storage";

/** The lines of a built public function `f`. */
function lines(body: Parameters<ReturnType<Datapack["public"]>["build"]>[0]) {
  const dp = new Datapack("t", v26_3, undefined, {
    optimize: { inline: false },
  });
  dp.public("f").build(body);
  return buildDatapack(dp)
    .get("data/t/function/f.mcfunction")!
    .trim()
    .split("\n");
}
const marker = () => Selector.allEntities().type(EntityType.MARKER).limit(1);
const self = () => Selector.self();

describe("entity vector views", () => {
  it("copies a view negated, picking the number type", () => {
    expect(
      lines(() => {
        marker().pos.x.set(self().pos.x, { scale: -1 });
        marker().rotation.pitch.set(self().rotation.pitch, { scale: -1 });
      }),
    ).toEqual([
      "execute store result entity @e[limit=1,type=minecraft:marker] Pos[0] double -0.001 run data get entity @s Pos[0] 1000",
      "execute store result entity @e[limit=1,type=minecraft:marker] Rotation[1] float -0.001 run data get entity @s Rotation[1] 1000",
    ]);
  });

  it("takes a custom precision", () => {
    expect(
      lines(() =>
        marker().motion.y.set(self().motion.y, { scale: 2, precision: 100 }),
      ),
    ).toEqual([
      "execute store result entity @e[limit=1,type=minecraft:marker] Motion[1] double 0.02 run data get entity @s Motion[1] 100",
    ]);
  });

  it("stores a scaled score into motion", () => {
    expect(
      lines((asCaller) => {
        const score = asCaller.let().scaled(1000);
        self().motion.at(0).set(score, { scale: 0.5 });
      }).at(-1),
    ).toMatch(
      /^execute store result entity @s Motion\[0\] double 0\.0005 run scoreboard players get /,
    );
  });

  it("reads a view into a new score, or into an existing one", () => {
    expect(lines(() => void self().pos.y.get(1000)).at(-1)).toMatch(
      /^execute store result score \S+ helix\.var run data get entity @s Pos\[1\] 1000$/,
    );
    expect(
      lines((asCaller) => void asCaller.let().scaled(100).set(self().rotation.yaw)).at(-1),
    ).toMatch(/run data get entity @s Rotation\[0\] 100$/);
  });

  it("reads a whole vector into new scores", () => {
    const out = lines(() => void self().pos.get(1000));
    expect(out.map((line) => line.replace(/^.* run /, ""))).toEqual([
      "data get entity @s Pos[0] 1000",
      "data get entity @s Pos[1] 1000",
      "data get entity @s Pos[2] 1000",
    ]);
  });

  it("copies exactly without options", () => {
    expect(lines(() => marker().pos.set(self().pos))).toEqual([
      "data modify entity @e[limit=1,type=minecraft:marker] Pos set from entity @s Pos",
    ]);
  });

  it("needs a type for an untyped view", () => {
    const bag = StorageData<{ a: number; b: number }>(new Storage("t:bag"));
    expect(() => lines(() => bag.a.set(bag.b, { scale: 2 }))).toThrow(
      /number type/,
    );
  });

  it("turns an entity with rotate, players included", () => {
    expect(
      lines(() => {
        marker().rotation.set(Pos.rel(0, 0));
        self().rotation.face(Pos(0, 64, 0));
        self().rotation.face(marker(), EntityAnchor.EYES);
      }),
    ).toEqual([
      "rotate @e[limit=1,type=minecraft:marker] ~ ~",
      "rotate @s facing 0 64 0",
      "rotate @s facing entity @e[limit=1,type=minecraft:marker] eyes",
    ]);
  });

  it("teleports with pos.set(Pos), many entities and players included", () => {
    expect(
      lines(() => {
        self().pos.set(Pos.local(0, 0, 1));
        Selector.allPlayers().pos.set(Pos(0, 64, 0), { rotation: Pos(90, 0) });
        self().pos.set(Pos.here(), { facing: Pos(0, 64, 0) });
        self().pos.set(Pos.here(), { facing: marker(), anchor: EntityAnchor.EYES });
      }),
    ).toEqual([
      "teleport @s ^ ^ ^1",
      "teleport @a 0 64 0 90 0",
      "teleport @s ~ ~ ~ facing 0 64 0",
      "teleport @s ~ ~ ~ facing entity @e[limit=1,type=minecraft:marker] eyes",
    ]);
  });
});

describe("entity snapshot", () => {
  it("reads the entity once, then its views from storage", () => {
    const store = new Storage("t:snap");
    expect(
      lines(() => {
        const snap = marker().snapshot(store);
        snap.pos.get();
        snap.rotation.yaw.get();
      }),
    ).toEqual([
      "data modify storage t:snap entity set from entity @e[limit=1,type=minecraft:marker]",
      "execute store result score #f.0 helix.var run data get storage t:snap entity.Pos[0] 1",
      "execute store result score #f.1 helix.var run data get storage t:snap entity.Pos[1] 1",
      "execute store result score #f.2 helix.var run data get storage t:snap entity.Pos[2] 1",
      "execute store result score #f.3 helix.var run data get storage t:snap entity.Rotation[0]",
    ]);
  });

  it("refuses to teleport a snapshot", () => {
    expect(() =>
      lines(() => marker().snapshot(new Storage("t:snap")).pos.set(Pos.here())),
    ).toThrow(/only entities can be teleported/);
  });
});
