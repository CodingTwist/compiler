// The state threaded through the tick-tree walk.
import type { Datapack, FunctionContext, FunctionRef, Dimension } from "@helix-mc/helix";
import type { ModuleRef } from "../module.interface";
import type { Graph, Node } from "../graph";
import type { ActiveFlags, ModuleSwitches } from "../flags";
import type { Room } from "../rooms";
import type { EventLatches } from "../events";

/** One thing a module contributes to a tick, already bound to its instance. */
export type Emit = (asServer: FunctionContext) => void;

/** Everything the tick-tree walk needs threaded through it. */
export interface Wiring {
  graph: Graph;
  flags: ActiveFlags;
  /** Each module's in-game disable switch. */
  switches: ModuleSwitches;
  /** Tick functions each module's `register` added, run first in its tick every tick. */
  owned: Map<ModuleRef, Emit[]>;
  /** A module's own `tick` function, built into instead of creating `<name>/tick`. */
  adopted: Map<ModuleRef, FunctionRef>;
  latches: EventLatches;
  dp: Datapack;
  needsTick: (ref: ModuleRef) => boolean;
  /** Modules that only forward to one child and share its switch, so their tick call isn't gated. */
  forwards: Map<ModuleRef, ModuleRef>;
  activateOf: Map<ModuleRef, FunctionRef>;
  deactivateOf: Map<ModuleRef, FunctionRef>;
  /** Each `entrances` area's `<name>/enter`. */
  enterOf: Map<ModuleRef, FunctionRef>;
  /** Each `entrances` area's membership slot. */
  rooms: Map<ModuleRef, Room>;
  /** Each area's effective dimension (own or inherited); `undefined` if none. */
  dims: Map<ModuleRef, Dimension | undefined>;
  /** A module's fire phase at a period; an explicit phase is used as-is. */
  phaseOf: (node: Node, period: number, explicit?: number) => number;
  /** Each module's `<name>/tick`, built once however many parents call it. */
  ticks: Map<ModuleRef, { fn: FunctionRef; dim?: Dimension }>;
}
