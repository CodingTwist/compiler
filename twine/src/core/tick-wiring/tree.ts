// Walks the module graph and emits each tick, gating child areas and disabled modules.
// A disabled area needs no tick gate: `disable` deactivates it and `activate` refuses while off.
import { Range, Detect } from "@helix-mc/helix";
import type { FunctionContext, Dimension, Score } from "@helix-mc/helix";
import type { ModuleRef } from "../module.interface";
import type { Wiring } from "./types";
import { emitTick, moduleTick } from "./module-tick";
import { emitArm } from "./arm";
import { emitPresence } from "./presence";

/**
 * Appends a module's tick body, then recurses into children.
 * Each child is skipped while disabled. A child area adds a trigger check (while inactive) and a
 * gated block (while active).
 */
export function wireTick(
  wiring: Wiring,
  ref: ModuleRef,
  asServer: FunctionContext,
  dim?: Dimension,
  gates: Score[] = [],
): void {
  const node = wiring.graph.nodes.get(ref)!;
  emitTick(wiring, node, asServer);
  for (const childRef of node.children) {
    if (!wiring.needsTick(childRef)) continue; // nothing to run below -> emit nothing
    const child = wiring.graph.nodes.get(childRef)!;
    if (child.meta.area) {
      emitArea(wiring, childRef, asServer, dim, gates);
      continue;
    }
    // Its own `<name>/tick` behind its switch, so disabling it stops its whole subtree. A forwarder
    // shares its child's switch, which the child's call checks.
    const tick = moduleTick(wiring, childRef, dim, (asServer) =>
      wireTick(wiring, childRef, asServer, dim, gates),
    );
    if (wiring.forwards.has(childRef)) tick.run();
    else
      asServer.if(
        Detect.notScore(
          wiring.switches.score(child.meta.name),
          Range.exactly(1),
        ),
        () => tick.run(),
      );
  }
}

/**
 * Emits one area's tick: its trigger (while inactive), then its subtree and leave check (while
 * active).
 *
 * Used for child areas and for a root area, so both are gated the same way.
 */
export function emitArea(
  wiring: Wiring,
  ref: ModuleRef,
  asServer: FunctionContext,
  dim?: Dimension,
  gates: Score[] = [],
): void {
  const node = wiring.graph.nodes.get(ref)!;
  // Wrap in `execute in` only if the area's dimension differs from the one already in effect.
  const areaDim = wiring.dims.get(ref) ?? dim;
  const body = (host: FunctionContext) => {
    if (node.meta.trigger) emitArm(wiring, ref, host, areaDim, gates); // only fires while inactive
    const inside = [...gates, wiring.flags.score(node.meta.name)];
    const tick = moduleTick(wiring, ref, areaDim, (asServerInside) => {
      wireTick(wiring, ref, asServerInside, areaDim, inside);
      if (node.meta.trigger) emitPresence(wiring, ref, asServerInside);
    });
    host.if(wiring.flags.score(node.meta.name).equal(1), () => tick.run());
  };
  if (areaDim && areaDim !== dim) asServer.execute().in(areaDim).run(body);
  else body(asServer);
}
