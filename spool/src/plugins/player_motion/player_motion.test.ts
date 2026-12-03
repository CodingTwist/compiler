import { describe, it, expect } from "vitest";
import {
  Datapack,
  Objective,
  ScoreTarget,
  Selector,
  Unit,
  v26_2,
} from "@helix-mc/helix";
import { installKit } from "../../kit";
import { playerMotion } from ".";

installKit([playerMotion]);

type EnchEffect = {
  effect: { type: string; direction?: number[]; magnitude?: number };
  requirements?: { value?: { target?: { name?: string }; score?: string } };
};

function build() {
  // Inlining off: these tests check the plugin's own functions by name.
  const dp = new Datapack("test", v26_2, undefined, {
    optimize: { inline: false },
  });
  // The plugin's functions are built by the first launch.
  dp.public("demo/first").build((asPlayer) => {
    dp.playerMotion().launchLocal(asPlayer.self, {});
  });
  dp.report(); // populate dp.files
  return { dp };
}

describe("dp.playerMotion (kit)", () => {
  it("emits the apply_impulse enchantment with a leading reset + 96 impulse effects", () => {
    const { dp } = build();
    const ench = dp.registryFileDefs.get(
      "enchantment/internal/apply_impulse",
    ) as {
      effects: { "minecraft:location_changed": EnchEffect[] };
    };
    const effects = ench.effects["minecraft:location_changed"];
    expect(effects).toHaveLength(97); // 1 run_function reset + 3 axes * 32 bits

    // First effect is the reset run_function into this pack's namespace.
    expect(effects[0].effect).toEqual({
      type: "minecraft:run_function",
      function: "test:zzzplugin/player_motion/launch/reset",
    });

    const impulses = effects.slice(1);
    expect(impulses).toHaveLength(96);
    expect(
      impulses.every(
        (entry) => entry.effect.type === "minecraft:apply_impulse",
      ),
    ).toBe(true);

    // Bit 31 is the sign bit: magnitude -2^31/10000; bit 0 is +0.0001.
    const bit31x = impulses.find(
      (entry) => entry.requirements?.value?.target?.name === "#x.31",
    )!;
    expect(bit31x.effect.magnitude).toBe(-214748.3648);
    expect(bit31x.effect.direction).toEqual([1, 0, 0]);
    const bit0z = impulses.find(
      (entry) => entry.requirements?.value?.target?.name === "#z.0",
    )!;
    expect(bit0z.effect.magnitude).toBe(0.0001);
    expect(bit0z.effect.direction).toEqual([0, 0, 1]);

    // Every effect reads the shared store objective.
    expect(
      impulses.every(
        (entry) =>
          entry.requirements?.value?.score === "player_motion.internal.store",
      ),
    ).toBe(true);
  });

  it("decomposes each axis into 32 bit lines in zzzplugin/player_motion/store/x", () => {
    const { dp } = build();
    const storeX = dp.files.get("zzzplugin/player_motion/store/x")!;
    const lines = storeX.split("\n");
    // One multi-store clear line, the zero short-circuit, the sign bit, bits 30..1, and bit 0.
    expect(storeX).toContain(
      "store result score #x.0 player_motion.internal.store",
    );
    expect(storeX).toContain(
      "store result score #x.30 player_motion.internal.store run scoreboard players set #x.31 player_motion.internal.store 0",
    );
    expect(storeX).toContain(
      "execute store success score #x.31 player_motion.internal.store if score #x player_motion.internal.dummy matches ..-1 run scoreboard players add #x player_motion.internal.dummy 2147483647",
    );
    expect(storeX).toContain(
      "execute store success score #x.30 player_motion.internal.store if score #x player_motion.internal.dummy matches 1073741824.. run scoreboard players remove #x player_motion.internal.dummy 1073741824",
    );
    expect(storeX).toContain(
      "execute if score #x player_motion.internal.dummy matches 1.. run scoreboard players set #x.0 player_motion.internal.store 1",
    );
    // 1 clear + 1 zero-check + 1 sign + 30 middle bits + 1 low bit = 34 commands.
    expect(lines).toHaveLength(34);
  });

  it("registers both predicates and the load-tagged init", () => {
    const { dp } = build();
    expect(dp.predicateDefs.has("internal/large_global")).toBe(true);
    expect(dp.predicateDefs.has("internal/falling_creative_player")).toBe(true);
    expect(dp.tags.get("load")?.has("zzzplugin/player_motion/init")).toBe(true);
    expect(dp.files.get("zzzplugin/player_motion/init")).toContain(
      "summon minecraft:marker 0.0 0.0 0.0",
    );
  });

  it("launch_global_xyz takes the macro-free path and fails cleanly on large vectors", () => {
    const { dp } = build();
    const launch = dp.files.get("zzzplugin/player_motion/launch_global_xyz")!;
    expect(launch).toContain(
      "execute if predicate test:internal/large_global run return fail",
    );
    expect(launch).toContain(
      "function test:zzzplugin/player_motion/math/global/convert_to_local",
    );
    expect(
      launch
        .trimEnd()
        .endsWith(
          "return run function test:zzzplugin/player_motion/launch/main",
        ),
    ).toBe(true);
  });

  it("launchLocal converts block/tick velocity to fixed-point and calls the local fn", () => {
    const { dp } = build();
    dp.public("demo/leap").build((asPlayer) => {
      dp.playerMotion().launchLocal(asPlayer.self, { up: 0.8, forward: 1.2 }); // sideways defaults to 0
    });
    dp.report(); // re-populate dp.files now the demo function exists
    const lines = dp.files.get("demo/leap")!.trimEnd().split("\n");
    expect(lines).toEqual([
      "scoreboard players set $x player_motion.api.launch 0",
      "scoreboard players set $y player_motion.api.launch 8000",
      "scoreboard players set $z player_motion.api.launch 12000",
      "execute at @s run function test:zzzplugin/player_motion/launch_local_xyz",
    ]);
  });

  it("launchGlobal maps x/y/z world axes and calls the global fn", () => {
    const { dp } = build();
    dp.public("demo/shove").build((asPlayer) => {
      dp.playerMotion().launchGlobal(asPlayer.self, { x: -1.5, z: 2 });
    });
    dp.report(); // re-populate dp.files now the demo function exists
    const leap = dp.files.get("demo/shove")!;
    expect(leap).toContain(
      "scoreboard players set $x player_motion.api.launch -15000",
    );
    expect(leap).toContain(
      "scoreboard players set $y player_motion.api.launch 0",
    );
    expect(leap).toContain(
      "scoreboard players set $z player_motion.api.launch 20000",
    );
    expect(
      leap
        .trimEnd()
        .endsWith(
          "execute at @s run function test:zzzplugin/player_motion/launch_global_xyz",
        ),
    ).toBe(true);
  });

  it("launch/main gates the gamemode-swap trigger behind a read-and-clear #sustain flag", () => {
    const { dp } = build();
    const main = dp.files.get("zzzplugin/player_motion/launch/main")!;
    // Sustained callers skip the swap: clear the flag and return in one inlined command.
    expect(main).toContain(
      "execute if score #sustain player_motion.internal.dummy matches 1 run return run scoreboard players set #sustain player_motion.internal.dummy 0",
    );
    // The gamemode-swap trigger still follows for normal (non-sustained) launches.
    expect(main).toContain("gamemode spectator");
  });

  it("applyGlobal sets the sustain flag first", () => {
    const { dp } = build();
    dp.public("demo/sustain").build((asPlayer) => {
      dp.playerMotion().applyGlobal(asPlayer.self, {});
    });
    dp.report();
    const lines = dp.files.get("demo/sustain")!.trimEnd().split("\n");
    expect(lines[0]).toBe(
      "scoreboard players set #sustain player_motion.internal.dummy 1",
    );
    expect(lines.at(-1)).toBe(
      "execute at @s run function test:zzzplugin/player_motion/launch_global_xyz",
    );
  });

  it("applyLocal sets the sustain flag, then the inputs, then calls the local fn", () => {
    const { dp } = build();
    dp.public("demo/thrust").build((asPlayer) => {
      dp.playerMotion().applyLocal(asPlayer.self, { forward: 1.0 });
    });
    dp.report();
    const lines = dp.files.get("demo/thrust")!.trimEnd().split("\n");
    expect(lines).toEqual([
      "scoreboard players set #sustain player_motion.internal.dummy 1",
      "scoreboard players set $x player_motion.api.launch 0",
      "scoreboard players set $y player_motion.api.launch 0",
      "scoreboard players set $z player_motion.api.launch 10000",
      "execute at @s run function test:zzzplugin/player_motion/launch_local_xyz",
    ]);
  });

  it("launches another selector's players as and at each of them", () => {
    const { dp } = build();
    dp.public("demo/all").build(() => {
      dp.playerMotion().launchGlobal(Selector.allPlayers(), { y: 1 });
    });
    dp.report();
    expect(dp.files.get("demo/all")).toMatch(
      /^execute as @a at @s run function /,
    );
  });

  it("emits nothing while nothing launches", () => {
    const dp = new Datapack("test", v26_2);
    dp.public("demo/idle").build(() => {});
    dp.report();
    expect(
      [...dp.files.keys()].filter((name) => name.includes("player_motion")),
    ).toEqual([]);
    expect(dp.registryFileDefs.size).toBe(0);
  });

  it("builds its functions once however many launches there are", () => {
    const { dp } = build();
    dp.public("demo/again").build((asPlayer) => {
      dp.playerMotion().launchGlobal(asPlayer.self, { y: 1 });
    });
    dp.report();
    const launches = [...dp.files.keys()].filter((name) =>
      name.endsWith("launch_global_xyz"),
    );
    expect(launches).toEqual(["zzzplugin/player_motion/launch_global_xyz"]);
  });

  it("reads a score velocity at its own scale", () => {
    const { dp } = build();
    const speed = new Objective("speed")
      .score(ScoreTarget("#v"))
      .scaled(Unit.HUNDREDTHS);
    dp.public("demo/score").build((asPlayer) => {
      dp.playerMotion().launchGlobal(asPlayer.self, { y: speed });
    });
    dp.report();
    expect(dp.files.get("demo/score")).toContain("speed");
  });
});
