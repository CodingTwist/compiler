import "reflect-metadata";
import { describe, it, expect } from "vitest";
import { Datapack, Selector, v1_21_4, buildDatapack } from "@helix-mc/helix";
import { StateMachine } from "../src/state-machine";

function compile(build: (dp: Datapack) => void): Map<string, string> {
  const dp = new Datapack("test", v1_21_4);
  build(dp);
  return buildDatapack(dp);
}

describe("StateMachine", () => {
  it("seeds the initial state in load and dispatches without a snapshot", () => {
    const files = compile((dp) => {
      const sm = new StateMachine(dp, "quest");
      sm.state("idle", { onEnter: (asCaller) => asCaller.say("start") })
        .state("active")
        .initial("idle")
        .transition(
          "idle",
          "active",
          dp.objective("flag").score(Selector.self()).equal(1),
        );
      sm.build();
    });

    const load = [...files].find(([path]) => path.endsWith("/load.mcfunction"))![1];
    // idle is state id 1, seeded in load and its onEnter runs.
    expect(load).toContain("scoreboard players set #quest quest 1");
    expect(load).toContain("say start");

    // The if/elif chain stops at the first state, so no frozen copy or guard is needed.
    const all = [...files.values()].join("\n");
    expect(all).toContain("if score #quest quest matches 1 run return run");
    expect(all).not.toContain("#quest.cur");
    expect(all).not.toContain("#quest.done");
  });

  it("fires only the first matching transition", () => {
    const files = compile((dp) => {
      const flag = dp.objective("flag").score(Selector.self());
      const sm = new StateMachine(dp, "quest");
      sm.state("a")
        .state("b")
        .state("c")
        .initial("a")
        .transition("a", "b", flag.equal(1))
        .transition("a", "c", flag.equal(2));
      sm.build();
    });
    // Transition bodies are multi-command, so they live in child functions -
    // match across the whole pack rather than just the dispatch file.
    const all = [...files.values()].join("\n");

    // Transitions are an if/elif chain too: the first match returns before the second is checked.
    expect(all).toContain(
      "execute if score @s flag matches 1 run return run scoreboard players set #quest quest 2",
    );
    expect(all).toContain("scoreboard players set #quest quest 3");
    expect(all).not.toContain("#quest.done");
  });

  it("exposes is(label) as a reusable condition", () => {
    const dp = new Datapack("test", v1_21_4);
    const sm = new StateMachine(dp, "quest");
    sm.state("a").state("b");
    const cond = sm.is("b");
    const ref = dp.public("probe");
    ref.build((asCaller) => asCaller.if(cond, (asCallerInB) => asCallerInB.say("in b")));
    buildDatapack(dp);
    expect(dp.files.get("probe")).toContain("if score #quest quest matches 2");
  });

  it("rejects a duplicate state label", () => {
    const sm = new StateMachine(new Datapack("test", v1_21_4), "quest");
    sm.state("a");
    expect(() => sm.state("a")).toThrow(/Duplicate state "a"/);
  });

  it("rejects is()/transition() referencing an undeclared state", () => {
    const sm = new StateMachine(new Datapack("test", v1_21_4), "quest");
    sm.state("a");
    expect(() => sm.is("nope")).toThrow(/Unknown state "nope"/);
  });

  it("go() runs the current state's onExit before the target's onEnter, for an event-driven jump", () => {
    const seen: string[] = [];
    const dp = new Datapack("test", v1_21_4);
    const sm = new StateMachine(dp, "quest");
    sm.state("a", { onExit: () => seen.push("exit-a") }).state("b", {
      onEnter: () => seen.push("enter-b"),
    });
    dp.public("jump").build((asCaller) => sm.go(asCaller, "b"));
    buildDatapack(dp);
    expect(seen).toEqual(["exit-a", "enter-b"]);
  });
});
