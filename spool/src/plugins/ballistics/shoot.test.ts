import { describe, expect, it } from "vitest";
import { Arrow, Datapack, v26_3 } from "@helix-mc/helix";
import { shoot } from "./shoot";

describe("shoot", () => {
  it("summons at the eyes, aims by the look angles read off the shot, sets the owner, then runs onShot before untagging", () => {
    const dp = new Datapack("t", v26_3);
    dp.public("fire").build((asCaller) => {
      shoot(asCaller, {
        shell: (shell) => Arrow({ ...shell, crit: true }),
        speed: 3,
        onShot: (_asProjectile, asShooter) => asShooter.say("shot"),
      });
    });
    dp.report();
    const out = [...dp.files.values()].join("\n");
    expect(out).toContain(
      "execute anchored eyes positioned ^ ^ ^ run summon minecraft:arrow ~ ~-0.1 ~",
    );
    expect(out).toContain("ballistics.new_shot");
    // The look comes off the projectile: a player NBT read saves the whole player.
    expect(out).toMatch(
      /execute rotated as @s run rotate @e\[tag=ballistics\.new_shot[^\]]*\] ~ ~/,
    );
    expect(out).not.toContain("data get entity @s Rotation");
    expect(out).toMatch(
      /store result entity @e\[tag=ballistics\.new_shot[^\]]*\] Rotation\[0\] float -0\.001/,
    );
    expect(out).toMatch(
      /data modify entity @e\[tag=ballistics\.new_shot[^\]]*\] Owner set from entity @s UUID/,
    );
    const fire = dp.files.get("fire")!;
    expect(fire.indexOf("say shot")).toBeLessThan(
      fire.indexOf("remove ballistics.new_shot"),
    );
  });
});
