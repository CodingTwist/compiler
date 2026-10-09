// Per-area `activate`/`deactivate` functions, and per-module `rearm` functions.
import { Range, Selector } from "helix";
import type { Datapack, FunctionContext, FunctionRef, Dimension } from "helix";
import type { ModuleRef } from "../module.interface";
import type { ActiveFlags } from "../flags";
import { getEventHandlers, type EventLatches } from "../events";
import type { Graph } from "../graph";
import type { Room } from "../rooms";

/** What the lifecycle functions are built from. */
export interface LifecycleDeps {
  dp: Datapack;
  graph: Graph;
  flags: ActiveFlags;
  latches: EventLatches;
  dims: Map<ModuleRef, Dimension | undefined>;
  areas: ModuleRef[];
  rooms: Map<ModuleRef, Room>;
}

/**
 * Builds every area's activate/deactivate, each room's enter/place, and every latched module's
 * rearm function.
 */
export function buildLifecycle({
  dp,
  graph,
  flags,
  latches,
  dims,
  areas,
  rooms,
}: LifecycleDeps) {
  // activate / deactivate functions per area. Only the user's lifecycle body runs in the
  // area's dimension; the flag write doesn't need it.
  const activateOf = new Map<ModuleRef, FunctionRef>();
  const deactivateOf = new Map<ModuleRef, FunctionRef>();
  const enterOf = new Map<ModuleRef, FunctionRef>();
  const inDimension = (
    ref: ModuleRef,
    ctx: FunctionContext,
    body: (c: FunctionContext) => void,
  ) => {
    const dim = dims.get(ref);
    if (dim) ctx.execute().in(dim).run(body);
    else body(ctx);
  };
  for (const ref of areas) {
    const { instance, meta } = graph.nodes.get(ref)!;
    // An area with no trigger is switched by hand, so its switches are public.
    const group = dp.root.group(meta.name);
    const make = (name: string) =>
      meta.trigger ? group.createFunction(name) : group.public(name);
    const activate = make("activate");
    activate.build((ctx) => {
      flags.score(meta.name).set(1);
      if (instance.onActivate)
        inDimension(ref, ctx, (c) => instance.onActivate!(c));
    });
    activateOf.set(ref, activate);
    const deactivate = make("deactivate");
    deactivate.build((ctx) => {
      if (instance.onDeactivate)
        inDimension(ref, ctx, (c) => instance.onDeactivate!(c));
      flags.score(meta.name).set(0);
    });
    deactivateOf.set(ref, deactivate);

    // A room's `place` and `enter` run as the player.
    const room = rooms.get(ref);
    if (!room) continue;
    // Get-or-create, since the pack may call these (e.g. from a warp) before this runs, but a
    // body already there is the pack's own function of the same name.
    const own = (name: string) => {
      const fn = group.getOrCreateFunction(name);
      if (fn.node.nodes.length > 0)
        throw new Error(`Area "${meta.name}": \`${meta.name}/${name}\` already exists; rename yours`);
      return fn;
    };
    const place = own("place");
    place.build((ctx) => {
      room.objective.score(Selector.self()).set(room.id);
      ctx
        .execute()
        .ifScoreMatches(flags.score(meta.name), Range.exactly(0))
        .run((c) => c.call(activate));
    });
    const enter = own("enter");
    enter.build((ctx) => {
      ctx.call(place);
      if (instance.onEnter) inDimension(ref, ctx, (c) => instance.onEnter!(c));
    });
    enterOf.set(ref, enter);
  }

  // `<name>/rearm` for modules with latched handlers, clearing their latches.
  //
  // Latches survive /reload, so a pack's reset needs something to call.
  for (const ref of graph.order) {
    const { instance, meta } = graph.nodes.get(ref)!;
    const latched = getEventHandlers(instance).filter(
      (h) => h.opts.once !== false,
    );
    if (latched.length === 0) continue;
    dp.createFunction(`${meta.name}/rearm`).build((ctx) => {
      for (const h of latched) latches.score(meta.name, h.method!).set(0);
    });
  }

  return { activateOf, deactivateOf, enterOf };
}
