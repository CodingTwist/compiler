// `ctx.wait(time, body)`: runs `body` later, as and at the same entity.
//
//   asCaller.wait(Time.seconds(2), (asCallerLater) => asCallerLater.say("two seconds later, here"));
import { ASTNode, FunctionNode } from "../ir/node";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import { generateFunction } from "../ir/generate";
import { FunctionContext } from "../frontend/context";
import { runInContext } from "../frontend/context/ambient";
import { Objective } from "../frontend/nodes/objective";
import { Selector } from "../frontend/nodes/selector";
import { FunctionId, type EntityType } from "../values/resource.generated";
import type { TimeValue } from "../values/time";

/** Options for `ctx.wait`. */
export interface WaitOptions {
  /** What kind of entity waits; the wake scan skips every other kind. */
  type?: EntityType;
}

/** Writes the functions a wait schedules, since no call reaches them; emits no line. */
export class WaitNode extends ASTNode {
  type = "wait";
  constructor(public readonly fns: FunctionNode[]) {
    super();
  }
}

export class WaitHandler extends CommandHandler<WaitNode> {
  type = "wait";

  generate(node: WaitNode, codegen: CodegenContext): void {
    for (const fn of node.fns)
      generateFunction(fn, codegen.datapack, codegen.dispatcher);
  }
}

declare module "../frontend/context" {
  interface FunctionContext {
    /**
     * Runs `body` after `time`, as and at the entity running this, or as the server when no
     * entity is.
     *
     * Each entity wakes on its own due tick, even when several wait at once, and one that's
     * gone by then never wakes. Waiting again at the same call site before waking moves the
     * wake later instead of adding a second one. Locals (`ctx.let`) don't carry over: keep per-entity state in
     * an entity score. Costs one objective and one tag per call site.
     */
    wait(
      time: TimeValue,
      body: (asCaller: FunctionContext) => void,
      opts?: WaitOptions,
    ): void;
  }
}

FunctionContext.prototype.wait = function (
  this: FunctionContext,
  time: TimeValue,
  body: (asCaller: FunctionContext) => void,
  opts: WaitOptions = {},
): void {
  const root = this.fn.root;
  const ns = root.namespace;
  if (!ns) throw new Error("ctx.wait: the function wasn't made by a pack");
  // Tags and objectives only allow `[A-Za-z0-9_.+-]`, and function names have `/`.
  const name = `helix.wait.${root.name.replace(/[^\w.+-]/g, ".")}.${root.scratch++}`;
  root.objectives.add(name);
  const due = new Objective(name).score(Selector.self());
  const fn = (suffix: string, build: (asCaller: FunctionContext) => void) => {
    const child = this.createChildFunction(suffix);
    child.namespace = ns;
    runInContext(new FunctionContext(child), build);
    return child;
  };

  const waiting = Selector.allEntities().tag(name);
  if (opts.type) waiting.type(opts.type);
  const wake = fn("wake", (asCaller) => {
    const now = asCaller.let();
    asCaller.execute()
      .storeResultScore(now)
      .run((asCallerStoring) => void asCallerStoring.time().queryGametime());
    asCaller.execute()
      .as(waiting)
      .ifScore(due, "<=", now)
      .at(Selector.self())
      .run((asTarget) => {
        Selector.self().tags.remove(name, asTarget);
        body(asTarget);
      });
  });
  const plain = fn("wait", body);
  const schedule = (target: FunctionNode) => (asCaller: FunctionContext) =>
    void asCaller.schedule().functionAppend(FunctionId(`${ns}:${target.name}`), time);

  this.if(
    (chain) => void chain.ifEntity(Selector.self()),
    (asCaller) => {
      asCaller.execute()
        .storeResultScore(due)
        .run((asCallerStoring) => void asCallerStoring.time().queryGametime());
      due.add(time.ticks, asCaller);
      Selector.self().tags.add(name, asCaller);
      schedule(wake)(asCaller);
    },
  ).else(schedule(plain));
  this.emit(new WaitNode([wake, plain]));
};
