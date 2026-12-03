import { Detect } from "@helix-mc/helix";
// An area's leave check, run while it is active.
import type { FunctionContext } from "@helix-mc/helix";
import type { ModuleRef } from "../module.interface";
import { triggerZones, whenPlayerInZones } from "../regions";
import type { Wiring } from "./types";
import { scoreOf, scoreRange } from "./score";
import { membersOf } from "../rooms";

/**
 * The leave check for a presence area, inside its `active == 1` block: deactivate once nobody
 * matches.
 *
 * `score` triggers only get one with `latch: false`; `players` and `entrances` triggers always
 * do (`players` unless latched).
 */
export function emitPresence(
  wiring: Wiring,
  ref: ModuleRef,
  asServer: FunctionContext,
): void {
  const { meta } = wiring.graph.nodes.get(ref)!;
  const trigger = meta.trigger!;
  const deactivate = wiring.deactivateOf.get(ref)!;
  if (trigger.kind === "score") {
    if (trigger.latch !== false) return;
    asServer.if(
      Detect.notScore(scoreOf(wiring, trigger), scoreRange(trigger)),
      () => deactivate.run(),
    );
    return;
  }
  if (trigger.kind === "entrances") {
    asServer.whenEntity(
      membersOf(wiring.rooms.get(ref)!),
      () => deactivate.run(),
      "unless",
    );
    return;
  }
  if (trigger.kind === "players") {
    if (trigger.latch === true) return;
    // No flag needed: emptiness is one `unless entity` test on the same selector.
    asServer.whenEntity(trigger.selector, () => deactivate.run(), "unless");
    return;
  }
  const present = wiring.flags.score(`${meta.name}.in`); // recomputed each tick while active
  present.set(0);
  whenPlayerInZones(asServer, triggerZones(trigger), (inside) =>
    present.set(1, inside),
  );
  asServer.if(present.equal(0), () => deactivate.run());
}
