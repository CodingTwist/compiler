import "reflect-metadata";
import { describe, it, expect } from "vitest";
import {
  Block,
  buildDatapack,
  Id,
  Pos,
  Selector,
  Datapack,
  v1_20_4,
  Trigger,
} from "@helix-mc/helix";
import { Module, defineModule } from "../src/core/module.decorator";
import { DatapackFactory, consolidateTick } from "../src/core/factory";
import { isDev, setBuildEnv } from "../src/core/env";
import { moduleFn } from "../src/core/module-fn";

/** Render a function node's body to joined command text. */
function bodyOf(dp: Datapack, name: string): string {
  const all = buildDatapack(dp);
  return [...all].find(([path]) => path.endsWith(`/${name}.mcfunction`))?.[1] ?? "";
}

/** Compile a root module in-memory and join all generated files for matching. */
function compileRoot(
  root: new () => object,
  env: "dev" | "prod" = "dev",
): { files: Map<string, string>; all: string; tick: string; root: string } {
  const dp = DatapackFactory.create(root as never, { name: "test", env });
  const files = buildDatapack(dp);
  // root tick + each module's own `<name>/tick`
  const tick = [...files]
    .filter(([path]) => path.endsWith("/tick.mcfunction"))
    .map(([, text]) => text)
    .join("\n");
  const rootTick =
    [...files].find(([path]) =>
      /^data\/[^/]+\/[^/]+\/tick\.mcfunction$/.test(path),
    )?.[1] ?? "";
  return { files, all: [...files.values()].join("\n"), tick, root: rootTick };
}

describe("area gating", () => {
  it("gates an area module's tick behind its active flag", () => {
    @Module({ name: "zone", area: true })
    class Zone {
      onTick() {
        Selector.allPlayers().sendMessage("tick");
      }
    }
    @Module({ imports: [Zone], name: "root" })
    class Root {}

    const { files, tick } = compileRoot(Root);

    expect(tick).toContain("if score #zone active matches 1");
    expect(
      [...files.keys()].some((path) => path.endsWith("zone/activate.mcfunction")),
    ).toBe(true);
    expect(
      [...files.keys()].some((path) => path.endsWith("zone/deactivate.mcfunction")),
    ).toBe(true);
  });

  it("does not gate a plain (non-area) module", () => {
    @Module({ name: "plain" })
    class Plain {
      onLoad() {
        Selector.allPlayers().sendMessage("hello");
      }
    }
    @Module({ imports: [Plain], name: "root" })
    class Root {}

    const { all, files } = compileRoot(Root);

    expect(all).not.toContain("#plain active");
    expect([...files.keys()].some((path) => path.includes("plain/activate"))).toBe(
      false,
    );
  });

  it("nests a child's tick inside its parent area's guard (one check skips the subtree)", () => {
    @Module({ name: "sensor" })
    class Sensor {
      onTick() {
        Selector.allPlayers().sendMessage("near-check");
      }
    }
    @Module({ name: "level", area: true, imports: [Sensor] })
    class Level {}
    @Module({ name: "root", imports: [Level] })
    class Root {}

    const { tick } = compileRoot(Root);

    expect(tick).toContain("if score #level active matches 1");
    expect(tick.startsWith("execute if score #level active")).toBe(true);
  });
});

describe("tick consolidation", () => {
  it("leaves minecraft:tick with only the framework-owned tick entry", () => {
    @Module({ name: "mover" })
    class Mover {
      onTick() {
        Selector.allPlayers().sendMessage("move");
      }
    }
    @Module({ name: "root", imports: [Mover] })
    class Root {}

    const dp = DatapackFactory.create(Root as never, { name: "test" });
    expect([...(dp.tags.get("tick") ?? [])]).toEqual(["tick"]);
  });

  it("reparents self-tagged tick functions through the root tick body, idempotently", () => {
    const dp = new Datapack("test", v1_20_4);
    dp.public("foo", "tick").build((asCaller) => asCaller.say("foo"));
    dp.public("bar", "tick").build((asCaller) => asCaller.say("bar"));

    consolidateTick(dp);
    expect([...(dp.tags.get("tick") ?? [])]).toEqual(["tick"]);

    // Re-running after a late addition sweeps only the newcomer; foo/bar, already
    // reparented, are gone from the tag so they aren't dispatched twice.
    dp.public("baz", "tick").build((asCaller) => asCaller.say("baz"));
    consolidateTick(dp);
    expect([...(dp.tags.get("tick") ?? [])]).toEqual(["tick"]);

    // Build once (codegen mutates the IR): the root tick dispatches all three, once each.
    const tick = bodyOf(dp, "tick");
    expect(tick).toContain("function test:foo");
    expect(tick).toContain("function test:bar");
    expect(tick).toContain("function test:baz");
    expect(tick.match(/function test:foo/g)?.length).toBe(1);
  });
});

