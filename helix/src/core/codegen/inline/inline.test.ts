import { expect, test } from "vitest";
import { Datapack, Range, ScoreTarget, Selector } from "../../../index";
import { v1_21_4 } from "../../../versions/profiles";
import { buildDatapack } from "../codegen";

test("single-command private functions are inlined and dropped", () => {
  const dp = new Datapack("p", v1_21_4);
  const one = dp.functionAt("m/zzz/one");
  one.build((asCaller: any) => asCaller.say("one"));
  const two = dp.functionAt("m/zzz/two");
  two.build((asCaller: any) => {
    asCaller.say("a");
    asCaller.say("b");
  });
  const fork = dp.functionAt("m/zzz/fork");
  fork.build((asCaller: any) =>
    asCaller
      .execute()
      .as(Selector.allPlayers())
      .run((asTarget: any) => asTarget.say("hi")),
  );
  const kept = dp.functionAt("m/zzz/kept");
  kept.build((asCaller: any) => asCaller.say("kept"));
  const uncalled = dp.functionAt("m/zzz/uncalled");
  uncalled.build((asCaller: any) => asCaller.say("by hand"));
  const pub = dp.public("m/pub");
  pub.build((asCaller: any) => asCaller.say("pub"));
  const score = dp.objective("o").score(ScoreTarget("#s"));
  dp.public("f").build((asCaller: any) => {
    one.run();
    pub.run();
    asCaller.dispatchScore(score, [
      { range: Range.exactly(1), fn: one },
      { range: Range.exactly(2), fn: two },
      { range: Range.exactly(4), fn: fork },
    ]);
    fork.run();
    asCaller.execute()
      .ifScoreMatches(score, Range.exactly(3))
      .run(() => {
        one.run();
        kept.run();
      });
  });
  dp.tags.set("tick" as any, new Set(["m/zzz/kept"]));

  const files = buildDatapack(dp);
  expect(dp.files.get("f")!.split("\n").slice(0, 6)).toEqual([
    "say one",
    "function p:m/pub",
    "execute if score #s o matches 1 run return run say one",
    "execute if score #s o matches 2 run return run function p:m/zzz/two",
    // `return run` would stop after the first player.
    "execute if score #s o matches 4 run return run function p:m/zzz/fork",
    "execute as @a run say hi",
  ]);
  expect(dp.files.has("m/zzz/one")).toBe(false);
  expect(dp.files.get("m/zzz/kept")).toBe("say kept");
  expect(dp.files.has("m/zzz/uncalled")).toBe(true);
  expect(dp.files.has("m/pub")).toBe(true);
  expect(
    [...files.keys()].some((key) => key.endsWith("zzzprivate/one.mcfunction")),
  ).toBe(false);
  // Rebuilding must not bring the dropped file back.
  buildDatapack(dp);
  expect(dp.files.has("m/zzz/one")).toBe(false);
  // The exec child calls kept via `function`, which is inlined but its tag keeps the file.
  const exec = [...dp.files].find(([file]) => file.includes("exec"))!;
  expect(exec[1]).toBe("say one\nsay kept");
});

test("a private function called by one bare line is spliced into its caller", () => {
  const dp = new Datapack("p", v1_21_4);
  const once = dp.createFunction("once").build((asCaller: any) => {
    asCaller.say("a");
    asCaller.say("b");
  });
  const twice = dp.createFunction("twice").build((asCaller: any) => {
    asCaller.say("c");
    asCaller.say("d");
  });
  const ret = dp.createFunction("ret").build((asCaller: any) => {
    asCaller.say("e");
    void asCaller.return_(1);
  });
  const guarded = dp.createFunction("guarded").build((asCaller: any) => {
    asCaller.say("f");
    asCaller.say("g");
  });
  const score = dp.objective("o").score(ScoreTarget("#s"));
  dp.public("f").build((asCaller: any) => {
    once.run();
    twice.run();
    twice.run();
    ret.run();
    asCaller.execute()
      .ifScoreMatches(score, Range.exactly(1))
      .run(() => guarded.run());
  });
  buildDatapack(dp);
  expect(dp.files.get("f")!.split("\n")).toEqual([
    "say a",
    "say b",
    "function p:zzzprivate/twice",
    "function p:zzzprivate/twice",
    "function p:zzzprivate/ret",
    "execute if score #s o matches 1 run function p:zzzprivate/guarded",
  ]);
  expect(dp.files.has("zzzprivate/once")).toBe(false);
  expect(dp.lineInfo.get("f")).toHaveLength(6);
});

test("tick and load keep their calls by name", () => {
  const dp = new Datapack("p", v1_21_4);
  const work = dp.createFunction("work").build((asCaller: any) => {
    asCaller.say("a");
    asCaller.say("b");
  });
  dp.tick(() => work.run());
  buildDatapack(dp);
  expect(dp.files.get("tick")).toBe("function p:zzzprivate/work");
});

test("a kept function is never inlined", () => {
  const dp = new Datapack("p", v1_21_4);
  const one = dp.createFunction("one").build((asCaller: any) => asCaller.say("one"));
  const two = dp.createFunction("two").build((asCaller: any) => {
    asCaller.say("a");
    asCaller.say("b");
  });
  dp.keep(one);
  dp.keep(two);
  dp.public("f").build(() => {
    one.run();
    two.run();
  });
  buildDatapack(dp);
  expect(dp.files.get("f")).toBe(
    "function p:zzzprivate/one\nfunction p:zzzprivate/two",
  );
});

test("an if/elif chain that ends its function lands in that function", () => {
  const dp = new Datapack("p", v1_21_4);
  const flag = dp.objective("flag").score(Selector.self());
  const respawn = dp
    .createFunction("respawn")
    .build((asCaller: any) =>
      asCaller
        .if(flag.equal(0), (asCallerIf: any) => asCallerIf.say("0"))
        .elif(flag.equal(1), (asCallerElif: any) => asCallerElif.say("1")),
    );
  dp.public("tick").build((asCaller: any) => {
    respawn.run();
    asCaller.say("after");
  });
  buildDatapack(dp);
  expect(dp.files.get("zzzprivate/respawn")).toBe(
    [
      "execute if score @s flag matches 0 run return run say 0",
      "execute if score @s flag matches 1 run return run say 1",
    ].join("\n"),
  );
  expect(dp.files.get("tick")).toBe("function p:zzzprivate/respawn\nsay after");
});

test("a chain followed by more lines, or whose caller's result is read, keeps its file", () => {
  const dp = new Datapack("p", v1_21_4);
  const flag = dp.objective("flag").score(Selector.self());
  const chain = (asCaller: any) =>
    asCaller
      .if(flag.equal(0), (asCallerIf: any) => asCallerIf.say("0"))
      .elif(flag.equal(1), (asCallerElif: any) => asCallerElif.say("1"));
  const before = dp.createFunction("before").build((asCaller: any) => {
    chain(asCaller);
    asCaller.say("after");
  });
  const read = dp.createFunction("read").build(chain);
  dp.public("f").build((asCaller: any) => {
    before.run();
    asCaller.execute()
      .storeResultScore(flag)
      .run(() => read.run());
  });
  buildDatapack(dp);
  // `before` itself has no return, so it joins f; its chain keeps its own file.
  expect(dp.files.get("f")).toMatch(
    /^function p:zzzprivate\/before\/if_0_chain\nsay after\n/,
  );
  expect(dp.files.get("zzzprivate/read")).toMatch(/^function p:\S+_chain$/);
});
