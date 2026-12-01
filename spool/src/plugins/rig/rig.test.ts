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
    const r = rig(dp.group("cart"), {
      name: "cart",
      model: Display(Block.STONE).hitbox(1, 1),
    });
    const cart = () => Selector.allEntities().tag("cart").limit(1);
    dp.public("spawn").build((ctx) => r.summonOn(ctx, cart));
    dp.public("poll").build((ctx) => {
      r.face(ctx);
      r.face(ctx);
      r.relayHits(ctx, { damage: 2 });
    });
    dp.public("sweep").build((ctx) => {
      r.markOrphans(ctx);
      r.sweep(ctx);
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
    expect(text("zzzplugin/rig/kill")).toContain("on passengers run kill @s");
  });

  it("shares helpers between rigs", () => {
    const dp = new Datapack("test", v26_3);
    for (const name of ["cart", "boat"]) {
      const r = rig(dp.group(name), {
        name,
        model: Display(Block.STONE).hitbox(1, 1),
      });
      dp.public(`${name}/poll`).build((ctx) => r.relayHits(ctx, { damage: 2 }));
      dp.public(`${name}/sweep`).build((ctx) => r.sweep(ctx));
    }
    const names = [...buildDatapack(dp).keys()].filter((k) =>
      k.includes("/rig/"),
    );
    expect(names.filter((k) => k.includes("relay_hit"))).toHaveLength(1);
    expect(names.filter((k) => k.endsWith("/kill.mcfunction"))).toHaveLength(1);
  });

  it("keeps a relay per damage type", () => {
    const dp = new Datapack("test", v26_3);
    const r = rig(dp.group("cart"), {
      name: "cart",
      model: Display(Block.STONE).hitbox(1, 1),
    });
    dp.public("poll").build((ctx) => {
      r.relayHits(ctx, { damage: 2, type: DamageType.PLAYER_ATTACK });
      r.relayHits(ctx, { damage: 2, type: DamageType.MAGIC });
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
      [...files.keys()].filter((k) => k.includes("relay_hit")),
    ).toHaveLength(2);
  });
});
