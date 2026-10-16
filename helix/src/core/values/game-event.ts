import { ResourceId } from "./resource";
import { withMembers } from "./members";
import { GAME_EVENT_IDS } from "../../versions/data/ids";

/**
 * A game event id, which sculk sensors hear, e.g. `GameEvent.BLOCK_PLACE`.
 *
 * HAND-WRITTEN because no command argument uses `game_event`, so the generator skips it.
 * Landmine: if one ever does, `gen:commands` will generate a duplicate `GameEvent`; delete
 * this file then.
 */
export type GameEvent = ResourceId<"minecraft:game_event">;
export const GameEvent = withMembers(
  (id: string): GameEvent => new ResourceId(id, "minecraft:game_event"),
  GAME_EVENT_IDS,
  (id) => new ResourceId(id, "minecraft:game_event"),
);
