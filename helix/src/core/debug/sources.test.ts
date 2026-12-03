import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { Datapack } from "../ir/datapack";
import { Selector } from "../frontend/nodes/selector";
import { Range } from "../ir/node";
import { Nbt, Byte } from "../values/nbt";
import { buildDatapack } from "../codegen/codegen";
import { v1_21_4 } from "../../versions/profiles";
import { Item } from "../values/item";
import { Slot } from "../values/enums";
import type { DebugOptions } from "./sources";
import { authorFrame, ignoreSourceFrames } from "./sources";

/** The line this is called from, in the same (source-mapped) numbering capture uses. */
const here = () =>
  Number(/:(\d+):\d+\)?$/.exec(new Error().stack!.split("\n")[2])![1]);

function pack(debug?: DebugOptions) {
  const dp = new Datapack("dbg", v1_21_4, undefined, { debug });
  const lines: Record<string, number> = {};
  dp.tick((asServer) => {
    const sel = Selector.allEntities()
      .tag("x")
      .nbt(Nbt({ OnGround: Byte(1) }));
    lines.a = here() + 1;
    asServer.say("a");
    lines.b = here() + 1;
    asServer.say("b");
    lines.read = here() + 1;
    const asSel = asServer.execute().as(sel);
    asSel.run((asServerRun) => asServerRun.say("hit"));
  });
  return { dp, lines };
}

