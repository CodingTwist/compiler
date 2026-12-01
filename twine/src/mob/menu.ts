// Builds the admin mob menu: `/function <ns>:mobs` opens a dialog of groups and tags, each a page
// of buttons that summon its mobs where you stand.
import type { Datapack } from "@helix-mc/helix";
import type { Graph } from "../core/graph";
import { buildMenu, titleCase } from "../core/menu";
import type { MobModuleRef } from "./types";

/** Builds `mobs` from every mob module in the graph that isn't `menu: false`. */
export function buildMobMenu(dp: Datapack, graph: Graph): void {
  const mobs = graph.order.filter(
    (ref): ref is MobModuleRef => "menu" in ref && "summon" in ref,
  );
  buildMenu(
    dp,
    "mobs",
    "Mobs",
    mobs
      .filter((m) => m.menu.menu !== false)
      .map((m) => ({
        label: titleCase(m.metadata.name),
        run: m.summon,
        group: m.menu.group,
        tags: m.menu.tags,
      })),
  );
}
