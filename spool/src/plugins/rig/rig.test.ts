// A rig on its own: summon, face, relay, and cleanup, emitted once however often they're called.
import { describe, expect, it } from "vitest";
import {
  Block,
  DamageType,
  Datapack,
  Display,
  Selector,
  buildDatapack,
  v26_3,
} from "@helix-mc/helix";
import { rig } from ".";

describe("rig", () => {
  it("rides a vehicle and cleans up without a mob", () => {
    const dp = new Datapack("test", v26_3);
    const cartRig = rig(dp.group("cart"), {
      name: "cart",
      model: Display(Block.STONE).hitbox(1, 1),
    });
    const cart = () => Selector.allEntities().tag("cart").limit(1);
    dp.public("spawn").build((asCaller) => cartRig.summonOn(asCaller, cart));
    dp.public("poll").build((asCaller) => {
      cartRig.face(asCaller);
      cartRig.face(asCaller);
      cartRig.relayHits(asCaller, { damage: 2 });
    });
    dp.public("sweep").build((asCaller) => {
      cartRig.markOrphans(asCaller);
      cartRig.sweep(asCaller);
    });
    const files = buildDatapack(dp);
    const text = (name: string) =>
      String(files.get(`data/test/function/${name}.mcfunction`));
    expect(text("spawn")).toContain("run ride @s mount @e[tag=cart,limit=1]");
    expect(text("spawn")).toContain("on passengers run tag @s remove cart.new");
    expect(
      text("poll").match(/function test:zzzprivate\/cart\/face_one/g),
    ).toHaveLength(2);
    expect(text("zzzplugin/rig/relay_hit/2_generic")).toContain("damage @s 2");
    expect(text("sweep")).toContain(
      "tag @e[tag=cart_rig_0,type=minecraft:block_display] add cart.orphan",
    );
    expect([...files.values()].join("\n")).toMatch(
      /execute on passengers run function (test:\S+)\nkill @s/,
    );
  });

  it("shares helpers between rigs", () => {
    const dp = new Datapack("test", v26_3);
    for (const name of ["cart", "boat"]) {
      const cartRig = rig(dp.group(name), {
        name,
        model: Display(Block.STONE).hitbox(1, 1),
      });
      dp.public(`${name}/poll`).build((asCaller) => cartRig.relayHits(asCaller, { damage: 2 }));
      dp.public(`${name}/sweep`).build((asCaller) => cartRig.sweep(asCaller));
    }
    const names = [...buildDatapack(dp).keys()].filter((path) =>
      path.includes("/rig/"),
    );
    expect(names.filter((path) => path.includes("relay_hit"))).toHaveLength(1);
  });

  it("keeps a relay per damage type", () => {
    const dp = new Datapack("test", v26_3);
    const cartRig = rig(dp.group("cart"), {
      name: "cart",
      model: Display(Block.STONE).hitbox(1, 1),
    });
    dp.public("poll").build((asCaller) => {
      cartRig.relayHits(asCaller, { damage: 2, type: DamageType.PLAYER_ATTACK });
      cartRig.relayHits(asCaller, { damage: 2, type: DamageType.MAGIC });
    });
    const files = buildDatapack(dp);
    expect(
      String(
        files.get(
          "data/test/function/zzzplugin/rig/relay_hit/2_minecraft_magic.mcfunction",
        ),
      ),
    ).toContain("minecraft:magic");
    expect(
      [...files.keys()].filter((path) => path.includes("relay_hit")),
    ).toHaveLength(2);
  });
});
