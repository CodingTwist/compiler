// Per-area `activate`/`deactivate` functions, and per-module `rearm` functions.
import { Range } from "@helix-mc/helix";
import type { Datapack, FunctionContext, FunctionRef, Dimension } from "@helix-mc/helix";
import type { ModuleRef } from "../module.interface";
import type { ActiveFlags, ModuleSwitches } from "../flags";
import { getEventHandlers, type EventLatches } from "../events";
import type { Graph } from "../graph";
import type { Room } from "../rooms";

/** What the lifecycle functions are built from. */
export interface LifecycleDeps {
  dp: Datapack;
  graph: Graph;
  flags: ActiveFlags;
  switches: ModuleSwitches;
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
  switches,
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
    const path = graph.paths.get(ref)!;
    const group = dp.root.group(path);
    const make = (name: string) =>
      meta.trigger ? group.createFunction(name) : group.public(name);
    const activate = make("activate");
    activate.build((ctx) => {
      // Every way in (trigger, advancement reward, room, by hand) ends here, so this holds it off.
      ctx
        .execute()
        .ifScoreMatches(switches.score(meta.name), Range.exactly(1))
        .run((b) => b.return_(0));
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
        throw new Error(
          `Area "${meta.name}": \`${path}/${name}\` already exists; rename yours`,
        );
      return fn;
    };
    const place = own("place");
    place.build((ctx) => {
      room.objective.score(ctx.self).set(room.id);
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

  // `<path>/rearm` for modules with latched handlers, clearing their latches.
  //
  // Latches survive /reload, so a pack's reset needs something to call.
  for (const ref of graph.order) {
    const { instance, meta } = graph.nodes.get(ref)!;
    const latched = getEventHandlers(instance).filter(
      (h) => h.opts.once !== false,
    );
    if (latched.length === 0) continue;
    dp.createFunction(`${graph.paths.get(ref)!}/rearm`).build((ctx) => {
      for (const h of latched) latches.score(meta.name, h.method!).set(0);
    });
  }

  return { activateOf, deactivateOf, enterOf };
}