describe("module-owned ticks", () => {
  /** A stand-in plugin with a tick, homed like a spool plugin. */
  const usePlugin = (dp: Datapack) => {
    const home = dp.root.plugin("fake");
    if (!dp.functionRef(home.functionName("tick")))
      home.createFunction("tick", "tick").build((asCaller) => asCaller.say("plugin"));
  };

  it("gates a tick function a module adds in its own group", () => {
    @Module({ name: "phys" })
    class Phys {
      register(dp: Datapack) {
        dp.createFunction("raw", "tick").build((asCaller) => asCaller.say("raw"));
      }
    }
    @Module({ name: "zone", area: true, imports: [Phys] })
    class Zone {}
    @Module({ name: "root", imports: [Zone] })
    class Root {}

    const { tick } = compileRoot(Root);
    expect(tick).toContain(
      "execute if score #zone active matches 1 unless score #phys off matches 1 run say raw",
    );
  });

  it("claims a tick its module names outside its own group", () => {
    @Module({ name: "door_lobby" })
    class Door {
      register(dp: Datapack) {
        dp.root
          .group("door/lobby")
          .createFunction("watch", "tick")
          .build((asCaller) => asCaller.say("watch"));
      }
    }
    @Module({ name: "zone", area: true, imports: [Door] })
    class Zone {}
    @Module({ name: "root", imports: [Zone] })
    class Root {}

    const { tick } = compileRoot(Root);
    expect(tick).toContain(
      "execute if score #zone active matches 1 unless score #door_lobby off matches 1 run say watch",
    );
  });

  it("adopts a module's own function named tick as its module tick", () => {
    @Module({ name: "phys" })
    class Phys {
      register(dp: Datapack) {
        dp.createFunction("tick", "tick").build((asCaller) => asCaller.say("own"));
      }
      onTick(asCaller: any) {
        asCaller.say("hook");
      }
    }
    @Module({ name: "root", imports: [Phys] })
    class Root {}

    const { files, root } = compileRoot(Root);
    const tick = files.get(
      "data/test/functions/zzzprivate/phys/tick.mcfunction",
    )!;
    expect(tick.indexOf("say own")).toBeLessThan(tick.indexOf("say hook"));
    expect(tick).not.toContain("function test:zzzprivate/phys/tick");
    expect(root).toContain(
      "unless score #phys off matches 1 run function test:zzzprivate/phys/tick",
    );
  });

  it("runs a plugin's tick from the root tick while its only user is on", () => {
    @Module({ name: "user" })
    class User {
      register(dp: Datapack) {
        usePlugin(dp);
      }
    }
    @Module({ name: "zone", area: true, imports: [User] })
    class Zone {}
    @Module({ name: "root", imports: [Zone] })
    class Root {}

    const { tick } = compileRoot(Root);
    expect(tick).toContain(
      "execute if score #zone active matches 1 unless score #user off matches 1 run",
    );
    expect(tick).not.toMatch(
      /^(function test:zzzplugin\/fake\/tick|say plugin)$/m,
    );
  });

  it("runs a shared plugin's tick once while any user is on", () => {
    @Module({ name: "a" })
    class ModuleA {
      register(dp: Datapack) {
        usePlugin(dp);
      }
    }
    @Module({ name: "b" })
    class ModuleB {
      register(dp: Datapack) {
        usePlugin(dp);
      }
    }
    @Module({ name: "za", area: true, imports: [ModuleA] })
    class Za {}
    @Module({ name: "zb", area: true, imports: [ModuleB] })
    class Zb {}
    @Module({ name: "root", imports: [Za, Zb] })
    class Root {}

    const { root, all } = compileRoot(Root);
    expect(root.split("\n").find((line) => line && !line.startsWith("#"))).toBe(
      "scoreboard players set #fake twine.ran 0",
    );
    const once =
      "unless score #fake twine.ran matches 1 run function test:zzzprivate/twine/plugin/fake";
    // The first line can't find the latch set, so it skips the check.
    expect(root).toContain(
      "if score #za active matches 1 unless score #a off matches 1 run function test:zzzprivate/twine/plugin/fake",
    );
    expect(root).toContain(
      `if score #zb active matches 1 unless score #b off matches 1 ${once}`,
    );
    expect(all).toContain("scoreboard players set #fake twine.ran 1");
  });

  it("runs a plugin's tick under each parent of a shared user", () => {
    @Module({ name: "user" })
    class User {
      register(dp: Datapack) {
        usePlugin(dp);
      }
    }
    @Module({ name: "za", area: true, imports: [User] })
    class Za {}
    @Module({ name: "zb", area: true, imports: [User] })
    class Zb {}
    @Module({ name: "root", imports: [Za, Zb] })
    class Root {}

    const { root } = compileRoot(Root);
    expect(root).toContain(
      "if score #za active matches 1 unless score #user off matches 1",
    );
    expect(root).toContain(
      "if score #zb active matches 1 unless score #user off matches 1",
    );
  });

  it("leaves helix's clock in the root tick", () => {
    @Module({ name: "slow", area: true, tickEvery: 20 })
    class Slow {
      onTick(asCaller: any) {
        asCaller.say("slow");
      }
      register(dp: Datapack) {
        dp.timing.phaseGate(dp, 20, 0);
      }
    }
    @Module({ name: "root", imports: [Slow] })
    class Root {}

    const { root } = compileRoot(Root);
    expect(root).toMatch(/function test:\S*clock/);
  });
});

