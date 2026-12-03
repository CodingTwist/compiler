import type { VersionProfile } from "../../../../versions/profile";
import type {
  EntityPredicateSpec,
  PlayerSpec,
  PredicateJson,
} from "../../../values/predicate/types";
import { atLeast, bound, fields, idStr, since } from "./common";

export type RenderEntity = (
  spec: EntityPredicateSpec,
  version: VersionProfile,
) => PredicateJson;

/** Namespaces the keys of an id-keyed map. */
const byId = <V>(record: Record<string, V>) =>
  Object.fromEntries(Object.entries(record).map(([id, value]) => [idStr(id), value]));

/** The body of a `player` type-specific check. */
export function renderPlayer(
  player: PlayerSpec,
  version: VersionProfile,
  entity: RenderEntity,
): PredicateJson {
  const out = fields(player, ["level"]);
  if (player.gamemode !== undefined) {
    const modes = Array.isArray(player.gamemode) ? player.gamemode : [player.gamemode];
    if (atLeast(version, "1.21")) out.gamemode = modes;
    else if (modes.length === 1) out.gamemode = modes[0];
    else since(version, "1.21", "gamemode list");
  }
  if (player.advancements) out.advancements = byId(player.advancements);
  if (player.recipes) out.recipes = byId(player.recipes);
  if (player.stats) {
    out.stats = player.stats.map((stat) => ({
      type: idStr(stat.type),
      stat: idStr(stat.stat),
      value: bound(stat.value),
    }));
  }
  if (player.lookingAt) out.looking_at = entity(player.lookingAt, version);
  if (player.input) {
    since(version, "1.21.2", "input");
    out.input = { ...player.input };
  }
  if (player.food) {
    since(version, "26.1", "food");
    out.food = fields(player.food, ["level", "saturation"]);
  }
  return out;
}
