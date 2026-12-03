// One module's `<path>/tick`: its onTick and event handlers, throttled by period.
import { Datapack } from "@helix-mc/helix";
import type { FunctionContext, FunctionRef, Dimension } from "@helix-mc/helix";
import type {
  DatapackModule,
  ModuleMetadata,
  ModuleRef,
} from "../module.interface";
import type { Node } from "../graph";
import { emitHandler, getEventHandlers, type EventHandler } from "../events";
import type { Emit, Wiring } from "./types";

/** Emits a module's `onTick`, throttled by `tickEvery` if set. Nested inside area gating. */
export function emitTick(wiring: Wiring, node: Node, asServer: FunctionContext): void {
  // Everything this module runs per tick, grouped by period. Each period shares one throttle check.
  const modulePeriod = node.meta.tickEvery ?? 1;
  const modulePhase = wiring.phaseOf(node, modulePeriod, node.meta.tickPhase);
  const buckets = new Map<
    string,
    { period: number; phase: number; bodies: Emit[] }
  >();
  const bucket = (period: number, phase: number, body: Emit): void => {
    const key = `${period}:${phase}`;
    const found = buckets.get(key) ?? { period, phase, bodies: [] };
    found.bodies.push(body);
    buckets.set(key, found);
  };

  // Claimed tick functions were tagged to run every tick, so they skip the module's throttle.
  for (const emit of wiring.owned.get(node.ref) ?? []) emit(asServer);

  const onTick = node.instance.onTick;
  if (onTick) {
    bucket(modulePeriod, modulePhase, (asServer) => onTick.call(node.instance, asServer));
  }
  for (const handler of getEventHandlers(node.instance)) {
    const period = handler.opts.every ?? modulePeriod;
    const phase =
      period === modulePeriod && handler.opts.phase === undefined
        ? modulePhase
        : wiring.phaseOf(node, period, handler.opts.phase);
    bucket(period, phase, (asServer) => emitHandlerOf(wiring, node, handler, asServer));
  }

  for (const { period, phase, bodies } of buckets.values()) {
    if (period > 1) {
      const gate = wiring.dp.timing.phaseGate(wiring.dp, period, phase);
      asServer.if(gate, (asServerDue) => bodies.forEach((body) => body(asServerDue)));
    } else {
      bodies.forEach((body) => body(asServer));
    }
  }
}

/** `group.createFunction` + build, when a module has no `defineFunction` of its own. */
function defaultDefine(
  group: Datapack,
  name: string,
  build: (asServer: FunctionContext) => void,
): FunctionRef {
  const fn = group.createFunction(name);
  fn.build(build);
  return fn;
}

/** Emit one `@On` handler, resolving its latch and where its body lands. */
function emitHandlerOf(
  wiring: Wiring,
  node: Node,
  handler: EventHandler,
  asServer: FunctionContext,
): void {
  const { instance, meta } = node;
  // Imperative handlers (addEventHandler) carry their body directly; decorator
  // ones name a method on the instance.
  const body0 = handler.fn ?? resolveMethodBody(instance, meta, handler);
  const latch =
    handler.opts.once === false
      ? undefined
      : wiring.latches.score(meta.name, handler.method!);
  // An own body is created once, and every guard calls it.
  let own: FunctionRef | undefined;
  if (handler.opts.own) {
    const group = wiring.dp.root.group(
      handler.group ?? wiring.graph.paths.get(node.ref)!,
    );
    const name = ownName(handler, meta.name);
    own = instance.defineFunction
      ? instance.defineFunction(group, name, body0)
      : defaultDefine(group, name, body0);
    // The author asked for its own function, so the inliner mustn't fold it back.
    wiring.dp.keep(own);
  }
  const body = own ? () => own.run() : body0;
  emitHandler(asServer, handler, latch, body);
}

/** The name of an `own` body: `own`'s string, else the handler key without its group prefix. */
function ownName(handler: EventHandler, moduleName: string): string {
  if (typeof handler.opts.own === "string") return handler.opts.own;
  const key = handler.method;
  if (key === undefined) {
    throw new Error(
      `an unkeyed own handler in "${moduleName}" needs a name - pass own: "<name>"`,
    );
  }
  const prefix = handler.group ? `${handler.group}/` : "";
  return key.startsWith(prefix) ? key.slice(prefix.length) : key;
}

/** The body of a decorator handler: its named method, bound to the instance. */
function resolveMethodBody(
  instance: DatapackModule,
  meta: ModuleMetadata,
  handler: EventHandler,
): (asServer: FunctionContext) => void {
  const method = (
    instance as unknown as Record<string, (asServer: FunctionContext) => void>
  )[handler.method!];
  if (typeof method !== "function") {
    throw new Error(
      `@On marked ${meta.name}.${handler.method}, which is not a method`,
    );
  }
  return (asServer) => method.call(instance, asServer);
}

/**
 * A module's tick subtree goes in its own `<path>/tick`, so each module's cost shows under its
 * name.
 */
export function moduleTick(
  wiring: Wiring,
  ref: ModuleRef,
  dim: Dimension | undefined,
  body: Emit,
): FunctionRef {
  const name = `${wiring.graph.paths.get(ref)!}/tick`;
  // A module imported by several parents is built once and called from each.
  const built = wiring.ticks.get(ref);
  if (built) {
    if (built.dim !== dim) {
      throw new Error(
        `Module "${name}" is imported under two different dimensions - give it its own dimension`,
      );
    }
    return built.fn;
  }
  const adopted = wiring.adopted.get(ref);
  if (adopted) {
    wiring.ticks.set(ref, { fn: adopted, dim });
    adopted.build(body);
    return adopted;
  }
  if (wiring.dp.functionRef(wiring.dp.functionName(name))) {
    throw new Error(
      `Module tick "${name}" collides with an existing function - rename the module or that function`,
    );
  }
  const fn = wiring.dp.createFunction(name);
  wiring.ticks.set(ref, { fn, dim });
  fn.build(body);
  return fn;
}
