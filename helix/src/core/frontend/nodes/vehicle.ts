import type { Selector } from "./selector/selector";
import { TreeCommandNode, type CommandPart } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart, single } from "../../commands/base";
import { emitInto } from "./item-slot";

/**
 * What one entity rides. Verbs emit into the ambient context; read it with `sel.on(Relation.VEHICLE, ...)`.
 *
 *   asCaller.self.vehicle.set(bike());
 */
export class VehicleRef {
  constructor(readonly target: Selector) {}

  /** `ride ... mount`: puts the entity on `vehicle`. */
  set(vehicle: Selector): this {
    return this.emit([litPart("mount"), argPart(single(vehicle, "vehicle"))]);
  }

  /** `ride ... dismount`: takes the entity off what it rides. */
  clear(): this {
    return this.emit([litPart("dismount")]);
  }

  private emit(rest: CommandPart[]): this {
    const node = new TreeCommandNode("ride", { effect: Effect.MOVES });
    node.parts = [
      litPart("ride"),
      argPart(single(this.target, "vehicle")),
      ...rest,
    ];
    emitInto(undefined, "vehicle").emit(node);
    return this;
  }
}
