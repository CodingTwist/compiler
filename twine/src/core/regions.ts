import type { FunctionContext } from "@helix-mc/helix";
import { Pos, Selector } from "@helix-mc/helix";
import type { AreaTrigger, Zone } from "./area";

/** The zones of a geometric trigger. `score` and `players` triggers have none. */
export function triggerZones(trigger: AreaTrigger): Zone[] {
  switch (trigger.kind) {
    case "region":
      return [
        { shape: "sphere", center: trigger.center, radius: trigger.radius },
      ];
    case "cuboid":
      return [{ shape: "cuboid", from: trigger.from, to: trigger.to }];
    case "zones":
    case "entrances":
      return trigger.zones;
    case "score":
    case "players":
      return [];
  }
}

/**
 * Runs `body` for every player inside any of `zones`, one guarded line per zone.
 *
 * A player in overlapping zones runs `body` once per zone, so `body` must be idempotent.
 */
export function whenPlayerInZones(
  asServer: FunctionContext,
  zones: Zone[],
  body: (asServer: FunctionContext) => void,
): void {
  for (const zone of zones) {
    if (zone.shape === "sphere") {
      asServer.whenPlayerNear(Pos(...zone.center), zone.radius, body);
    } else {
      asServer.whenEntity(Selector.allPlayers().volume(zone.from, zone.to), body);
    }
  }
}
