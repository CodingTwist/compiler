// Per-player room membership for `entrances` areas.
import { Range, Selector } from "@helix-mc/helix";
import type { Datapack, Objective } from "@helix-mc/helix";
import type { ModuleRef } from "./module.interface";
import type { Graph } from "./graph";

/** An `entrances` area's slot: the group objective and the number meaning "in this room". */
export interface Room {
  objective: Objective;
  id: number;
}

/** Numbers every `entrances` area from 1 within its group, in build order. */
export function assignRooms(
  dp: Datapack,
  graph: Graph,
  areas: ModuleRef[],
): Map<ModuleRef, Room> {
  const rooms = new Map<ModuleRef, Room>();
  const next = new Map<string, number>();
  for (const ref of areas) {
    const trigger = graph.nodes.get(ref)!.meta.trigger;
    if (trigger?.kind !== "entrances") continue;
    const group = trigger.group ?? "room";
    const id = (next.get(group) ?? 0) + 1;
    next.set(group, id);
    rooms.set(ref, { objective: dp.objective(group), id });
  }
  return rooms;
}

/** Every player in `room`. */
export const membersOf = (room: Room) =>
  Selector.allPlayers().score(room.objective, Range.exactly(room.id));
