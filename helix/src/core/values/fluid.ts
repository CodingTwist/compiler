import { ResourceId } from "./resource";
import { withMembers } from "./members";
import { FLUID_IDS } from "../../versions/data/ids";

/**
 * A fluid id, e.g. `Fluid.WATER`, or a tag with `Fluid("#minecraft:lava")`.
 *
 * HAND-WRITTEN because no command argument uses `fluid`, so the generator skips it.
 * Landmine: if one ever does, `gen:commands` will generate a duplicate `Fluid`; delete
 * this file then.
 */
export type Fluid = ResourceId<"minecraft:fluid">;
export const Fluid = withMembers(
  (id: string): Fluid => new ResourceId(id, "minecraft:fluid"),
  FLUID_IDS,
  (id) => new ResourceId(id, "minecraft:fluid"),
);