describe("in-game switches", () => {
  it("gives every ticking module disable/enable and checks it before its tick", () => {
    @Module({ name: "mover" })
    class Mover {
      onTick(asCaller: any) {
        asCaller.say("move");
      }
    }
    @Module({ name: "quiet" })
    class Quiet {}
    @Module({ name: "root", imports: [Mover, Quiet] })
    class Root {}

    const { files, root } = compileRoot(Root);
    expect(files.get("data/test/functions/mover/disable.mcfunction")).toContain(
      "scoreboard players set #mover off 1",
    );
    expect(files.get("data/test/functions/mover/enable.mcfunction")).toContain(
      "scoreboard players set #mover off 0",
    );
    expect(root).toContain("unless score #mover off matches 1");
    // Nothing to switch off, and the plain root is the pack itself.
    expect(files.has("data/test/functions/quiet/disable.mcfunction")).toBe(
      false,
    );
    expect(files.has("data/test/functions/root/disable.mcfunction")).toBe(
      false,
    );
  });

  it("gives a module that only forwards to one child that child's switch", () => {
    @Module({ name: "blade" })
    class Blade {
      onTick(asCaller: any) {
        asCaller.say("spin");
      }
    }
    @Module({ name: "blade_demo", imports: [Blade] })
    class BladeDemo {}
    @Module({ name: "root", imports: [BladeDemo] })
    class Root {}

    const { files, root } = compileRoot(Root);
    expect(
      files.get("data/test/functions/blade_demo/disable.mcfunction"),
    ).toContain("function test:blade_demo/blade/disable");
    expect(
      files.get("data/test/functions/blade_demo/enable.mcfunction"),
    ).toContain("function test:blade_demo/blade/enable");
    expect(root).toContain("unless score #blade off matches 1");
    expect(root).not.toContain("#blade_demo off");
  });

  it("runs onDisable / onEnable once per switch, even on a module that doesn't tick", () => {
    @Module({ name: "held" })
    class Held {
      onDisable(asCaller: any) {
        asCaller.say("frozen");
      }
      onEnable(asCaller: any) {
        asCaller.say("thawed");
      }
    }
    @Module({ name: "root", imports: [Held] })
    class Root {}

    const { files } = compileRoot(Root);
    const disable = files.get("data/test/functions/held/disable.mcfunction")!;
    const enable = files.get("data/test/functions/held/enable.mcfunction")!;
    expect(disable).toContain("if score #held off matches 1 run return 0");
    expect(disable).toContain("say frozen");
    expect(enable).toContain("unless score #held off matches 1 run return 0");
    expect(enable).toContain("say thawed");
  });

  it("runs the hooks of every module below a disabled parent, unless a module above is already off", () => {
    @Module({ name: "held" })
    class Held {
      onDisable(asCaller: any) {
        asCaller.say("frozen");
      }
      onEnable(asCaller: any) {
        asCaller.say("thawed");
      }
    }
    @Module({ name: "spin" })
    class Spin {
      onTick(asCaller: any) {
        asCaller.say("spin");
      }
    }
    @Module({ name: "group", imports: [Held, Spin] })
    class Group {}
    @Module({ name: "root", imports: [Group] })
    class Root {}

    const { files } = compileRoot(Root);
    const fn = (path: string) =>
      files.get(`data/test/functions/${path}.mcfunction`)!;
    // One-command hook functions are inlined into the switch.
    expect(fn("group/disable")).toContain(
      "unless score #held off matches 1 run say frozen",
    );
    expect(fn("group/enable")).toContain(
      "unless score #held off matches 1 run say thawed",
    );
    expect(fn("group/held/disable")).toContain(
      "unless score #group off matches 1 run say frozen",
    );
    expect(fn("group/held/enable")).toContain(
      "unless score #group off matches 1 run say thawed",
    );
  });

  it("gates a module's advancement rewards, revoking them while off so they re-arm", () => {
    @Module({ name: "box" })
    class Box {
      register(dp: Datapack) {
        dp.event(
          "punch",
          Trigger.playerHurtEntityMatching({ type: "minecraft:interaction" }),
          (asCaller) => asCaller.say("hit"),
        );
      }
    }
    @Module({ name: "root", imports: [Box] })
    class Root {}

    const { files } = compileRoot(Root);
    expect(files.has("data/test/functions/box/disable.mcfunction")).toBe(true);
    const adv = JSON.parse(
      files.get("data/test/advancements/zzzprivate/box/punch.json")!,
    );
    const gate = files.get(
      `data/test/functions/${adv.rewards.function.split(":")[1]}.mcfunction`,
    )!;
    expect(gate).toContain(
      "if score #box off matches 1 run advancement revoke @s only test:zzzprivate/box/punch",
    );
    expect(gate).toContain(
      "unless score #box off matches 1 run function test:zzzprivate/box/punch",
    );
  });

  it("blocks a reward while its triggered area is dormant", () => {
    @Module({ name: "box" })
    class Box {
      register(dp: Datapack) {
        dp.event(
          "punch",
          Trigger.playerHurtEntityMatching({ type: "minecraft:interaction" }),
          (asCaller) => asCaller.say("hit"),
        );
      }
    }
    @Module({
      name: "yard",
      area: true,
      trigger: {
        kind: "score",
        objective: "phase",
        target: "#game",
        equals: 2,
      },
      imports: [Box],
    })
    class Yard {}
    @Module({ name: "root", imports: [Yard] })
    class Root {}

    const { files } = compileRoot(Root);
    const gate = files.get(
      "data/test/functions/zzzprivate/twine/reward/yard/box/punch.mcfunction",
    )!;
    expect(gate).toContain(
      "unless score #yard active matches 1 run advancement revoke @s only test:zzzprivate/yard/box/punch",
    );
    expect(gate).toContain(
      "unless score #box off matches 1 if score #yard active matches 1 run function test:zzzprivate/yard/box/punch",
    );
  });

  it("deactivates a disabled area and refuses to activate it", () => {
    @Module({
      name: "zone",
      area: true,
      trigger: {
        kind: "score",
        objective: "phase",
        target: "#game",
        equals: 2,
      },
    })
    class Zone {
      onTick(asCaller: any) {
        asCaller.say("in");
      }
    }
    @Module({ name: "root", imports: [Zone] })
    class Root {}

    const { files } = compileRoot(Root);
    expect(files.get("data/test/functions/zone/disable.mcfunction")).toContain(
      "if score #zone active matches 1 run scoreboard players set #zone active 0",
    );
    const activate = files.get(
      "data/test/functions/zzzprivate/zone/activate.mcfunction",
    )!;
    expect(
      activate.indexOf("if score #zone off matches 1 run return 0"),
    ).toBeLessThan(activate.indexOf("scoreboard players set #zone active 1"));
  });

  it("gives an imports-only module its own switched tick over its children", () => {
    @Module({ name: "leaf" })
    class Leaf {
      onTick(asCaller: any) {
        asCaller.say("a");
      }
    }
    @Module({ name: "leaf2" })
    class Leaf2 {
      onTick(asCaller: any) {
        asCaller.say("b");
      }
    }
    @Module({ name: "group", imports: [Leaf, Leaf2] })
    class Group {}
    @Module({ name: "root", imports: [Group] })
    class Root {}

    const { files, root } = compileRoot(Root);
    expect(root).toContain(
      "unless score #group off matches 1 run function test:zzzprivate/group/tick",
    );
    const group = files.get(
      "data/test/functions/zzzprivate/group/tick.mcfunction",
    )!;
    expect(group).toContain("unless score #leaf off matches 1 run say a");
    expect(group).toContain("unless score #leaf2 off matches 1 run say b");
  });
});

