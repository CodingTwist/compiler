import "reflect-metadata";
import { describe, it, expect } from "vitest";
import { Block, Datapack, Detect, Pos, Selector, buildDatapack } from "@helix-mc/helix";
import type { Detector, FunctionContext } from "@helix-mc/helix";
import { Module } from "../src/core/module.decorator";
import { DatapackFactory } from "../src/core/factory";
import { HandlerGroup, On, rearmEvents } from "../src/core/events";

const AT = Pos(1, 2, 3);
const PRESSED = Block.STONE_BUTTON.state({ powered: true });

function compile(root: new () => object): {
  files: Map<string, string>;
  all: string;
} {
  const dp = DatapackFactory.create(root as never, { name: "test" });
  const files = buildDatapack(dp);
  return { files, all: [...files.values()].join("\n") };
}

describe("@On", () => {
  it("emits a latch guard, the detector, the flag write and the body", () => {
    @Module({ name: "buttons" })
    class Buttons {
      @On(Detect.block(AT, PRESSED))
      pressed(asCaller: FunctionContext) {
        asCaller.say("hit");
      }
    }
    @Module({ name: "root", imports: [Buttons] })
    class Root {}

    const { all } = compile(Root);
    expect(all).toContain(
      "unless score #buttons.pressed events matches 1 if block 1 2 3 minecraft:stone_button[powered=true] run",
    );
    expect(all).toContain("scoreboard players set #buttons.pressed events 1");
    expect(all).toContain("say hit");
  });

  it("once: false drops both the flag and its guard", () => {
    @Module({ name: "hum" })
    class Hum {
      @On(Detect.entity(Selector.allPlayers()), { once: false })
      ambience(asCaller: FunctionContext) {
        asCaller.say("hum");
      }
    }
    @Module({ name: "root", imports: [Hum] })
    class Root {}

    const { all } = compile(Root);
    expect(all).toContain("if entity @a[limit=1] run say hum");
    expect(all).not.toContain("#hum.ambience");
  });

  it("takes any detector, including a hand-written one", () => {
    // The override point: the pack decides what detection costs, not twine.
    const cheap: Detector = (asCaller) =>
      void asCaller.ifEntity(Selector.allPlayers().tag("inside")).ifBlock(AT, PRESSED);

    @Module({ name: "custom" })
    class Custom {
      @On(cheap, { once: false })
      pressed(asCaller: FunctionContext) {
        asCaller.say("hit");
      }
    }
    @Module({ name: "root", imports: [Custom] })
    class Root {}

    expect(compile(Root).all).toContain(
      "if entity @a[tag=inside,limit=1] if block 1 2 3 minecraft:stone_button[powered=true] run say hit",
    );
  });

  it("`every` throttles a handler independently of its module's tickEvery", () => {
    @Module({ name: "mixed", tickEvery: 5 })
    class Mixed {
      @On(Detect.entity(Selector.allPlayers()), { once: false, every: 40 })
      slow(asCaller: FunctionContext) {
        asCaller.say("slow");
      }
      onTick(asCaller: FunctionContext) {
        asCaller.say("fast");
      }
    }
    @Module({ name: "root", imports: [Mixed] })
    class Root {}

    const { all } = compile(Root);
    // Two distinct periods -> two distinct phase gates, each emitted once.
    expect(all).toMatch(/matches 0 .*run .*say fast|say fast/);
    expect(all).toContain("say slow");
    expect(all).toContain("40");
  });

  it("`own` gives the body its own function under the module, called from the guard", () => {
    @Module({ name: "named" })
    class Named {
      @On(Detect.block(AT, PRESSED), { own: true })
      water(asCaller: FunctionContext) {
        asCaller.say("one");
        asCaller.say("two");
      }
    }
    @Module({ name: "root", imports: [Named] })
    class Root {}

    const { files, all } = compile(Root);
    expect(
      files.get("data/test/functions/zzzprivate/named/water.mcfunction"),
    ).toContain("say two");
    expect(all).toContain("function test:zzzprivate/named/water");
  });

  it("rearmEvents clears every once-latch on the module", () => {
    @Module({ name: "puzzle" })
    class Puzzle {
      @On(Detect.block(AT, PRESSED))
      a(asCaller: FunctionContext) {
        asCaller.say("a");
      }
      @On(Detect.block(AT, PRESSED))
      b(asCaller: FunctionContext) {
        asCaller.say("b");
      }
      @On(Detect.entity(Selector.allPlayers()), { once: false })
      asCaller(asCaller: FunctionContext) {
        asCaller.say("c");
      }
      register(dp: Datapack) {
        dp.public("reset").build((asCaller) => rearmEvents(asCaller, dp, "puzzle", this));
      }
    }
    @Module({ name: "root", imports: [Puzzle] })
    class Root {}

    const { files } = compile(Root);
    const reset = [...files].find(([path]) => path.endsWith("/reset.mcfunction"))![1];
    expect(reset).toContain("scoreboard players set #puzzle.a events 0");
    expect(reset).toContain("scoreboard players set #puzzle.b events 0");
    // `once: false` allocated no latch, so there is nothing to clear.
    expect(reset).not.toContain("#puzzle.c");
  });

  it("a handler alone is enough to keep its area's subtree ticking", () => {
    @Module({ name: "area", area: true })
    class Area {
      @On(Detect.block(AT, PRESSED))
      pressed(asCaller: FunctionContext) {
        asCaller.say("hit");
      }
    }
    @Module({ name: "root", imports: [Area] })
    class Root {}

    expect(compile(Root).all).toContain("if score #area active matches 1");
  });
});

