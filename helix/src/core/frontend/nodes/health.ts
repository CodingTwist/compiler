import type { Selector } from "./selector/selector";
import { TreeCommandNode, type CommandPart } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart, single } from "../../commands/base";
import type { DamageType } from "../../values/resource.generated";
import type { Pos } from "../../values/pos";
import { emitInto } from "./item-slot";
import type { NbtView } from "./data-view/view";
import { Path } from "../../values/paths";

/** Where damage comes from: a place, or an entity (and, for a projectile, who shot it). */
export type DamageSource = { at: Pos } | { by: Selector; from?: Selector };

/**
 * One entity's health. Verbs emit into the ambient context.
 *
 *   prey().health.damage(4, DamageType.MOB_ATTACK, { by: asCaller.self });
 */
export class HealthRef {
  constructor(readonly target: Selector) {}

  /** The `Health` NBT, in half hearts. Players' can be read but not written. */
  get view(): NbtView {
    return this.target.data.view(Path.Entity.Health, "float");
  }

  /** `damage`: hurts the entity by `amount` half hearts, as armor and effects allow. */
  damage(amount: number, type?: DamageType): this;
  damage(amount: number, type: DamageType, source: DamageSource): this;
  damage(amount: number, type?: DamageType, source?: DamageSource): this {
    const parts: CommandPart[] = [
      litPart("damage"),
      argPart(single(this.target, "health.damage")),
      argPart(amount),
    ];
    if (type !== undefined) parts.push(argPart(type));
    if (source && "at" in source) parts.push(litPart("at"), argPart(source.at));
    else if (source) {
      parts.push(litPart("by"), argPart(single(source.by, "health.damage")));
      if (source.from)
        parts.push(
          litPart("from"),
          argPart(single(source.from, "health.damage")),
        );
    }
    const node = new TreeCommandNode("damage", { effect: Effect.MOVES });
    node.parts = parts;
    emitInto(undefined, "health").emit(node);
    return this;
  }
}
