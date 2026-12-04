// `Datapack` layer: the `load`/`tick`/`after` entry points, and the load setup codegen injects.
import { FunctionNode } from "../node";
import { scoreInitNode } from "../../commands/scoreboard";
import { LOCALS_OBJECTIVE } from "../../commands/local";
import { FunctionRef } from "../../function_ref";
import type { FunctionContext } from "../../frontend/context";
import { Time } from "../../values/time";
import { Team } from "../../values/team";
import { Stopwatch } from "../../frontend/nodes/stopwatch";
import type { TeamColor } from "../../values/enums";
import type { Component } from "../../values/component";

/** Who a team's name tags or death messages show to. */
export type TeamVisibility = "always" | "never" | "hideForOtherTeams" | "hideForOwnTeam";

/** A team's settings for {@link DatapackEntry.team}; unset ones keep the game's defaults. */
export interface TeamOptions {
  displayName?: Component;
  color?: TeamColor;
  prefix?: Component;
  suffix?: Component;
  friendlyFire?: boolean;
  seeFriendlyInvisibles?: boolean;
  /** Who members push: `pushOtherTeams` pushes only non-members. */
  collision?: "always" | "never" | "pushOtherTeams" | "pushOwnTeam";
  nametag?: TeamVisibility;
  deathMessage?: TeamVisibility;
}

const cap = <S extends string>(word: S) =>
  (word[0].toUpperCase() + word.slice(1)) as Capitalize<S>;
import { DatapackAssets } from "./assets";

export class DatapackEntry extends DatapackAssets {
  private teams = new Map<string, string>();
  private stopwatches = new Set<string>();

  /**
   * A real-time stopwatch, created at load: `dp.stopwatch("tick")` is `<ns>:tick`. The same name
   * returns the same stopwatch.
   *
   *   watch.restart();
   *   elapsed.scaled(Unit.MS).set(watch);
   */
  stopwatch(name: string): Stopwatch {
    const id = name.includes(":") ? name : `${this.name}:${name}`;
    const watch = new Stopwatch(id);
    if (this.stopwatches.has(id)) return watch;
    this.stopwatches.add(id);
    // After a reload it exists already, and create fails without harm.
    this.load((asServer) => void asServer.stopwatch().create(watch));
    return watch;
  }

  /**
   * Declares a team, created and set up at load. The same name with different options throws.
   *
   *   const red = dp.team("red", { color: Color.RED, collision: "never" });
   *   asCaller.self.team.join(red);
   */
  team(name: string, opts: TeamOptions = {}): Team {
    const key = JSON.stringify(opts);
    const existing = this.teams.get(name);
    if (existing !== undefined && existing !== key)
      throw new Error(`Team "${name}" already declared with other options`);
    const team = Team.of(name);
    if (existing !== undefined) return team;
    this.teams.set(name, key);
    this.load((asServer) => {
      asServer.team().add(name, opts.displayName);
      const teams = () => asServer.team();
      if (opts.color !== undefined) teams().modifyColor(team, opts.color);
      if (opts.prefix !== undefined) teams().modifyPrefix(team, opts.prefix);
      if (opts.suffix !== undefined) teams().modifySuffix(team, opts.suffix);
      if (opts.friendlyFire !== undefined)
        teams().modifyFriendlyFire(team, opts.friendlyFire);
      if (opts.seeFriendlyInvisibles !== undefined)
        teams().modifySeeFriendlyInvisibles(team, opts.seeFriendlyInvisibles);
      if (opts.collision) teams()[`modifyCollisionRule${cap(opts.collision)}`](team);
      if (opts.nametag) teams()[`modifyNametagVisibility${cap(opts.nametag)}`](team);
      if (opts.deathMessage)
        teams()[`modifyDeathMessageVisibility${cap(opts.deathMessage)}`](team);
    });
    return team;
  }

  /** Append to the `load` function (runs on pack load / `/reload`). */
  load(builder: (asCaller: FunctionContext) => void): FunctionRef {
    const ref = this.getOrCreateFunction("load", "load");
    ref.build(builder);
    return ref;
  }

  /**
   * Runs `fn` once after `time`:
   *
   *   dp.after(asCaller, Time.seconds(3), (asCallerAfter) => asCallerAfter.say("done"));
   *   dp.after(asCaller, Time(5), swap);
   *
   * A body goes in an auto-named child function, so you don't invent a name. `append` queues
   * instead of replacing a pending run. Not a coroutine: it runs later at the world origin as
   * the server, so it must set its own `as`/`at`.
   */
  after(
    asCaller: FunctionContext,
    time: Time,
    fn: FunctionRef | ((asCaller: FunctionContext) => void),
    append = false,
  ): FunctionRef {
    const ref =
      fn instanceof FunctionRef
        ? fn
        : this.functionAt(asCaller.createChildFunction("after").name).build(fn);
    const schedule = asCaller.schedule();
    if (append) schedule.functionAppend(ref, time);
    else schedule.function_(ref, time);
    return ref;
  }

  /** Append to the `tick` function (runs every game tick). */
  tick(builder: (asCaller: FunctionContext) => void): FunctionRef {
    const ref = this.getOrCreateFunction("tick", "tick");
    ref.build(builder);
    return ref;
  }

  /** Runs finalizers and injects load setup before codegen. Idempotent. */
  protected prepareForCodegen() {
    this.runFinalizers();
    this.ensureLoadInitializers();
  }

  private ensureLoadInitializers() {
    // Ensure load function exists
    let loadFn = this.functions.get("load");

    if (!loadFn) {
      loadFn = new FunctionNode("load");
      this.functions.set("load", loadFn);

      // tag it properly
      if (!this.tags.has("load")) {
        this.tags.set("load", new Set());
      }
      this.tags.get("load")!.add("load");
    }

    // Ensure objective init function exists
    const initName = this.root.group("helix").functionName("init_objectives");

    let initFn = this.functions.get(initName);
    if (!initFn) {
      initFn = this.functionAt(initName).node;
    }

    if ([...this.functions.values()].some((fn) => fn.locals > 0))
      this.objective(LOCALS_OBJECTIVE);
    for (const fn of this.functions.values())
      for (const name of fn.objectives) this.objective(name);

    // Rebuild from the current objectives each time, since more may be added between
    // codegen calls.
    initFn.nodes.length = 0;
    for (const obj of this.objectiveDefs.values()) {
      initFn.nodes.push(scoreInitNode(obj));
    }

    // Inject call at start of load function
    const alreadyInjected = loadFn.nodes.some(
      (node) => node instanceof FunctionNode && node.name === initName,
    );

    if (!alreadyInjected) {
      loadFn.nodes.unshift(new FunctionNode(initName));
    }
  }
}