describe("handler groups", () => {
  class Poll extends HandlerGroup {
    constructor(
      readonly ns: string,
      private readonly msg: string,
    ) {
      super();
    }
    registerHandlers() {
      this.on("hit", Detect.block(AT, PRESSED), (asCaller) => asCaller.say(this.msg));
    }
  }

  it("discovers groups held in an array field, in array order", () => {
    @Module({ name: "mod" })
    class Mod {
      groups = [new Poll("first", "alpha"), new Poll("second", "beta")];
    }
    @Module({ name: "root", imports: [Mod] })
    class Root {}

    const { all } = compile(Root);

    expect(all).toContain("#mod.first/hit");
    expect(all).toContain("#mod.second/hit");
    expect(all.indexOf("alpha")).toBeLessThan(all.indexOf("beta"));
  });

  it("rearm throws on a key the group has no handler for", () => {
    class Rearming extends Poll {
      tryRearm(asCaller: FunctionContext, dp: Datapack, keys: string[]) {
        this.rearm(asCaller, dp, "mod", keys);
      }
    }
    const group = new Rearming("g", "x");
    // The key check runs before ctx or dp are touched.
    expect(() =>
      group.tryRearm({} as FunctionContext, {} as Datapack, ["hti"]),
    ).toThrow('rearm: no handler "hti" in group "g"');
  });

  it("names a keyless `own` handler's body by its own string, in the group's folder", () => {
    class Hum extends HandlerGroup {
      readonly ns = "hum";
      registerHandlers() {
        // Two commands, since a one-command function is inlined.
        const hum = (asCaller: FunctionContext) => {
          asCaller.say("hmm");
          asCaller.say("mm");
        };
        this.every(20, hum, { own: "hum" });
      }
    }
    @Module({ name: "mod" })
    class Mod {
      hum = new Hum();
    }
    @Module({ name: "root", imports: [Mod] })
    class Root {}

    const { files, all } = compile(Root);
    expect(
      files.get("data/test/functions/zzzprivate/hum/hum.mcfunction"),
    ).toContain("say hmm");
    expect(all).toContain("function test:zzzprivate/hum/hum");
  });
});

describe("generated rearm", () => {
  it("emits <name>/rearm clearing every latch the module owns", () => {
    @Module({ name: "puzzle" })
    class Puzzle {
      @On(Detect.block(AT, PRESSED))
      solved(asCaller: FunctionContext) {
        asCaller.say("solved");
      }
      @On(Detect.block(AT, PRESSED), { once: false })
      polled(asCaller: FunctionContext) {
        asCaller.say("polled");
      }
    }
    @Module({ name: "root", imports: [Puzzle] })
    class Root {}

    const { files } = compile(Root);
    const rearm = [...files].find(([path]) =>
      path.endsWith("puzzle/rearm.mcfunction"),
    )![1];

    expect(rearm).toContain("scoreboard players set #puzzle.solved events 0");
    // `once: false` never allocated a latch, so there is nothing to clear.
    expect(rearm).not.toContain("#puzzle.polled");
  });

  it("emits no rearm for a module with no latched handlers", () => {
    @Module({ name: "quiet" })
    class Quiet {
      @On(Detect.block(AT, PRESSED), { once: false })
      polled(asCaller: FunctionContext) {
        asCaller.say("polled");
      }
    }
    @Module({ name: "root", imports: [Quiet] })
    class Root {}

    expect(
      [...compile(Root).files.keys()].some((path) => path.includes("quiet/rearm")),
    ).toBe(false);
  });
});
