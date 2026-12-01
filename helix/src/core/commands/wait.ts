// `ctx.wait(time, body)`: runs `body` later, as and at the same entity.
//
//   ctx.wait(Time.seconds(2), (c) => c.say("two seconds later, here"));
import { ASTNode, FunctionNode } from "../ir/node";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import { generateFunction } from "../ir/generate";
import { FunctionContext } from "../frontend/context";
import { runInContext } from "../frontend/context/ambient";
import { Objective } from "../frontend/nodes/objective";
import { Selector } from "../frontend/nodes/selector";
import { FunctionId } from "../values/resource.generated";
import type { TimeValue } from "../values/time";

/** Writes the functions a wait schedules, since no call reaches them; emits no line. */
export class WaitNode extends ASTNode {
  type = "wait";
  constructor(public readonly fns: FunctionNode[]) {
    super();
  }
}

export class WaitHandler extends CommandHandler<WaitNode> {
  type = "wait";

  generate(node: WaitNode, ctx: CodegenContext): void {
    for (const fn of node.fns)
      generateFunction(fn, ctx.datapack, ctx.dispatcher);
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
    wait(time: TimeValue, body: (ctx: FunctionContext) => void): void;
  }
}

FunctionContext.prototype.wait = function (
  this: FunctionContext,
  time: TimeValue,
  body: (ctx: FunctionContext) => void,
): void {
  const root = this.fn.root;
  const ns = root.namespace;
  if (!ns) throw new Error("ctx.wait: the function wasn't made by a pack");
  // Tags and objectives only allow `[A-Za-z0-9_.+-]`, and function names have `/`.
  const name = `helix.wait.${root.name.replace(/[^\w.+-]/g, ".")}.${root.scratch++}`;
  root.objectives.add(name);
  const due = new Objective(name).score(Selector.self());
  const fn = (suffix: string, build: (c: FunctionContext) => void) => {
    const f = this.createChildFunction(suffix);
    f.namespace = ns;
    runInContext(new FunctionContext(f), build);
    return f;
  };

  const wake = fn("wake", (c) => {
    const now = c.let();
    c.execute()
      .storeResultScore(now)
      .run((b) => void b.time().queryGametime());
    c.execute()
      .as(Selector.allEntities().tag(name))
      .ifScore(due, "<=", now)
      .at(Selector.self())
      .run((b) => {
        b.tag().remove(Selector.self(), name);
        body(b);
      });
  });
  const plain = fn("wait", body);
  const schedule = (f: FunctionNode) => (c: FunctionContext) =>
    void c.schedule().functionAppend(FunctionId(`${ns}:${f.name}`), time);

  this.if(
    (b) => void b.ifEntity(Selector.self()),
    (c) => {
      c.execute()
        .storeResultScore(due)
        .run((b) => void b.time().queryGametime());
      due.add(time.ticks, c);
      c.tag().add(Selector.self(), name);
      schedule(wake)(c);
    },
  ).else(schedule(plain));
  this.emit(new WaitNode([wake, plain]));
};
