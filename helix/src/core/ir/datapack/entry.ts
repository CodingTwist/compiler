// `Datapack` layer: the `load`/`tick`/`after` entry points, and the load setup codegen injects.
import { FunctionNode } from "../node";
import { scoreInitNode } from "../../commands/scoreboard";
import { LOCALS_OBJECTIVE } from "../../commands/local";
import { FunctionRef } from "../../function_ref";
import type { FunctionContext } from "../../frontend/context";
import { Time } from "../../values/time";
import { DatapackAssets } from "./assets";

export class DatapackEntry extends DatapackAssets {
  /** Append to the `load` function (runs on pack load / `/reload`). */
  load(builder: (ctx: FunctionContext) => void): FunctionRef {
    const ref = this.getOrCreateFunction("load", "load");
    ref.build(builder);
    return ref;
  }

  /**
   * Runs `fn` once after `time`:
   *
   *   dp.after(ctx, Time.seconds(3), (c) => c.say("done"));
   *   dp.after(ctx, Time(5), swap);
   *
   * A body goes in an auto-named child function, so you don't invent a name. `append` queues
   * instead of replacing a pending run. Not a coroutine: it runs later at the world origin as
   * the server, so it must set its own `as`/`at`.
   */
  after(
    ctx: FunctionContext,
    time: Time,
    fn: FunctionRef | ((ctx: FunctionContext) => void),
    append = false,
  ): FunctionRef {
    const ref =
      fn instanceof FunctionRef
        ? fn
        : this.functionAt(ctx.createChildFunction("after").name).build(fn);
    const schedule = ctx.schedule();
    if (append) schedule.functionAppend(ref, time);
    else schedule.function_(ref, time);
    return ref;
  }

  /** Append to the `tick` function (runs every game tick). */
  tick(builder: (ctx: FunctionContext) => void): FunctionRef {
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
      (n) => n instanceof FunctionNode && n.name === initName,
    );

    if (!alreadyInjected) {
      loadFn.nodes.unshift(new FunctionNode(initName));
    }
  }
}
