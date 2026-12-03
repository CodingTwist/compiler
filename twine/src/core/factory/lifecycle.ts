// Per-area `activate`/`deactivate` functions, and per-module `rearm` functions.
import { Range, Detect } from "@helix-mc/helix";
import type {
  Datapack,
  FunctionContext,
  FunctionRef,
  Dimension,
} from "@helix-mc/helix";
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
    asCaller: FunctionContext,
    body: (asCaller: FunctionContext) => void,
  ) => {
    const dim = dims.get(ref);
    if (dim) asCaller.execute().in(dim).run(body);
    else body(asCaller);
  };
  for (const ref of areas) {
    const { instance, meta } = graph.nodes.get(ref)!;
    // An area with no trigger is switched by hand, so its switches are public.
    const path = graph.paths.get(ref)!;
    const group = dp.root.group(path);
    const make = (name: string) =>
      meta.trigger ? group.createFunction(name) : group.public(name);
    const activate = make("activate");
    activate.build((asServer) => {
      // Every way in (trigger, advancement reward, room, by hand) ends here, so this holds it off.
      asServer.if(
        Detect.score(switches.score(meta.name), Range.exactly(1)),
        (asServerOff) => asServerOff.return_(0),
      );
      flags.score(meta.name).set(1);
      if (instance.onActivate)
        inDimension(ref, asServer, (asServerInDimension) =>
          instance.onActivate!(asServerInDimension),
        );
    });
    activateOf.set(ref, activate);
    const deactivate = make("deactivate");
    deactivate.build((asServer) => {
      if (instance.onDeactivate)
        inDimension(ref, asServer, (asServerInDimension) =>
          instance.onDeactivate!(asServerInDimension),
        );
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
    place.build((asPlayer) => {
      room.objective.score(asPlayer.self).set(room.id);
      asPlayer.if(Detect.score(flags.score(meta.name), Range.exactly(0)), () =>
        activate.run(),
      );
    });
    const enter = own("enter");
    enter.build((asPlayer) => {
      place.run();
      if (instance.onEnter)
        inDimension(ref, asPlayer, (asPlayerInDimension) =>
          instance.onEnter!(asPlayerInDimension),
        );
    });
    enterOf.set(ref, enter);
  }

  // `<path>/rearm` for modules with latched handlers, clearing their latches.
  //
  // Latches survive /reload, so a pack's reset needs something to call.
  for (const ref of graph.order) {
    const { instance, meta } = graph.nodes.get(ref)!;
    const latched = getEventHandlers(instance).filter(
      (handler) => handler.opts.once !== false,
    );
    if (latched.length === 0) continue;
    dp.createFunction(`${graph.paths.get(ref)!}/rearm`).build(() => {
      for (const handler of latched)
        latches.score(meta.name, handler.method!).set(0);
    });
  }

  return { activateOf, deactivateOf, enterOf };
}