describe("debug source tracking", () => {
  it("is off by default: no comments, no map, same output", () => {
    const { dp } = pack();
    const plain = buildDatapack(dp);
    expect(dp.sourceMap.size).toBe(0);
    expect([...plain.values()].some((text) => text.includes("# "))).toBe(false);
    expect(plain).toEqual(buildDatapack(pack({}).dp));
  });

  it("maps each rendered line to the test line that emitted it", () => {
    const { dp, lines } = pack({ sources: true });
    buildDatapack(dp);
    const locs = dp.sourceMap.get("tick")!;
    expect(locs[0]).toMatch(new RegExp(`sources\\.test\\.ts:${lines.a}:\\d+$`));
    expect(locs[1]).toMatch(new RegExp(`sources\\.test\\.ts:${lines.b}:\\d+$`));
    expect(locs[2]).toMatch(
      new RegExp(`sources\\.test\\.ts:${lines.read}:\\d+$`),
    );
    expect(dp.files.get("tick")).not.toContain("#");
  });

  it("works without V8's CallSite API (Firefox/Safari string stacks)", () => {
    const desc = Object.getOwnPropertyDescriptor(Error, "prepareStackTrace");
    Object.defineProperty(Error, "prepareStackTrace", {
      get: () => undefined,
      set() {},
      configurable: true,
    });
    try {
      const { dp, lines } = pack({ sources: true });
      buildDatapack(dp);
      expect(dp.sourceMap.get("tick")![0]).toMatch(
        new RegExp(`sources\\.test\\.ts:${lines.a}:\\d+$`),
      );
    } finally {
      if (desc) Object.defineProperty(Error, "prepareStackTrace", desc);
      else delete (Error as { prepareStackTrace?: unknown }).prepareStackTrace;
    }
  });

  it("tells apart lines of eval'd code, which has no CallSite file name", () => {
    const dp = new Datapack("dbg", v1_21_4, undefined, {
      debug: { sources: true },
    });
    new Function(
      "dp",
      'dp.tick((ctx) => {\n  ctx.say("a");\n  ctx.say("b");\n});',
    )(dp);
    buildDatapack(dp);
    const [first, second] = dp.sourceMap.get("tick")!;
    expect(first).toMatch(/:4:\d+$/);
    expect(second).toMatch(/:5:\d+$/);
  });

  it("comments: writes # <loc> above each line, and the report still counts commands", () => {
    const { dp, lines } = pack({ comments: true });
    const report = dp.report();
    const text = dp.files.get("tick")!.split("\n");
    expect(text[0]).toMatch(new RegExp(`^# .*sources\\.test\\.ts:${lines.a}:`));
    expect(text[1]).toBe("say a");
    expect(dp.sourceMap.get("tick")![0]).toBeUndefined(); // the comment line itself
    expect(report.tickRoots[0].worstCaseCommands).toBe(3);
  });

  it("comments: a grouped function restates the comment its first line had", () => {
    const dp = new Datapack("dbg", v1_21_4, undefined, {
      debug: { comments: true },
    });
    let count = 0;
    dp.createFunction("tick").build(() => {
      count = here() + 1;
      Selector.allPlayers().forEach((asCaller) => asCaller.say("a"));
      Selector.allPlayers().forEach((asCaller) => asCaller.say("b"));
    });
    const files = buildDatapack(dp);
    const group = [...files]
      .find(([file]) => file.includes("group_0"))![1]
      .split("\n");
    expect(group[0]).toMatch(new RegExp(`^# .*sources\\.test\\.ts:${count}:`));
    expect(group[1]).toBe("say a");
  });

  it("puts the source under a report warning", () => {
    const { dp, lines } = pack({ sources: true });
    const report = dp.report();
    expect(report.warnings[0].source).toMatch(
      new RegExp(`sources\\.test\\.ts:${lines.read}:`),
    );
  });

  it("writes helix-sources.json with 1-based file lines, and removes it when off", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helix-sources-test-"));
    try {
      const { dp, lines } = pack({ comments: true });
      await dp.writeDatapack(dir);
      const map = JSON.parse(
        fs.readFileSync(path.join(dir, "helix-sources.json"), "utf-8"),
      );
      expect(map.tick["2"]).toMatch(
        new RegExp(`sources\\.test\\.ts:${lines.a}:`),
      ); // line 1 is the comment
      await pack().dp.writeDatapack(dir);
      expect(fs.existsSync(path.join(dir, "helix-sources.json"))).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("warns on a low-level call from author code, but not on the verb built from it", () => {
    const dp = new Datapack("dbg", v1_21_4, undefined, {
      debug: { sources: true },
    });
    const hand = Selector.self().slot(Slot.MAINHAND);
    let raw = 0;
    dp.createFunction("f").build((asCaller) => {
      asCaller.if(hand.has(Item.STICK), (asCallerIf) => asCallerIf.say("verb"));
      // The lint points at the `ifItems` call itself, two lines down.
      const [chain, self] = [asCaller.execute(), Selector.self()];
      raw = here() + 2;
      chain
        .ifItems(self, Slot.MAINHAND, Item.STICK)
        .run((asCallerIf) => asCallerIf.say("raw"));
    });
    const found = dp.report().lints.filter((lint) => lint.rule === "plumbing");
    expect(found).toHaveLength(1);
    expect(found[0].source).toMatch(new RegExp(`sources\\.test\\.ts:${raw}:`));
    expect(found[0].hint).toContain(".slot(slot)");
  });

  it("warns on an execute chain that is only one condition", () => {
    const dp = new Datapack("dbg", v1_21_4, undefined, {
      debug: { sources: true },
    });
    const score = dp.objective("o").score(Selector.self());
    dp.createFunction("f").build((asCaller) => {
      asCaller.if(score.matches(Range.atLeast(1)), (asCallerIf) =>
        asCallerIf.say("verb"),
      );
      asCaller
        .execute()
        .ifScoreMatches(score, Range.atLeast(1))
        .run((asCallerIf) => asCallerIf.say("raw"));
      asCaller
        .execute()
        .as(Selector.self())
        .ifScoreMatches(score, Range.atLeast(1))
        .run((asCallerIf) => asCallerIf.say("two"));
    });
    const found = dp.report().lints.filter((lint) => lint.rule === "plumbing");
    expect(found).toHaveLength(1);
    expect(found[0].hint).toContain("ctx.if");
  });
});

it("authorFrame reads Firefox-style frames", () => {
  ignoreSourceFrames("http://pg.test/");
  const stack =
    "push@http://pg.test/helix.js:1:2\nanonymous@http://pg.test/run.ts line 9 > Function:5:8";
  expect(authorFrame(stack)).toBe("Function:5:8");
});