describe("triggers", () => {
  it("emits a region detector that runs only while the area is inactive", () => {
    @Module({
      name: "vaultlike",
      area: true,
      trigger: { kind: "region", center: [1, 2, 3], radius: 12 },
    })
    class VaultLike {}
    @Module({ name: "root", imports: [VaultLike] })
    class Root {}

    const { tick, files } = compileRoot(Root);

    // Entry is a location advancement, not a per-tick poll: the tick only disarms.
    expect(tick).not.toContain("if score #vaultlike active matches 0");
    const adv = [...files].find(([path]) =>
      path.endsWith("zzzprivate/vaultlike/enter_0.json"),
    )![1];
    expect(JSON.parse(adv).criteria.trigger.trigger).toBe("minecraft:location");
    expect(adv).toContain('"min": -11');
    const reward = [...files].find(([path]) =>
      path.endsWith("zzzprivate/vaultlike/enter_0.mcfunction"),
    )![1];
    expect(reward).toContain(
      "if score #vaultlike active matches 0 positioned 1 2 3 if entity @s[distance=..12] run function test:zzzprivate/vaultlike/activate",
    );
    expect(reward).toContain(
      "advancement revoke @s only test:zzzprivate/vaultlike/enter_0",
    );
  });

  it("emits a score detector that runs only while the area is inactive", () => {
    @Module({
      name: "scored",
      area: true,
      trigger: {
        kind: "score",
        objective: "phase",
        target: "#game",
        equals: 2,
      },
    })
    class Scored {}
    @Module({ name: "root", imports: [Scored] })
    class Root {}

    const { tick } = compileRoot(Root);

    expect(tick).toContain("if score #scored active matches 0");
    expect(tick).toContain("if score #game phase matches 2");
    expect(tick).toContain("run function test:zzzprivate/scored/activate");
  });

  it("activates a score area across a band of values, not just one", () => {
    @Module({
      name: "stage",
      area: true,
      trigger: {
        kind: "score",
        objective: "Tunnel",
        target: "CurrentLevel",
        matches: { min: 110, max: 161 },
      },
    })
    class Stage {}
    @Module({ name: "root", imports: [Stage] })
    class Root {}

    const { tick } = compileRoot(Root);

    expect(tick).toContain("if score CurrentLevel Tunnel matches 110..161");
    expect(tick).toContain("run function test:zzzprivate/stage/activate");
  });

  it("latches a score area by default (no deactivate side)", () => {
    @Module({
      name: "latched",
      area: true,
      trigger: {
        kind: "score",
        objective: "phase",
        target: "#game",
        equals: 2,
      },
    })
    class Latched {}
    @Module({ name: "root", imports: [Latched] })
    class Root {}

    const { tick } = compileRoot(Root);

    expect(tick).not.toContain("set #latched active 0");
  });

  it("latch: false tracks a score area both ways", () => {
    @Module({
      name: "tracked",
      area: true,
      trigger: {
        kind: "score",
        objective: "Tunnel",
        target: "CurrentLevel",
        matches: { min: 210, max: 261 },
        latch: false,
      },
    })
    class Tracked {}
    @Module({ name: "root", imports: [Tracked] })
    class Root {}

    const { tick } = compileRoot(Root);

    expect(tick).toContain("unless score CurrentLevel Tunnel matches 210..261");
    expect(tick).toContain("scoreboard players set #tracked active 0");
  });

  it("a players area tracks set membership both ways by default", () => {
    @Module({
      name: "occupied",
      area: true,
      trigger: {
        kind: "players",
        selector: Selector.allPlayers().tag("Inside"),
      },
    })
    class Occupied {}
    @Module({ name: "root", imports: [Occupied] })
    class Root {}

    const { tick } = compileRoot(Root);

    // Armed only while inactive, disarmed once the set empties.
    expect(tick).toContain("if score #occupied active matches 0");
    expect(tick).toContain(
      "if entity @a[tag=Inside,limit=1] run function test:zzzprivate/occupied/activate",
    );
    expect(tick).toContain(
      "unless entity @a[tag=Inside,limit=1] run scoreboard players set #occupied active 0",
    );
  });

  it("latch: true holds a players area on once armed", () => {
    @Module({
      name: "sticky",
      area: true,
      trigger: {
        kind: "players",
        selector: Selector.allPlayers().tag("Inside"),
        latch: true,
      },
    })
    class Sticky {}
    @Module({ name: "root", imports: [Sticky] })
    class Root {}

    const { tick } = compileRoot(Root);

    expect(tick).toContain("run function test:zzzprivate/sticky/activate");
    expect(tick).not.toContain("set #sticky active 0");
  });

  it("rejects a score trigger with neither equals nor matches", () => {
    @Module({
      name: "bad",
      area: true,
      trigger: { kind: "score", objective: "o", target: "#t" },
    })
    class Bad {}
    @Module({ name: "root", imports: [Bad] })
    class Root {}

    expect(() => compileRoot(Root)).toThrow(/needs either/);
  });

  it("tracks a region area in and out (presence flips it back off when empty)", () => {
    @Module({
      name: "vaultlike",
      area: true,
      trigger: { kind: "region", center: [1, 2, 3], radius: 12 },
    })
    class VaultLike {}
    @Module({ name: "root", imports: [VaultLike] })
    class Root {}

    const { all } = compileRoot(Root);

    // While active, presence is recomputed and the area disarms once empty.
    expect(all).toContain("scoreboard players set #vaultlike.in active 0");
    expect(all).toContain("scoreboard players set #vaultlike.in active 1");
    expect(all).toContain("if score #vaultlike.in active matches 0");
    expect(all).toContain("scoreboard players set #vaultlike active 0");
  });

  it("emits a volume selector for a cuboid trigger", () => {
    @Module({
      name: "arena",
      area: true,
      trigger: { kind: "cuboid", from: [0, 64, 0], to: [4, 66, 4] },
    })
    class Arena {}
    @Module({ name: "root", imports: [Arena] })
    class Root {}

    const { all } = compileRoot(Root);

    // Lower corner + span, order-independent: from (0,64,0) span (4,2,4).
    expect(all).toContain("if entity @a[x=0,y=64,z=0,dx=4,dy=2,dz=4,limit=1]");
    expect(all).toContain("scoreboard players set #arena active 1");
    expect(all).toContain("scoreboard players set #arena active 0");
  });

  it("gates a nested area's trigger behind its parent's flag (no global check)", () => {
    @Module({
      name: "inner",
      area: true,
      trigger: { kind: "region", center: [9, 9, 9], radius: 3 },
    })
    class Inner {}
    @Module({
      name: "outer",
      area: true,
      trigger: { kind: "region", center: [0, 0, 0], radius: 50 },
      imports: [Inner],
    })
    class Outer {}
    @Module({ name: "root", imports: [Outer] })
    class Root {}

    const { root: tick, all } = compileRoot(Root);

    // Neither area polls for entry at top level; the tick just gates the outer subtree.
    expect(tick).not.toContain("distance=..3");
    expect(tick).not.toContain("if score #inner active");
    expect(tick).toContain(
      "if score #outer active matches 1 run function test:zzzprivate/outer/tick",
    );
    // The inner area's entry advancement re-checks the parent flag before activating.
    expect(all).toContain(
      "if score #outer active matches 1 if score #inner active matches 0 positioned 9 9 9 if entity @s[distance=..3] run function test:zzzprivate/outer/inner/activate",
    );
  });

  it("checks a shared item module only in the areas that import it (some, not all)", () => {
    // A "lamp"-style ability: useful in some areas, irrelevant in others. It is a
    // plain module imported into *two* areas and left out of a *third*.
    @Module({ name: "lamp" })
    class Lamp {
      onTick() {
        Selector.allPlayers().sendMessage("the lamp glows");
      }
    }
    @Module({ name: "cellar", area: true, imports: [Lamp] })
    class Cellar {}
    @Module({ name: "attic", area: true, imports: [Lamp] })
    class Attic {}
    @Module({ name: "garden", area: true })
    class Garden {} // no lamp here
    @Module({ name: "root", imports: [Cellar, Attic, Garden] })
    class Root {}

    const { all } = compileRoot(Root);

    // The lamp check appears (it's imported somewhere)...
    expect(all).toContain("the lamp glows");
    // ...but EVERY line that performs it is guarded by an importing area's active
    // flag - it is never unconditional, and never gated by the garden (which
    // doesn't import it). Walk every emitted line mentioning the lamp:
    const lampLines = all
      .split("\n")
      .filter((line) => line.includes("the lamp glows"));
    expect(lampLines.length).toBeGreaterThan(0);
    for (const line of lampLines) {
      // Each is reached only via cellar's or attic's flag (whether inlined into
      // the tick as `execute if score #cellar active ... run tellraw ...`, or sitting
      // inside the child function that flag dispatches to).
      const guarded =
        line.includes("#cellar active") || line.includes("#attic active");
      const inDispatchedChild = line.trim().startsWith("tellraw"); // body of an active-subtree fn
      expect(guarded || inDispatchedChild).toBe(true);
      expect(line).not.toContain("#garden active"); // garden never checks the lamp
    }
    // The garden area imports no lamp and has no tick work, so it costs nothing.
    expect(all).not.toContain("#garden active matches 1");
  });

  it("treats a zones trigger as a union - inside ANY zone counts", () => {
    @Module({
      name: "yard",
      area: true,
      trigger: {
        kind: "zones",
        zones: [
          { shape: "cuboid", from: [100, 64, 100], to: [110, 70, 110] },
          { shape: "sphere", center: [200, 64, 200], radius: 5 },
        ],
      },
    })
    class Yard {}
    @Module({ name: "root", imports: [Yard] })
    class Root {}

    const { all } = compileRoot(Root);

    // One guarded activate per zone (box + sphere), both calling the same fn.
    expect(all).toContain(
      "if entity @a[x=100,y=64,z=100,dx=10,dy=6,dz=10,limit=1]",
    );
    expect(all).toContain(
      "positioned 200 64 200 if entity @a[distance=..5,limit=1]",
    );
    expect(
      all.match(/run function test:zzzprivate\/yard\/activate/g)?.length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("runs onActivate/onDeactivate lifecycle inside the flag flip", () => {
    @Module({ name: "level", area: true })
    class Level {
      onActivate() {
        Selector.allPlayers().sendMessage("online");
      }
      onDeactivate() {
        Selector.allPlayers().sendMessage("offline");
      }
    }
    @Module({ name: "root", imports: [Level] })
    class Root {}

    const { files } = compileRoot(Root);
    const activate = [...files].find(([path]) =>
      path.endsWith("level/activate.mcfunction"),
    )![1];
    const deactivate = [...files].find(([path]) =>
      path.endsWith("level/deactivate.mcfunction"),
    )![1];

    expect(activate).toContain("scoreboard players set #level active 1");
    expect(activate).toContain("online");
    expect(deactivate).toContain("offline");
    expect(deactivate).toContain("scoreboard players set #level active 0");
  });
});

describe("env gating (dev/prod builds)", () => {
  @Module({ name: "debug", env: ["dev"] })
  class DebugModule {
    private obj: any;
    register(dp: any) {
      this.obj = dp.objective("debug_marker");
    }
    onLoad() {
      this.obj.score("#x").set(1);
    }
  }
  @Module({ name: "keep", area: true })
  class KeepModule {}

  @Module({ imports: [KeepModule, DebugModule], name: "root" })
  class Root {}

  it("includes a dev-only module in the dev build", () => {
    expect(compileRoot(Root, "dev").all).toContain("debug_marker");
  });

  it("prunes the dev-only module from the prod build", () => {
    const { all } = compileRoot(Root, "prod");
    expect(all).not.toContain("debug_marker");
    // The non-gated area module still compiles in prod.
    expect(all).toContain("#keep active");
  });

  it("takes the env from TWINE_ENV when the factory is given none", () => {
    const saved = process.env.TWINE_ENV;
    try {
      process.env.TWINE_ENV = "prod";
      const dp = DatapackFactory.create(Root as never, { name: "test" });
      expect([...buildDatapack(dp).values()].join("\n")).not.toContain(
        "debug_marker",
      );
      // ...and the same value is what a module body's `isDev()` sees.
      expect(isDev()).toBe(false);
    } finally {
      if (saved === undefined) delete process.env.TWINE_ENV;
      else process.env.TWINE_ENV = saved;
      setBuildEnv("dev");
    }
  });

  it("lets an explicit env override TWINE_ENV for isDev too", () => {
    const saved = process.env.TWINE_ENV;
    try {
      process.env.TWINE_ENV = "dev";
      DatapackFactory.create(Root as never, { name: "test", env: "prod" });
      expect(isDev()).toBe(false);
    } finally {
      if (saved === undefined) delete process.env.TWINE_ENV;
      else process.env.TWINE_ENV = saved;
      setBuildEnv("dev");
    }
  });
});

describe("configured modules (forFeature pattern)", () => {
  /** A door-like configurable feature defined via defineModule. */
  function Widget(config: { id: string }) {
    class WidgetFeature {
      private ref: any;
      register(dp: any) {
        this.ref = dp.public(`widget/${config.id}/run`);
        this.ref.build((asCaller: any) =>
          Selector.allPlayers().sendMessage(config.id),
        );
      }
    }
    return defineModule({ name: `widget_${config.id}` }, new WidgetFeature());
  }

  it("gives each configured instance its own namespaced functions", () => {
    @Module({
      name: "root",
      imports: [Widget({ id: "a" }), Widget({ id: "b" })],
    })
    class Root {}

    const { files } = compileRoot(Root);
    const paths = [...files.keys()];

    for (const id of ["a", "b"]) {
      expect(paths.some((path) => path.endsWith(`widget/${id}/run.mcfunction`))).toBe(
        true,
      );
    }
    // Distinct instances are not de-duplicated into one.
    expect(
      paths.filter((path) => path.endsWith("/run.mcfunction")).length,
    ).toBeGreaterThanOrEqual(2);
  });
});

describe("compile-time disable", () => {
  it("emits nothing for a module left out of imports", () => {
    @Module({ name: "timer", area: true })
    class Timer {
      onTick() {
        Selector.allPlayers().sendMessage("count");
      }
    }
    @Module({ name: "plain" })
    class Plain {
      onLoad() {
        Selector.allPlayers().sendMessage("hi");
      }
    }
    @Module({ imports: [Plain], name: "root" }) // Timer omitted
    class Root {}

    const { all, files } = compileRoot(Root);

    expect(all).not.toContain("#timer active");
    expect([...files.keys()].some((path) => path.includes("timer/activate"))).toBe(
      false,
    );
  });
});

describe("root areas", () => {
  it("gates a root module that is itself an area, trigger and all", () => {
    @Module({
      name: "tunnel",
      area: true,
      trigger: {
        kind: "players",
        selector: Selector.allPlayers().tag("Inside"),
      },
    })
    class Tunnel {
      onTick() {
        Selector.allPlayers().sendMessage("inside");
      }
    }

    const { root: tick, all } = compileRoot(Tunnel);

    // Same shape a child area gets: arm while off, work while on, disarm empty.
    expect(tick).toContain("if score #tunnel active matches 0");
    expect(tick).toContain("if score #tunnel active matches 1");
    expect(all).toContain("scoreboard players set #tunnel active 0");
    expect(all).toContain("scoreboard players set #tunnel active 1");
    // The tick body itself is behind the flag, not emitted alongside it.
    expect(tick).not.toContain("inside");
  });
});

describe("register scope", () => {
  it("wraps a function created in register in the module's dimension", () => {
    @Module({ name: "end", area: true, dimension: Id("minecraft:the_end") })
    class End {
      register(_dp: any, scope: any) {
        scope.fn("admin/goto", (asCaller: any) =>
          asCaller.setblock(Pos(0, 64, 0), Block.STONE),
        );
      }
    }

    const { files } = compileRoot(End);
    const admin = [...files].find(([path]) =>
      path.endsWith("admin/goto.mcfunction"),
    )![1];

    expect(admin).toContain("in minecraft:the_end");
    expect(admin).toContain("setblock 0 64 0 minecraft:stone");
  });

  it("wraps a function in its own dimension when given", () => {
    @Module({ name: "plain" })
    class Plain {
      register(_dp: any, scope: any) {
        scope.fn(
          "plain/there",
          (asCaller: any) => asCaller.setblock(Pos(0, 64, 0), Block.STONE),
          { dimension: Id("minecraft:the_nether") },
        );
      }
    }

    const { files } = compileRoot(Plain);
    const there = [...files].find(([path]) =>
      path.endsWith("plain/there.mcfunction"),
    )![1];

    expect(there).toContain("in minecraft:the_nether");
  });

  it("leaves a dimensionless module's function unwrapped", () => {
    @Module({ name: "plain" })
    class Plain {
      register(_dp: any, scope: any) {
        scope.fn("plain/thing", (asCaller: any) =>
          asCaller.setblock(Pos(0, 64, 0), Block.STONE),
        );
      }
    }
    @Module({ name: "root", imports: [Plain] })
    class Root {}

    const { files } = compileRoot(Root);
    const thing = [...files].find(([path]) =>
      path.endsWith("plain/thing.mcfunction"),
    )![1];

    expect(thing).not.toContain("execute in");
    expect(thing).toContain("setblock 0 64 0 minecraft:stone");
  });
});

describe("module folders", () => {
  it("nests a module under its only parent, but keeps shared and root-level ones at the top", () => {
    @Module({ name: "c" })
    class ModuleC {
      onTick(asCaller: any) {
        asCaller.say("c");
      }
    }
    @Module({ name: "b" })
    class ModuleB {
      onTick(asCaller: any) {
        asCaller.say("b");
      }
      register(dp: Datapack) {
        moduleFn(ModuleB, "x", { public: true })(dp).build((asCaller) => asCaller.say("x"));
      }
    }
    @Module({ name: "a", imports: [ModuleB, ModuleC] })
    class ModuleA {}
    @Module({ name: "root", imports: [ModuleA, ModuleC] })
    class Root {}

    const { files } = compileRoot(Root);
    const has = (path: string) =>
      files.has(`data/test/functions/${path}.mcfunction`);
    expect(has("a/disable")).toBe(true);
    expect(has("a/b/disable")).toBe(true);
    expect(has("a/b/x")).toBe(true);
    expect(has("c/disable")).toBe(true);
  });
});
